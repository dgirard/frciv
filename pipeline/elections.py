"""Election results 1999-2026 (presidential, legislative, European, municipal) and the
2000/2005 referendums, grouped into political families and aggregated to:
  - France métropolitaine, départements, communes >= 30 000 inhabitants  -> web/data/elections.json
  - hexes (national elections only)                                         -> web/data/elections_hex.json
Also writes web/data/communes.json (INSEE indicators for communes >= 30 000 hab.).

Sources: data.gouv.fr "Données des élections agrégées" (Ministère de l'Intérieur, par bureau de vote)
and the Ministry's bureau-level referendum files (RF00, RF05).
Run after build.py:  .venv/bin/python pipeline/elections.py
"""
import json, math, os, re, unicodedata
from collections import defaultdict

import numpy as np
import pandas as pd
from pyproj import Transformer  # noqa: F401

import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import TO_L93, ELECTION_DEPT, keep_dept, TERR, terr_of_lonlat  # noqa: E402
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW, BUILD, OUT = (os.path.join(ROOT, d) for d in ("raw", "build", "web/data"))
EL = os.path.join(RAW, "elections")

# --------------------------------------------------------------- families --
# Seven families. "GRA" (gauche radicale: Front de gauche / LFI) is kept apart from
# "EXG" (LO, NPA, POI...) whenever it ran under its own label; joint unions of the left
# (NUPES 2022, NFP 2024, union lists) count as GAU.
FAMILIES = [
    ("EXG", "Extrême gauche", "#8b1a1a"),
    ("GRA", "Gauche radicale (FG, LFI)", "#c9302c"),
    ("GAU", "Gauche & écologistes", "#e8708a"),
    ("CEN", "Centre", "#f0b43c"),
    ("DRO", "Droite", "#4a86dc"),
    ("EXD", "Extrême droite", "#6a5acd"),
    ("DIV", "Divers & régionalistes", "#9a9a8a"),
]
FAM_IDX = {f[0]: i for i, f in enumerate(FAMILIES)}

NUANCE = {}
def setf(fam, *codes):
    for c in codes:
        NUANCE[c] = fam
setf("EXG", "EXG", "LO", "LCR", "LXG", "LEXG", "DXG", "POI", "NPA")
setf("GRA", "FG", "LFG", "FI", "LFI", "LCOP")
setf("GAU", "GAU", "SOC", "COM", "VEC", "PRG", "RDG", "DVG", "LPS", "LSOC", "LCOM", "LVEC", "LVE", "LPC", "LDG", "LUG", "UG",
     "NUP", "LDVG", "PREP", "GEN", "PLP", "LGC", "MRC")
setf("CEN", "UDF", "UDFD", "MDM", "MODM", "REM", "ENS", "LENS", "LREM", "NCE", "CEN", "ALLI", "PRV", "UDI", "LUDI", "LUC", "LUDF",
     "LCMD", "DVC", "LDVC", "HOR", "LHOR", "LMDM", "LREN", "REN", "LMC", "PR", "LCEN")
setf("DRO", "UMP", "LUMP", "LR", "LLR", "DVD", "LDVD", "MAJ", "LMAJ", "DTE", "DL", "MPF", "DLF", "DSV", "LDSV", "LDD", "LUD", "RPF",
     "LUMP", "LDLF")
setf("EXD", "FN", "LFN", "RN", "LRN", "REC", "LREC", "UXD", "LUXD", "EXD", "LEXD", "MNR", "FRN", "MNA", "UDR", "LUDR", "LXD")
setf("DIV", "DIV", "LDIV", "REG", "LREG", "ECO", "LECO", "LEC", "AUT", "LAUT", "CPNT", "LCP", "LDV", "ANM", "LANM")

