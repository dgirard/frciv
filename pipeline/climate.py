"""Climate change, rainfall and flood indicators, appended to web/data/catalog.json.

Temperature (Météo-France monthly series 1950-2025, ~2 000 stations, interpolated to hexes):
  clim_ampl      amplitude thermique annuelle : mois le plus chaud - mois le plus froid (moyenne 1991-2020)
  clim_extreme   écart extrême de l'année : record de chaleur - record de froid de la même année (moyenne 1991-2020)
  clim_dmax1     plus forte variation de la température moyenne annuelle d'une année à l'autre (1950-2025)
  clim_dmax5/10/20/50  plus forte variation sur 5/10/20/50 ans, entre moyennes glissantes sur 5 ans
  clim_warm      réchauffement : moyenne 2021-2025 moins moyenne 1971-1975
  clim_ampl_d    évolution de l'amplitude annuelle : 2016-2025 moins 1971-1980
Rain:  clim_rr50 (jours >= 50 mm), clim_rrab (record journalier), clim_rain_d (évolution du cumul, %)
Floods (GASPAR / Géorisques): flood_recent (arrêtés CatNat inondation depuis 2016 par commune),
  flood_ppri (population couverte par un PPR inondation approuvé), flood_azi (population couverte par un atlas des zones inondables)

Run after extra2.py:  .venv/bin/python pipeline/climate.py
"""
import glob, json, math, os, sys

import numpy as np
import pandas as pd
from scipy.spatial import cKDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from extra2 import Catalog, TR  # noqa: E402
from geo import keep_dept, terr_of_lonlat  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW, OUT = os.path.join(ROOT, "raw"), os.path.join(ROOT, "web/data")
MET = os.path.join(RAW, "extra2", "meteo")


