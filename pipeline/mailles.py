"""Aggregation levels ("mailles"): région, département, arrondissement, intercommunalité (EPCI).

Writes:
  - web/data/cells.json: adds `arr` (arrondissement of each hex) and fills the missing `epci`;
  - web/data/meta.json: adds `arr` ([code, name, dept] of each arrondissement);
  - web/data/mailles.json: for each level, the units, their official population and area, and for
    the hexes shared between several units, the share of each unit (population and area).

Sources:
  - INSEE, Code officiel géographique 2025 (v_commune_2025.csv, v_arrondissement_2025.csv), Licence Ouverte:
    https://www.insee.fr/fr/information/8377162 (in raw/cog/);
  - INSEE, « dossier complet » (raw/dossier_complet.parquet, fetched by fetch.py): official figures of
    each région, département, arrondissement and EPCI for the INSEE lenses (population, chômage, revenus…);
  - geo.api.gouv.fr: communes (population, surface, centre) and their EPCI (raw/communes.json,
    raw/communes_epci.json, raw/epcis.json), already fetched by fetch.py.

A hex is drawn in one unit per level: the département covering most of its area (build.py), the
arrondissement covering most of its area within that département, the EPCI of its most populated commune
(build.py). Hexes without a commune centroid take the unit of the nearest commune of their département.
Mayotte has no arrondissement: its département stands as one.
Its values are split between units by the population (or area) of its communes in each unit: a hex
astride Paris and the Hauts-de-Seine counts for both, in proportion.
Run after build.py:  .venv/bin/python pipeline/mailles.py
"""
import json, os, sys
from collections import defaultdict
import numpy as np
import pandas as pd
import pyarrow.parquet as pq
from scipy.spatial import cKDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build import to_hex, hex_center, RAW, OUT  # noqa: E402
from geo import TO_L93, keep_dept  # noqa: E402
from extract_insee import M as INSEE_M, HIST  # noqa: E402

COG = os.path.join(RAW, "cog")
OBJ = {"reg": "REG", "dep": "DEP", "arr": "ARR", "epci": "EPCI"}


def insee_units():
    """Official INSEE figures of each région, département, arrondissement and EPCI ('dossier complet',
    same measures as extract_insee.py), one wide table per level."""
    cols = ["GEO_OBJECT", "GEO", "TIME_PERIOD", "DS", "TAB_MEASURE", "OBS_VALUE"]
    ds_set = sorted({d for d, _ in INSEE_M} | {"DS_RP_SERIE_HISTORIQUE"})
    meas = sorted({m for _, m in INSEE_M} | {"POP"})
    df = pq.read_table(os.path.join(RAW, "dossier_complet.parquet"), columns=cols,
                       filters=[("GEO_OBJECT", "in", list(OBJ.values())), ("DS", "in", ds_set), ("TAB_MEASURE", "in", meas)]).to_pandas()
    df["OBS_VALUE"] = pd.to_numeric(df.OBS_VALUE, errors="coerce")
    parts = []
    for (ds, m), name in INSEE_M.items():
        d = df[(df.DS == ds) & (df.TAB_MEASURE == m)]
        if d.empty:
            continue
        d = d[d.TIME_PERIOD == d.TIME_PERIOD.max()].set_index(["GEO_OBJECT", "GEO"]).OBS_VALUE
        parts.append(d[~d.index.duplicated()].rename(name))
    h = df[(df.DS == "DS_RP_SERIE_HISTORIQUE") & (df.TAB_MEASURE == "POP")]
    for y, name in HIST.items():
        d = h[h.TIME_PERIOD == y].set_index(["GEO_OBJECT", "GEO"]).OBS_VALUE
        parts.append(d[~d.index.duplicated()].rename(name))
    return pd.concat(parts, axis=1)


def official_lenses(w):
    """Same formulas as the hex lenses of build.py, applied to the official figures of each unit."""
    z = lambda c: w[c].replace(0, np.nan) if c in w else np.nan  # noqa: E731
    r = lambda a, b, k=100: w[a] / z(b) * k  # noqa: E731
    return {
        "pop": w["pop"], "dens": r("pop", "area_km2", 1),
        "growth": (r("pop", "pop2012", 1) - 1) * 100, "growth68": (r("pop", "pop1968", 1) - 1) * 100,
        "income": w.med_income, "poverty": w.poverty, "unemp": r("chomeurs", "actifs"),
        "bac5": r("dip_bac5", "pop_nonscol"), "nodip": r("dip_none", "pop_nonscol"),
        "cadres": r("pcs_cadre", "jobs"), "ouvriers": r("pcs_ouvrier", "jobs"),
        "old": (w.pop_65_79 + w.pop_80p) / z("pop") * 100, "young": r("pop_lt15", "pop"),
        "second": r("dw_second", "dw"), "vacant": r("dw_vacant", "dw"), "social": r("dw_social", "dw_main"),
        "jobs": w.jobs, "jobratio": r("jobs", "actifs", 1),
        "industry": r("jobs_industry", "jobs"), "agri": r("jobs_agri", "jobs"), "public": r("jobs_public", "jobs"),
        "doctors": r("bpe_doctor", "pop", 1e4), "births": r("births", "pop", 1000),
        "natbal": (w.births - w.deaths) / z("pop") * 1000,
    }