PRES = {  # presidential candidates
    "CHIRAC": "DRO", "LE PEN": "EXD", "JOSPIN": "GAU", "BAYROU": "CEN", "LAGUILLER": "EXG", "CHEVENEMENT": "GAU", "MAMERE": "GAU",
    "BESANCENOT": "EXG", "SAINT-JOSSE": "DIV", "MADELIN": "DRO", "HUE": "GAU", "MEGRET": "EXD", "TAUBIRA": "GAU", "LEPAGE": "DIV",
    "BOUTIN": "DRO", "GLUCKSTEIN": "EXG", "SARKOZY": "DRO", "ROYAL": "GAU", "DE VILLIERS": "DRO", "BUFFET": "GAU", "VOYNET": "GAU",
    "BOVE": "GRA", "NIHOUS": "DIV", "SCHIVARDI": "EXG", "HOLLANDE": "GAU", "MELENCHON": "GRA", "JOLY": "GAU", "DUPONT-AIGNAN": "DRO",
    "POUTOU": "EXG", "ARTHAUD": "EXG", "CHEMINADE": "DIV", "MACRON": "CEN", "FILLON": "DRO", "HAMON": "GAU", "LASSALLE": "DIV",
    "ASSELINEAU": "DIV", "ZEMMOUR": "EXD", "PECRESSE": "DRO", "JADOT": "GAU", "ROUSSEL": "GAU", "HIDALGO": "GAU",
}
EURO2019 = {  # 2019 European lists have no nuance in the source
    "PRENEZ LE POUVOIR": "EXD", "RENAISSANCE": "CEN", "EUROPE ECOLOGIE": "GAU", "UNION DROITE-CENTRE": "DRO",
    "LA FRANCE INSOUMISE": "GRA", "ENVIE D'EUROPE": "GAU", "DEBOUT LA FRANCE": "DRO", "LISTE CITOYENNE": "GAU",
    "LES EUROPEENS": "CEN", "POUR L'EUROPE DES GENS": "GAU", "PARTI ANIMALISTE": "DIV", "URGENCE ECOLOGIE": "DIV",
    "ENSEMBLE POUR LE FREXIT": "DIV", "LUTTE OUVRIERE": "EXG", "LES PATRIOTES": "EXD", "ALLIANCE JAUNE": "DIV",
    "DECROISSANCE 2019": "DIV", "ALLONS ENFANTS": "DIV", "UDLEF": "DIV", "PARTI PIRATE": "DIV", "EUROPE AU SERVICE DES PEUPLES": "EXG",
}

TYPES = {"pres": "Présidentielle", "legi": "Législatives", "euro": "Européennes", "muni": "Municipales", "refe": "Référendum"}
KEEP = re.compile(r"^\d{4}_(pres_t[12]|legi_t1|euro_t1|muni_t1)$")
NATIONAL = ("pres", "legi", "euro", "refe")  # comparable everywhere -> hex lenses


def strip(s):
    return unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode().upper().strip()


def norm_com(code):
    code = str(code)
    if code.startswith("751") and len(code) == 5 and code != "75056": return "75056"
    if code.startswith("6938"): return "69123"
    if code.startswith("132") and code[2:3] == "2" and code not in ("13055",) and int(code[2:]) >= 201 and int(code[2:]) <= 216: return "13055"
    return code


def family(eid, row):
    t = eid.split("_")[1]
    if t == "pres":
        n = strip(row.nom).replace("DE VILLIERS", "DE VILLIERS")
        return PRES.get(n, "DIV")
    if eid == "2019_euro_t1":
        return EURO2019.get(strip(row.libelle_abrege_liste), "DIV")
    if isinstance(row.nuance, str) and row.nuance in NUANCE:
        return NUANCE[row.nuance]
    return None  # unknown / non classé