def main():
    cat = json.load(open(os.path.join(OUT, "catalog.json")))
    cells = json.load(open(os.path.join(OUT, "cells.json")))
    meta = json.load(open(os.path.join(OUT, "meta.json")))
    S, X0, Y1 = meta["hex"]["size"], meta["hex"]["x0"], meta["hex"]["y1"]
    cq, cr = cells["cells"]["q"], cells["cells"]["r"]
    n = len(cq)
    hx = np.array([[S * math.sqrt(3) * (a + b / 2), S * 1.5 * b] for a, b in zip(cq, cr)])
    hX, hY = X0 + hx[:, 0], Y1 - hx[:, 1]
    helev = np.array([v if v is not None else 0 for v in cells["lenses"]["elev"]], float)
    hdep = np.array(cells["cells"]["dep"])

    geo = pd.DataFrame(json.load(open(os.path.join(RAW, "communes.json")))).set_index("code")
    geo = geo[geo.codeDepartement.map(keep_dept) & geo.centre.notna()].copy()
    geo["X"], geo["Y"] = TR.transform(geo.centre.map(lambda c: c["coordinates"][0]).values, geo.centre.map(lambda c: c["coordinates"][1]).values)
    px, py = geo.X - X0, Y1 - geo.Y
    qf = (math.sqrt(3) / 3 * px - py / 3) / S; rf = (2 / 3 * py) / S; sf = -qf - rf
    q, r, s = np.round(qf), np.round(rf), np.round(sf)
    dq, dr, ds = abs(q - qf), abs(r - rf), abs(s - sf)
    m1 = (dq > dr) & (dq > ds); m2 = ~m1 & (dr > ds)
    q = np.where(m1, -r - s, q); r = np.where(m2, -q - s, r)
    idx = {a * 10000 + b: i for i, (a, b) in enumerate(zip(cq, cr))}
    geo["hex"] = [idx.get(int(a) * 10000 + int(b)) for a, b in zip(q, r)]
    geo["dep"] = geo.codeDepartement
    geo["pop"] = geo.population.fillna(0).astype(float)
    big = [c["code"] for c in json.load(open(os.path.join(OUT, "communes.json")))]
    big_ok = [c for c in big if c in geo.index]

    K = Catalog(geo, n, big)

    # ------------------------------------------------------------ Météo-France series
    print("load Météo-France")
    cols = ["NUM_POSTE", "LAT", "LON", "ALTI", "AAAAMM", "TM", "TXAB", "TNAB", "RR", "NBJRR50", "RRAB"]
    fr = []
    for f in sorted(glob.glob(os.path.join(MET, "MENSQ_*.csv.gz"))):
        d = pd.read_csv(f, sep=";", usecols=cols, dtype={"NUM_POSTE": str})
        fr.append(d[d.AAAAMM <= 202512])
    mf = pd.concat(fr).drop_duplicates(["NUM_POSTE", "AAAAMM"])
    mf["year"] = mf.AAAAMM // 100
    st = mf.groupby("NUM_POSTE")[["LAT", "LON", "ALTI"]].last()
    sx, sy = TR.transform(st.LON.values, st.LAT.values)
    st["X"], st["Y"] = sx, sy

    def yearly(var, how):
        v = mf.dropna(subset=[var])
        g = v.groupby(["NUM_POSTE", "year"])[var].agg(["count", how])
        return g[g["count"] == 12][how].unstack()  # stations x years

    T = yearly("TM", "mean")                       # annual mean temperature
    Tmax_m = mf.dropna(subset=["TM"]).groupby(["NUM_POSTE", "year"]).TM.agg(["count", "max", "min"])
    Tmax_m = Tmax_m[Tmax_m["count"] == 12]
    AMP = (Tmax_m["max"] - Tmax_m["min"]).unstack()  # annual amplitude of monthly means
    XA = yearly("TXAB", "max"); NA_ = yearly("TNAB", "min")
    EXT = (XA - NA_)
    RRy = yearly("RR", "sum"); R50 = yearly("NBJRR50", "sum")
    RAB = mf.dropna(subset=["RRAB"]).groupby("NUM_POSTE").RRAB.max()
    print("  stations with annual T:", T.notna().any(axis=1).sum())

    def win(M, a, b, need=3):
        cols_ = [y for y in range(a, b + 1) if y in M.columns]
        sub = M[cols_]
        return sub.mean(axis=1).where(sub.notna().sum(axis=1) >= need)

    def maxchange(M, N):
        """Largest signed change over N years. N=1: consecutive annual values; N>=5: 5-year moving means."""
        years = sorted(M.columns)
        if N == 1:
            A = M
        else:
            A = M.T.rolling(5, min_periods=4).mean().T
        best = pd.Series(np.nan, index=M.index)
        for y in years:
            if y - N in A.columns:
                d = A[y] - A[y - N]
                upd = d.abs() > best.abs().fillna(-1)
                best = best.where(~(upd & d.notna()), d)
        return best

    stats = {
        "clim_ampl": win(AMP, 1991, 2020, 20),
        "clim_extreme": win(EXT, 1991, 2020, 15),
        "clim_dmax1": maxchange(T, 1),
        "clim_dmax5": maxchange(T, 5),
        "clim_dmax10": maxchange(T, 10),
        "clim_dmax20": maxchange(T, 20),
        "clim_dmax50": maxchange(T, 50),
        "clim_warm": win(T, 2021, 2025) - win(T, 1971, 1975),
        "clim_ampl_d": win(AMP, 2016, 2025, 6) - win(AMP, 1971, 1980, 6),
        "clim_rr50": win(R50, 1991, 2020, 15),
        "clim_rrab": RAB,
        "clim_rain_d": 100 * (win(RRy, 2016, 2025, 6) / win(RRy, 1971, 1980, 6) - 1),
    }
    # restrict long-horizon indicators to stations whose series covers the span
    span = T.notna().sum(axis=1)
    first = T.apply(lambda r_: r_.first_valid_index(), axis=1)
    stats["clim_dmax50"] = stats["clim_dmax50"].where(first <= 1975)
    stats["clim_dmax20"] = stats["clim_dmax20"].where(span >= 30)

    big_xy = np.c_[geo.loc[big_ok, "X"].values, geo.loc[big_ok, "Y"].values]

    st["terr"] = terr_of_lonlat(st.LON.values, st.LAT.values)
    hterr = np.array(cells["cells"].get("terr", [""] * n), dtype=object)
    cterr = np.array([d if len(d) == 3 else "" for d in geo.loc[big_ok, "dep"]], dtype=object)

    def interp(series, x, y, tt, k=6):
        """IDW between stations of the same territory only."""
        s_all = series.dropna()
        s_all = s_all[s_all.index.isin(st.index)]
        x = np.asarray(x, float); y = np.asarray(y, float); out = np.full(len(x), np.nan)
        for code in set(tt):
            m = tt == code
            s_ = s_all[st.loc[s_all.index, "terr"].values == code]
            if len(s_) == 0:
                continue
            kk = min(k, len(s_))
            d, ii = cKDTree(st.loc[s_.index, ["X", "Y"]].values).query(np.c_[x[m], y[m]], k=kk)
            d = d.reshape(-1, kk); ii = ii.reshape(-1, kk)
            w = 1 / np.maximum(d, 2000) ** 2
            out[m] = (s_.values[ii] * w).sum(1) / w.sum(1)
        return out, len(s_all)

    META = [
        ("clim_ampl", "Amplitude thermique annuelle", "↕️", "Écart moyen entre le mois le plus chaud et le mois le plus froid de l'année (normale 1991‑2020) : faible au bord de la mer, fort à l'intérieur des terres et en montagne. C'est le « gradient » de température dans l'année.", "temp", "fire"),
        ("clim_extreme", "Écart extrême de l'année", "🌡", "Différence entre la température la plus chaude et la plus froide relevées au cours d'une même année (moyenne 1991‑2020).", "temp", "fire"),
        ("clim_dmax1", "Plus forte variation en 1 an", "📉", "Plus grand écart de température moyenne annuelle entre deux années consécutives, depuis 1950 (signe : hausse + ou baisse −).", "dtemp", "div"),
        ("clim_dmax5", "Plus forte variation en 5 ans", "📈", "Plus grand écart entre la température moyenne (lissée sur 5 ans) et celle de 5 ans plus tôt, depuis 1950.", "dtemp", "div"),
        ("clim_dmax10", "Plus forte variation en 10 ans", "📈", "Plus grand écart entre la température moyenne lissée sur 5 ans et celle de 10 ans plus tôt, depuis 1950.", "dtemp", "div"),
        ("clim_dmax20", "Plus forte variation en 20 ans", "📈", "Plus grand écart entre la température moyenne lissée sur 5 ans et celle de 20 ans plus tôt (stations avec au moins 30 ans de mesures).", "dtemp", "div"),
        ("clim_dmax50", "Plus forte variation en 50 ans", "🔥", "Plus grand écart entre la température moyenne lissée sur 5 ans et celle de 50 ans plus tôt (stations ouvertes avant 1975).", "dtemp", "div"),
        ("clim_warm", "Réchauffement depuis 1975", "🌍", "Température moyenne 2021‑2025 moins température moyenne 1971‑1975.", "dtemp", "div"),
        ("clim_ampl_d", "Évolution de l'amplitude", "↔️", "Amplitude thermique annuelle 2016‑2025 moins celle de 1971‑1980 : positive si les étés se réchauffent plus vite que les hivers.", "dtemp", "div"),
        ("clim_rr50", "Pluies intenses", "⛈", "Nombre moyen de jours par an avec au moins 50 mm de pluie en 24 h (1991‑2020) : épisodes méditerranéens, orages.", "d1", "blue"),
        ("clim_rrab", "Record de pluie en un jour", "🌊", "Plus forte pluie tombée en 24 h relevée à la station la plus proche (toutes années disponibles).", "mm", "blue"),
        ("clim_rain_d", "Évolution des pluies", "💧", "Cumul annuel moyen 2016‑2025 comparé à 1971‑1980, en %.", "dpct", "div"),
    ]
    for id_, name, ic, desc, fmt, pal in META:
        hv, nst = interp(stats[id_], hX, hY, hterr)
        cv, _ = interp(stats[id_], big_xy[:, 0], big_xy[:, 1], cterr)
        dv = pd.Series(hv).groupby(hdep).mean()
        desc2 = desc + f" Interpolé entre {nst} stations."
        K.add_hex_field(id_, hv, dict(zip(big_ok, cv)), dv.to_dict(), float(np.nanmean(hv[hterr == ""])), name=name, g="Climat", ic=ic, desc=desc2,
                        src="Météo‑France, données climatologiques mensuelles 1950‑2025", fmt=fmt, pal=pal, log=False, clip=None, nd=1)

    # ------------------------------------------------------------ floods (GASPAR)
    print("inondations")
    G = os.path.join(RAW, "gaspar")
    catn = pd.read_csv(glob.glob(os.path.join(G, "catnat_*.csv"))[0], sep=";", dtype=str, usecols=["code_commune", "lib_risque_jo", "date_debut"])
    catn = catn[catn.lib_risque_jo.str.contains("nond|ubmersion|oulée", na=False) & (catn.date_debut >= "2016")]
    catn = catn.drop_duplicates(["code_commune", "date_debut"])
    K.add("flood_recent", "Inondations récentes", "Risques", "🌊", "Arrêtés de catastrophe naturelle pour inondation, coulée de boue ou submersion depuis 2016, en moyenne par commune.",
          "Géorisques, base GASPAR (nov. 2026)", catn.groupby("code_commune").size().reindex(geo.index).fillna(0), pd.Series(1.0, index=geo.index), fmt="d1", pal="blue")
    pp = pd.read_csv(glob.glob(os.path.join(G, "pprn_*.csv"))[0], sep=";", dtype=str)
    risk = pp[[c for c in pp.columns if c.startswith("LIBELLE RISQUE")]].fillna("").agg(" ".join, axis=1)
    etat = pp[[c for c in pp.columns if "ETAT" in c.upper() or "APPRO" in c.upper()]].fillna("").agg(" ".join, axis=1) if any("ETAT" in c.upper() for c in pp.columns) else pd.Series("Approuvé", index=pp.index)
    ppri = set(pp[risk.str.contains("nondation|ubmersion", case=False) & etat.str.contains("Approuv", case=False)]["CODE INSEE COMMUNE"])
    azi = set(pd.read_csv(glob.glob(os.path.join(G, "azi_*.csv"))[0], sep=";", dtype=str).cod_commune)
    K.add("flood_ppri", "Plan de prévention inondation", "Risques", "🛟", "Part de la population vivant dans une commune couverte par un plan de prévention des risques d'inondation (PPRI) approuvé.",
          "Géorisques, base GASPAR", geo["pop"].where(geo.index.isin(ppri), 0), geo["pop"], mult=100, fmt="pct", pal="blue")
    K.add("flood_azi", "Zones inondables cartographiées", "Risques", "🗺", "Part de la population vivant dans une commune couverte par un atlas des zones inondables.",
          "Géorisques, base GASPAR", geo["pop"].where(geo.index.isin(azi), 0), geo["pop"], mult=100, fmt="pct", pal="blue")

    # ------------------------------------------------------------ merge into catalog.json
    new_ids = {m["id"] for m in K.meta}
    cat["indicators"] = [m for m in cat["indicators"] if m["id"] not in new_ids] + K.meta
    cat["hex"].update(K.hex)
    for code, v in K.coms.items(): cat["communes"].setdefault(code, {}).update(v)
    for d, v in K.deps.items(): cat["depts"].setdefault(d, {}).update(v)
    cat["nat"].update(K.nat)
    with open(os.path.join(OUT, "catalog.json"), "w") as f:
        json.dump(cat, f, ensure_ascii=False, separators=(",", ":"))
    print("catalog.json", os.path.getsize(os.path.join(OUT, "catalog.json")) / 1e6, "MB,", len(cat["indicators"]), "indicators")


if __name__ == "__main__":
    main()