def load_communes():
    com = pd.DataFrame(json.load(open(os.path.join(RAW, "communes.json"))))
    com = com[com.codeDepartement.map(keep_dept) & com.centre.notna()].copy()
    lon = com.centre.map(lambda c: c["coordinates"][0]).values
    lat = com.centre.map(lambda c: c["coordinates"][1]).values
    com["X"], com["Y"] = TO_L93.transform(lon, lat)
    com["q"], com["r"] = to_hex(com.X, com.Y)
    com["population"] = com.population.fillna(0)
    com["surface"] = com.surface.fillna(0) / 100  # ha -> km²
    vc = pd.read_csv(os.path.join(COG, "v_commune_2025.csv"), dtype=str)
    com["arr"] = com.code.map(vc[vc.TYPECOM == "COM"].set_index("COM").ARR)
    com.loc[com.arr.isna(), "arr"] = com.codeDepartement + "-"  # Mayotte: no arrondissement
    epc = {e["code"]: e.get("codeEpci") for e in json.load(open(os.path.join(RAW, "communes_epci.json")))}
    com["epci"] = com.code.map(epc)
    return com


def main():
    com = load_communes()
    arrs = pd.read_csv(os.path.join(COG, "v_arrondissement_2025.csv"), dtype=str).set_index("ARR")
    enames = {e["code"]: e["nom"] for e in json.load(open(os.path.join(RAW, "epcis.json")))}
    dnames = {d["code"]: d["name"] for d in json.load(open(os.path.join(OUT, "depts.json")))["depts"]}
    rnames = {d["code"]: d["name"] for d in json.load(open(os.path.join(OUT, "depts.json")))["regions"]}
    cells = json.load(open(os.path.join(OUT, "cells.json")))
    meta = json.load(open(os.path.join(OUT, "meta.json")))
    C = cells["cells"]
    n = len(C["q"])
    hexid = {(q, r): i for i, (q, r) in enumerate(zip(C["q"], C["r"]))}
    com["hex"] = [hexid.get((q, r), -1) for q, r in zip(com.q, com.r)]
    print("communes hors de la grille :", int((com.hex < 0).sum()))

    def nearest(level_col, ok):
        sub = com[ok]
        return {d: (cKDTree(g[["X", "Y"]].values), g[level_col].values) for d, g in sub.groupby("codeDepartement")}

    # --- arrondissement of each hex (largest area within the hex's département)
    inhex = defaultdict(list)
    for h, dep, arr, area in zip(com.hex, com.codeDepartement, com.arr, com.surface):
        if h >= 0:
            inhex[h].append((dep, arr, area))
    near_arr = nearest("arr", com.arr.notna())
    arr_hex = []
    for i in range(n):
        dep, cand = C["dep"][i], defaultdict(float)
        for d, a, area in inhex.get(i, []):
            if d == dep:
                cand[a] += area
        if cand:
            arr_hex.append(max(cand, key=cand.get))
        else:
            x, y = hex_center(C["q"][i], C["r"][i])
            t = near_arr[dep]
            arr_hex.append(t[1][t[0].query([x, y])[1]])
    arr_codes = sorted(set(arr_hex))
    C["arr"] = [arr_codes.index(a) for a in arr_hex]
    meta["arr"] = [[a, arrs.at[a, "LIBELLE"], arrs.at[a, "DEP"]] if a in arrs.index else [a, dnames.get(a[:-1], a[:-1]), a[:-1]] for a in arr_codes]

    # --- missing EPCI: nearest commune of the département
    eidx = {nm: k for k, nm in enumerate(meta["epci"])}
    near_epci = nearest("epci", com.epci.isin(list(enames)))
    filled = 0
    for i in range(n):
        if C["epci"][i] >= 0 or C["dep"][i] not in near_epci:
            continue
        x, y = hex_center(C["q"][i], C["r"][i])
        t = near_epci[C["dep"][i]]
        nm = enames[t[1][t[0].query([x, y])[1]]]
        if nm not in eidx:
            eidx[nm] = len(meta["epci"]); meta["epci"].append(nm)
        C["epci"][i] = eidx[nm]; filled += 1
    print(f"EPCI complétés : {filled} cases ; sans EPCI : {sum(e < 0 for e in C['epci'])} ; arrondissements : {len(arr_codes)}")

    # --- units of each level, as drawn (dominant unit of each hex)
    ecode = {nm: c for c, nm in enames.items()}
    dom = {
        "reg": list(C["reg"]),
        "dep": list(C["dep"]),
        "arr": arr_hex,
        "epci": [ecode.get(meta["epci"][e]) if e >= 0 else None for e in C["epci"]],
    }
    col = {"reg": "codeRegion", "dep": "codeDepartement", "arr": "arr", "epci": "epci"}

    def name_sub(level, code):
        if level == "reg":
            return rnames.get(code, code), "région"
        if level == "dep":
            return dnames.get(code, code), f"département {code}"
        if level == "arr":
            if code.endswith("-") or code not in arrs.index:
                return dnames.get(code[:-1], code), "département sans arrondissement"
            return arrs.at[code, "LIBELLE"], f"arrondissement · {dnames.get(arrs.at[code, 'DEP'], '')}"
        c = com[com.epci == code]
        d = c.groupby("codeDepartement").population.sum().idxmax() if len(c) else ""
        return enames.get(code, code), f"intercommunalité · {dnames.get(d, d)}"

    ins = insee_units()
    out = {"source": "INSEE COG 2025 ; INSEE dossier complet ; geo.api.gouv.fr (communes, EPCI)", "levels": {}}
    for level in ["reg", "dep", "arr", "epci"]:
        codes = sorted({c for c in dom[level] if c})
        uidx = {c: k for k, c in enumerate(codes)}
        hx = [uidx.get(c, -1) for c in dom[level]]
        g = com.groupby(col[level]).agg(pop=("population", "sum"), area=("surface", "sum"))
        units = []
        for c in codes:
            nm, sub = name_sub(level, c)
            units.append([c, nm, sub, int(g["pop"].get(c, 0)), round(float(g["area"].get(c, 0)), 1)])
        # shares of the hexes astride several units (units never dominant in a hex go to the hex's own unit)
        mix = {}
        for h, grp in com[com.hex >= 0].groupby("hex"):
            own = hx[h]
            acc = defaultdict(lambda: [0.0, 0.0])
            for c, p, a in zip(grp[col[level]], grp.population, grp.surface):
                u = uidx.get(c, own)
                if u < 0:
                    continue
                acc[u][0] += p; acc[u][1] += a
            if len(acc) < 2:
                continue
            tp, ta = sum(v[0] for v in acc.values()), sum(v[1] for v in acc.values())
            mix[str(h)] = [[u, round(v[0] / tp, 4) if tp else 0, round(v[1] / ta, 4) if ta else 0] for u, v in acc.items()]
        # official INSEE values of the units (Mayotte's single "arrondissement" takes its département's)
        w = ins.loc[OBJ[level]] if OBJ[level] in ins.index.get_level_values(0) else None
        off = {}
        if w is not None:
            keys = [c[:-1] if c.endswith("-") else c for c in codes]
            for lid, ser in official_lenses(w).items():
                dser = official_lenses(ins.loc["DEP"])[lid] if level == "arr" else None
                vals = []
                for c, k in zip(codes, keys):
                    s_ = dser if (c.endswith("-") and dser is not None) else ser
                    v = s_.get(k) if hasattr(s_, "get") else None
                    vals.append(None if v is None or not np.isfinite(v) else int(round(v)) if lid in ("pop", "jobs") else float(f"{v:.4g}"))
                if any(v is not None for v in vals):
                    off[lid] = vals
            miss = sum(off["pop"][k] is None for k in range(len(codes))) if "pop" in off else len(codes)
            print(f"  {level}: {len(off)} indicateurs officiels INSEE, {miss} unités sans chiffre")
        out["levels"][level] = {"units": units, "hex": hx, "mix": mix, "insee": off}
        print(f"{level}: {len(units)} unités, {len(mix)} cases partagées")
    json.dump(cells, open(os.path.join(OUT, "cells.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    json.dump(meta, open(os.path.join(OUT, "meta.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    json.dump(out, open(os.path.join(OUT, "mailles.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    print("mailles.json :", os.path.getsize(os.path.join(OUT, "mailles.json")) // 1024, "Ko")


if __name__ == "__main__":
    main()