def main():
    print("load")
    gen = pd.read_parquet(os.path.join(EL, "general_results.parquet"),
                          columns=["id_election", "code_departement", "code_commune", "inscrits", "votants", "exprimes"])
    gen = gen[gen.id_election.str.match(KEEP.pattern)]
    cand = pd.read_parquet(os.path.join(EL, "candidats_results.parquet"),
                           columns=["id_election", "code_departement", "code_commune", "voix", "nuance", "nom", "prenom", "libelle_abrege_liste", "nom_tete_liste"])
    cand = cand[cand.id_election.str.match(KEEP.pattern)]

    # family per distinct (election, nuance, nom, liste)
    key = ["id_election", "nuance", "nom", "prenom", "libelle_abrege_liste", "nom_tete_liste"]
    u = cand[key].drop_duplicates().copy()
    u["fam"] = [family(r.id_election, r) for r in u.itertuples()]
    def S_(v):
        return v.strip() if isinstance(v, str) and v.strip() and v.strip().lower() != "nan" else None
    def tc(v):
        v = S_(v)
        return None if v is None else (v.title() if v.isupper() else v)
    def label(r):
        t = r.id_election.split("_")[1]
        if t == "pres":
            return " ".join(x for x in (tc(r.prenom), tc(r.nom)) if x)
        if t == "legi":
            return r.nuance or "?"
        if t == "euro":
            return S_(r.libelle_abrege_liste) or tc(r.nom_tete_liste) or tc(r.nom) or r.nuance or "?"
        lab = S_(r.libelle_abrege_liste)
        who = tc(r.nom_tete_liste) or " ".join(x for x in (tc(r.prenom), tc(r.nom)) if x) or None
        if lab:
            return lab.title() if lab.isupper() and len(lab) > 6 else lab
        return who or "?"
    u["label"] = [label(r) for r in u.itertuples()]
    cand = cand.merge(u, on=key, how="left")
    # European lists before 2019 are reported candidate by candidate within a list: group by nuance
    eu_old = cand.id_election.isin(["1999_euro_t1", "2004_euro_t1", "2009_euro_t1", "2014_euro_t1"]) & cand.nuance.notna()
    cand.loc[eu_old, "label"] = cand.loc[eu_old, "nuance"]
    cand["com"] = cand.code_commune.map(norm_com)
    # Paris/Lyon/Marseille vote by sector before 2026: group municipal lists by nuance there
    plm = cand.com.isin(["75056", "69123", "13055"]) & cand.id_election.str.match(r"^20(08|14|20)_muni") & cand.nuance.notna()
    cand.loc[plm, "label"] = "Listes " + cand.loc[plm, "nuance"]
    gen["com"] = gen.code_commune.map(norm_com)

    # report classification coverage
    cov = cand.assign(ok=cand.fam.notna() * cand.voix).groupby("id_election")[["ok", "voix"]].sum()
    print((cov.ok / cov.voix * 100).round(1).to_string())

    for df_ in (cand, gen):  # overseas départements: ZA..ZM -> 971..976
        df_["code_departement"] = df_.code_departement.replace(ELECTION_DEPT)
    metro = lambda s: s.map(keep_dept)
    cand = cand[metro(cand.code_departement)]
    gen = gen[metro(gen.code_departement)]

    # --- referendums ---------------------------------------------------
    refs = []
    for fn, eid, cols in [("RF00_BVot.txt", "2000_refe_t1", ["tour", "dep", "com", "nom", "bv", "ins", "vot", "abs", "exp", "rep", "voix"]),
                          ("RF05_BVot.txt", "2005_refe_t1", ["tour", "reg", "dep", "arr", "circ", "can", "com", "insref", "nom", "bv", "ins", "vot", "abs", "exp", "rep", "voix"])]:
        rows = []
        with open(os.path.join(EL, fn), encoding="latin1") as f:
            for line in f:
                if line.startswith("--") or not line.strip():
                    continue
                p = line.rstrip("\r\n").split(";")
                n = len(cols)
                if len(p) > n:  # commune names containing ';'
                    k = cols.index("nom")
                    p = p[:k] + [";".join(p[k:k + len(p) - n + 1])] + p[k + len(p) - n + 1:]
                rows.append(dict(zip(cols, p)))
        r = pd.DataFrame(rows)
        r["dep"] = r.dep.replace(ELECTION_DEPT)
        r = r[r.dep.map(keep_dept)]
        r["com"] = np.where(r.dep.str.len() == 3, "97" + r.com.str.zfill(3).str[-3:], r.dep + r.com.str.zfill(3).str[-3:])
        r["com"] = r.com.map(norm_com)
        for c in ("ins", "vot", "exp", "voix"):
            r[c] = pd.to_numeric(r[c], errors="coerce").fillna(0).astype(int)
        g = r.drop_duplicates(["com", "bv"])[["com", "dep", "ins", "vot", "exp"]].rename(columns={"ins": "inscrits", "vot": "votants", "exp": "exprimes", "dep": "code_departement"})
        g["id_election"] = eid
        gen = pd.concat([gen, g], ignore_index=True)
        c = r[["com", "dep", "rep", "voix"]].rename(columns={"dep": "code_departement"})
        c["label"] = c.rep.str.strip().str.capitalize()
        c["fam"] = None
        c["id_election"] = eid
        refs.append(c)
    cand = pd.concat([cand] + refs, ignore_index=True)

    # --- communes >= 30 000 ---------------------------------------------
    ins = pd.read_parquet(os.path.join(BUILD, "insee_wide.parquet"))
    icom = ins[ins.GEO_OBJECT == "COM"].set_index("GEO")
    geo = pd.DataFrame(json.load(open(os.path.join(RAW, "communes.json")))).set_index("code")
    geo = geo[geo.codeDepartement.map(keep_dept)]
    big = icom[(icom["pop"] >= 30000) & icom.index.isin(geo.index)].sort_values("pop", ascending=False)
    print("communes >= 30k:", len(big))
    # old commune codes -> current ones (mergers since 1999), from the INSEE COG movements file
    mv = pd.read_csv(os.path.join(RAW, "v_mvt_commune.csv"), dtype=str)
    mv = mv[mv.MOD.isin(["31", "32", "33", "34", "41"]) & (mv.TYPECOM_AP == "COM") & (mv.COM_AV != mv.COM_AP)]
    remap = dict(zip(mv.COM_AV, mv.COM_AP))
    remap.update({d["code"]: d["chefLieu"] for d in json.load(open(os.path.join(RAW, "communes_deleguees.json"))) if d.get("chefLieu") and d["code"] not in remap})
    def resolve(c, seen=0):
        while c in remap and seen < 10 and remap[c] != c:
            c = remap[c]; seen += 1
        return c
    cand["com"] = cand.com.map(resolve)
    gen["com"] = gen.com.map(resolve)

    # --- elections list ----------------------------------------------------
    eids = sorted(gen.id_election.unique(), key=lambda e: (e[:4], e))
    elections = []
    for e in eids:
        y, t, r = e.split("_")
        lab = f"{TYPES[t]} {y}" + (f" · {r[1]}ᵉ tour" if t == "pres" else (" · 1ᵉʳ tour" if t in ("legi", "muni") else ""))
        if e == "2000_refe_t1": lab = "Référendum 2000 · quinquennat"
        if e == "2005_refe_t1": lab = "Référendum 2005 · traité constitutionnel européen"
        elections.append({"id": e, "type": t, "year": int(y), "round": int(r[1]), "label": lab})

    # --- aggregation helper ------------------------------------------------
    def agg(level_col, keys):
        g = gen.groupby(["id_election", level_col])[["inscrits", "votants", "exprimes"]].sum()
        fam = cand[cand.fam.notna()].groupby(["id_election", level_col, "fam"]).voix.sum()
        lab = cand.groupby(["id_election", level_col, "label", "fam"], dropna=False).voix.sum().reset_index()
        out = defaultdict(dict)
        fam_d = defaultdict(dict)
        for (e, k, f), v in fam.items():
            fam_d[(e, k)][f] = v
        lab = lab.sort_values("voix", ascending=False)
        top_d = defaultdict(list)
        for row in lab.itertuples(index=False):
            e, k = row.id_election, getattr(row, level_col)
            if len(top_d[(e, k)]) < 6:
                top_d[(e, k)].append((row.label, row.fam, row.voix))
        for (e, k), r in g.iterrows():
            if keys is not None and k not in keys:
                continue
            ex = r.exprimes or 1
            fams = [round(100 * fam_d[(e, k)].get(f, 0) / ex, 1) for f, _, _ in FAMILIES]
            top = [[str(l), f if isinstance(f, str) else None, round(100 * v / ex, 1)] for l, f, v in top_d[(e, k)]]
            out[str(k)][e] = {"i": int(r.inscrits), "v": int(r.votants), "x": int(r.exprimes), "f": fams, "t": top}
        return out

    print("aggregate")
    gen["fr"] = "FR"; cand["fr"] = "FR"
    gen["dep"] = gen.code_departement; cand["dep"] = cand.code_departement
    res = {"FR": agg("fr", None)["FR"]}
    for k, v in agg("dep", None).items():
        res["D:" + k] = v
    for k, v in agg("com", set(big.index)).items():
        res["C:" + k] = v
    # municipal results are not meaningful above the commune: drop them for FR/depts
    for k in list(res):
        if not k.startswith("C:"):
            res[k] = {e: v for e, v in res[k].items() if "_muni_" not in e}

    with open(os.path.join(OUT, "elections.json"), "w") as f:
        json.dump({"elections": elections, "families": [{"id": a, "name": b, "color": c} for a, b, c in FAMILIES], "res": res},
                  f, ensure_ascii=False, separators=(",", ":"))
    print("  elections.json", os.path.getsize(os.path.join(OUT, "elections.json")) / 1e6, "MB")

    # --- hex level (national elections) ----------------------------------
    cells = json.load(open(os.path.join(OUT, "cells.json")))["cells"]
    meta = json.load(open(os.path.join(OUT, "meta.json")))
    S = meta["hex"]["size"]; X0 = meta["hex"]["x0"]; Y1 = meta["hex"]["y1"]
    tr = TO_L93  # pseudo Lambert-93: DROM land in their insets
    geo["lon"] = geo.centre.map(lambda c: c["coordinates"][0] if isinstance(c, dict) else np.nan)
    geo["lat"] = geo.centre.map(lambda c: c["coordinates"][1] if isinstance(c, dict) else np.nan)
    geo = geo.dropna(subset=["lon"])
    X, Y = tr.transform(geo.lon.values, geo.lat.values)
    px, py = X - X0, Y1 - Y
    qf = (math.sqrt(3) / 3 * px - py / 3) / S; rf = (2 / 3 * py) / S; sf = -qf - rf
    q, r, s = np.round(qf), np.round(rf), np.round(sf)
    dq, dr, ds = abs(q - qf), abs(r - rf), abs(s - sf)
    m1 = (dq > dr) & (dq > ds); m2 = ~m1 & (dr > ds)
    q = np.where(m1, -r - s, q); r = np.where(m2, -q - s, r)
    geo["hk"] = (q.astype(int) * 10000 + r.astype(int))
    idx = {qq * 10000 + rr: i for i, (qq, rr) in enumerate(zip(cells["q"], cells["r"]))}
    com_hex = {c: idx.get(k) for c, k in geo.hk.items()}
    nat_e = [e for e in eids if e.split("_")[1] in NATIONAL]
    gen["hex"] = gen.com.map(com_hex)
    cand["hex"] = cand.com.map(com_hex)
    print("  unmatched voters share:", round(100 * gen[gen.hex.isna()].inscrits.sum() / gen.inscrits.sum(), 2), "%")
    G = gen[gen.id_election.isin(nat_e) & gen.hex.notna()].groupby(["id_election", "hex"])[["inscrits", "votants", "exprimes"]].sum()
    Fm = cand[cand.id_election.isin(nat_e) & cand.hex.notna() & cand.fam.notna()].groupby(["id_election", "hex", "fam"]).voix.sum()
    Rf = cand[cand.id_election.isin(["2000_refe_t1", "2005_refe_t1"]) & cand.hex.notna() & (cand.label == "Oui")].groupby(["id_election", "hex"]).voix.sum()
    n = len(cells["q"])
    hexout = {}
    for e in nat_e:
        ge = G.loc[e] if e in G.index.get_level_values(0) else None
        if ge is None:
            continue
        ins_ = np.zeros(n); vot = np.zeros(n); exp_ = np.zeros(n)
        hi = ge.index.astype(int).values
        ins_[hi] = ge.inscrits.values; vot[hi] = ge.votants.values; exp_[hi] = ge.exprimes.values
        d = {"abst": [round(1000 * (1 - v / i)) if i > 0 else None for v, i in zip(vot, ins_)]}
        if e.split("_")[1] == "refe":
            oui = np.zeros(n)
            re_ = Rf.loc[e]; oui[re_.index.astype(int).values] = re_.values
            d["OUI"] = [round(1000 * o / x) if x > 0 else None for o, x in zip(oui, exp_)]
        else:
            fe = Fm.loc[e].unstack(fill_value=0)
            for f, _, _ in FAMILIES:
                arr = np.zeros(n)
                if f in fe.columns:
                    arr[fe.index.astype(int).values] = fe[f].values
                d[f] = [round(1000 * a / x) if x > 0 else None for a, x in zip(arr, exp_)]
        hexout[e] = d
    with open(os.path.join(OUT, "elections_hex.json"), "w") as f:
        json.dump(hexout, f, separators=(",", ":"))
    print("  elections_hex.json", os.path.getsize(os.path.join(OUT, "elections_hex.json")) / 1e6, "MB")

    # --- communes >= 30k: INSEE profile ----------------------------------
    keep = ["pop", "pop2012", "pop1968", "area_km2", "actifs", "chomeurs", "jobs", "pcs_agri", "pcs_artisan", "pcs_cadre", "pcs_inter",
            "pcs_employe", "pcs_ouvrier", "jobs_industry", "jobs_agri", "jobs_public", "med_income", "poverty", "salary", "pop_nonscol",
            "dip_none", "dip_bac5", "dw", "dw_main", "dw_second", "dw_vacant", "dw_social", "dw_owner", "pop_65_79", "pop_80p", "pop_lt15",
            "births", "deaths", "bpe_doctor", "estab"]
    aav = pd.read_excel(os.path.join(RAW, "aav", "AAV2020_au_01-01-2026.xlsx"), "Composition_communale", skiprows=5, dtype=str, engine="calamine").set_index("CODGEO")
    reg = {d: r for d, r in zip(geo.codeDepartement, geo.codeRegion)}
    communes = []
    for code, row in big.iterrows():
        g_ = geo.loc[code]
        h = com_hex.get(code)
        c = {"code": code, "name": g_.nom, "dep": g_.codeDepartement, "reg": reg.get(g_.codeDepartement),
             "q": int(cells["q"][h]) if h is not None else None, "r": int(cells["r"][h]) if h is not None else None,
             "lon": round(g_.lon, 4), "lat": round(g_.lat, 4), "aav": aav.AAV2020.get(code)}
        _x, _y = tr.transform(g_.lon, g_.lat)
        c["x"], c["y"] = round((_x - X0) / 1000, 2), round((Y1 - _y) / 1000, 2)
        for k in keep:
            v = row.get(k)
            c[k] = None if v is None or (isinstance(v, float) and math.isnan(v)) else (round(float(v), 1) if k == "poverty" else int(round(float(v))))
        communes.append(c)
    with open(os.path.join(OUT, "communes.json"), "w") as f:
        json.dump(communes, f, ensure_ascii=False, separators=(",", ":"))
    print("  communes.json", len(communes))


if __name__ == "__main__":
    main()
