"""Generic indicator catalogue built from many more public datasets (data.gouv.fr and the
ministry portals it references). Every indicator is computed at three levels from
commune-level numerators/denominators:
    hexes  ->  web/data/catalog.json["hex"][id]
    communes >= 30 000 hab. -> ["communes"][code][id]
    départements -> ["depts"][code][id]
plus a national reference ["nat"][id] and metadata ["indicators"].
The web client turns every indicator into a lens, a panel row and an explorer column.

Run after build.py / elections.py:  .venv/bin/python pipeline/extra2.py
"""
import glob, json, math, os

import numpy as np
import pandas as pd
from pyproj import Transformer
from scipy.spatial import cKDTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW, OUT = os.path.join(ROOT, "raw"), os.path.join(ROOT, "web/data")
X2 = os.path.join(RAW, "extra2")
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import TO_L93 as TR, keep_dept, terr_of_lonlat  # noqa: E402  (pseudo Lambert-93 with DROM insets)


def num(s):
    return pd.to_numeric(s.astype(str).str.replace(",", ".").str.strip(), errors="coerce")


class Catalog:
    def __init__(self, com, hexcount, big):
        self.com, self.n, self.big = com, hexcount, big
        self.meta, self.hex, self.coms, self.deps, self.nat = [], {}, {}, {}, {}

    def add(self, id, name, g, ic, desc, src, numer, denom=None, mult=1.0, fmt="d1", pal="seq", log=False, nd=1, clip=None):
        """numer/denom: pd.Series indexed by commune code. Without denom, values are summed (counts)."""
        c = self.com
        nu = numer.reindex(c.index)
        de = denom.reindex(c.index) if denom is not None else None
        if de is not None:
            ok = nu.notna() & de.notna() & (de > 0)
            nu, de = nu.where(ok), de.where(ok)
        def ratio(a, b):
            if b is None:
                return a
            return np.where(b > 0, a / b * mult, np.nan)
        def put(v):
            return None if v is None or not np.isfinite(v) else round(float(v), nd)
        # hexes
        hn = nu.groupby(c.hex).sum(min_count=1)
        hv = ratio(hn, de.groupby(c.hex).sum(min_count=1).reindex(hn.index)) if de is not None else hn
        arr = [None] * self.n
        for i, v in zip(hn.index, np.asarray(hv, float)):
            if i is not None and not pd.isna(i):
                arr[int(i)] = put(v)
        self.hex[id] = arr
        # départements
        dn = nu.groupby(c.dep).sum(min_count=1)
        dv = ratio(dn, de.groupby(c.dep).sum(min_count=1).reindex(dn.index)) if de is not None else dn
        for d, v in zip(dn.index, np.asarray(dv, float)):
            self.deps.setdefault(d, {})[id] = put(v)
        # communes >= 30k
        for code in self.big:
            if code in c.index:
                a = nu.get(code)
                b = de.get(code) if de is not None else None
                v = (a / b * mult if b and not pd.isna(b) and not pd.isna(a) else None) if de is not None else a
                self.coms.setdefault(code, {})[id] = put(v) if v is not None and not pd.isna(v) else None
        # national
        tn = nu.sum(min_count=1)
        self.nat[id] = put(tn / de.sum() * mult) if de is not None else put(tn)
        self.meta.append({"id": id, "name": name, "g": g, "ic": ic, "desc": desc, "src": src, "fmt": fmt, "pal": pal, "log": log, "clip": clip,
                          "sum": de is None})
        print(f"  {id:14s} nat={self.nat[id]}  hex filled={sum(v is not None for v in arr)}")

    def add_hex_field(self, id, hexvals, comvals, depvals, natval, **meta):
        self.hex[id] = [None if v is None or not np.isfinite(v) else round(float(v), meta.get("nd", 1)) for v in hexvals]
        for code, v in comvals.items():
            self.coms.setdefault(code, {})[id] = None if not np.isfinite(v) else round(float(v), meta.get("nd", 1))
        for d, v in depvals.items():
            self.deps.setdefault(d, {})[id] = None if not np.isfinite(v) else round(float(v), meta.get("nd", 1))
        self.nat[id] = round(float(natval), meta.get("nd", 1))
        self.meta.append({"id": id, **{k: v for k, v in meta.items() if k != "nd"}, "sum": False})
        print(f"  {id:14s} nat={self.nat[id]}")


def main():
    # ------------------------------------------------------------------ geography
    geo = pd.DataFrame(json.load(open(os.path.join(RAW, "communes.json")))).set_index("code")
    geo = geo[geo.codeDepartement.map(keep_dept) & geo.centre.notna()].copy()
    cells = json.load(open(os.path.join(OUT, "cells.json")))
    meta = json.load(open(os.path.join(OUT, "meta.json")))
    S, X0, Y1 = meta["hex"]["size"], meta["hex"]["x0"], meta["hex"]["y1"]
    geo["lon"] = geo.centre.map(lambda c: c["coordinates"][0]); geo["lat"] = geo.centre.map(lambda c: c["coordinates"][1])
    geo["X"], geo["Y"] = TR.transform(geo.lon.values, geo.lat.values)
    px, py = geo.X - X0, Y1 - geo.Y
    qf = (math.sqrt(3) / 3 * px - py / 3) / S; rf = (2 / 3 * py) / S; sf = -qf - rf
    q, r, s = np.round(qf), np.round(rf), np.round(sf)
    dq, dr, ds = abs(q - qf), abs(r - rf), abs(s - sf)
    m1 = (dq > dr) & (dq > ds); m2 = ~m1 & (dr > ds)
    q = np.where(m1, -r - s, q); r = np.where(m2, -q - s, r)
    cq, cr = cells["cells"]["q"], cells["cells"]["r"]
    idx = {a * 10000 + b: i for i, (a, b) in enumerate(zip(cq, cr))}
    geo["hex"] = [idx.get(int(a) * 10000 + int(b)) for a, b in zip(q, r)]
    geo["dep"] = geo.codeDepartement
    geo["pop"] = geo.population.fillna(0).astype(float)
    n = len(cq)
    ins = pd.read_parquet(os.path.join(ROOT, "build", "insee_wide.parquet"))
    icom = ins[ins.GEO_OBJECT == "COM"].set_index("GEO")
    geo["dw_main"] = icom.dw_main.reindex(geo.index)
    geo["pop80"] = icom.pop_80p.reindex(geo.index)
    geo["pop65"] = (icom.pop_65_79 + icom.pop_80p).reindex(geo.index)
    big = [c["code"] for c in json.load(open(os.path.join(OUT, "communes.json")))]

    mv = pd.read_csv(os.path.join(RAW, "v_mvt_commune.csv"), dtype=str)
    mv = mv[mv.MOD.isin(["31", "32", "33", "34", "41"]) & (mv.TYPECOM_AP == "COM") & (mv.COM_AV != mv.COM_AP)]
    remap = dict(zip(mv.COM_AV, mv.COM_AP))
    def cur(c):
        c = str(c).strip()
        if c[:2] not in ("2A", "2B"):
            c = c.split(".")[0].zfill(5)
        if c.startswith("751") and c != "75056": c = "75056"
        if c.startswith("6938"): c = "69123"
        if c[:3] == "132" and c[2:].isdigit() and 201 <= int(c[2:]) <= 216: c = "13055"
        k = 0
        while c in remap and k < 10: c = remap[c]; k += 1
        return c
    def by_com(df, col, valcol=None, how="sum"):
        d = df.copy(); d["_c"] = d[col].map(cur)
        if valcol is None:
            return d.groupby("_c").size().astype(float)
        return getattr(d.groupby("_c")[valcol], how)()

    K = Catalog(geo, n, big)
    POP = geo["pop"]

    # ================================================================== climate (Météo-France)
    print("climat")
    frames = []
    for f in sorted(glob.glob(os.path.join(X2, "meteo", "MENSQ_*_previous-*.csv.gz"))):
        d = pd.read_csv(f, sep=";", usecols=["NUM_POSTE", "LAT", "LON", "ALTI", "AAAAMM", "RR", "TM", "INST", "NBJGELEE", "NBJTX30"], dtype={"NUM_POSTE": str})
        d = d[(d.AAAAMM >= 199101) & (d.AAAAMM <= 202012)]
        frames.append(d)
    mf = pd.concat(frames)
    mf["year"] = mf.AAAAMM // 100
    st = mf.groupby("NUM_POSTE")[["LAT", "LON", "ALTI"]].first()
    norms = {}
    for var, agg in [("TM", "mean"), ("RR", "sum"), ("INST", "sum"), ("NBJGELEE", "sum"), ("NBJTX30", "sum")]:
        v = mf.dropna(subset=[var])
        full = v.groupby(["NUM_POSTE", "year"])[var].agg(["count", agg])
        full = full[full["count"] == 12][agg]
        yrs = full.groupby(level=0).size()
        norms[var] = full.groupby(level=0).mean()[yrs >= 20]
        print(f"    {var}: {len(norms[var])} stations")
    hx = np.array([[S * math.sqrt(3) * (a + b / 2), S * 1.5 * b] for a, b in zip(cq, cr)])
    hX, hY = X0 + hx[:, 0], Y1 - hx[:, 1]
    # hex elevation from the build (lens 'elev')
    helev = np.array([v if v is not None else 0 for v in cells["lenses"]["elev"]], float)
    st_terr = pd.Series(terr_of_lonlat(st.LON.values, st.LAT.values), index=st.index)

    def interp(var, x, y, z=None, lapse=0.0, k=6, tt=None):
        """IDW between stations of the same territory only (metropolitan France, or one DROM)."""
        s_all = norms[var]
        x = np.asarray(x, float); y = np.asarray(y, float)
        tt = np.full(len(x), "", dtype=object) if tt is None else np.asarray(tt, dtype=object)
        out = np.full(len(x), np.nan)
        for code in set(tt):
            m = tt == code
            s_ = s_all[st_terr.reindex(s_all.index).values == code]
            if len(s_) == 0:
                continue
            sx, sy = TR.transform(st.loc[s_.index, "LON"].values, st.loc[s_.index, "LAT"].values)
            kk = min(k, len(s_))
            d, ii = cKDTree(np.c_[sx, sy]).query(np.c_[x[m], y[m]], k=kk)
            d = d.reshape(-1, kk); ii = ii.reshape(-1, kk)
            w = 1 / np.maximum(d, 2000) ** 2
            vals = s_.values[ii]
            if lapse and z is not None:
                vals = vals + lapse * (np.asarray(z, float)[m][:, None] - st.loc[s_.index, "ALTI"].values[ii])
            out[m] = (vals * w).sum(1) / w.sum(1)
        return out
    big_ok = [c for c in big if c in geo.index]
    cx, cy = geo.loc[big_ok, "X"].values, geo.loc[big_ok, "Y"].values
    calt = np.array([helev[int(h)] if h is not None and not pd.isna(h) else 0 for h in geo.loc[big_ok, "hex"]])
    dep_of_hex = np.array(cells["cells"]["dep"])
    hterr = np.array(cells["cells"].get("terr", [""] * n), dtype=object)
    cterr = np.array([d if len(d) == 3 else "" for d in geo.loc[big_ok, "dep"]], dtype=object)
    for var, id_, name, ic, desc, fmt, pal, lapse, scale in [
        ("TM", "clim_temp", "Température moyenne", "🌡", "Température moyenne annuelle, normale 1991‑2020 interpolée entre stations Météo‑France (pondération inverse de la distance, correction d'altitude de −6,5 °C/km).", "temp", "fire", -0.0065, 1),
        ("RR", "clim_rain", "Précipitations", "🌧", "Cumul annuel moyen de précipitations, 1991‑2020.", "mm", "blue", 0, 1),
        ("INST", "clim_sun", "Ensoleillement", "☀️", "Durée annuelle moyenne d'ensoleillement, 1991‑2020 (stations équipées seulement, interpolation plus lâche).", "h", "fire", 0, 1 / 60),
        ("NBJGELEE", "clim_frost", "Jours de gel", "❄️", "Nombre moyen de jours de gel par an (température minimale ≤ 0 °C), 1991‑2020.", "d0", "blue", 0, 1),
        ("NBJTX30", "clim_hot", "Jours de forte chaleur", "🥵", "Nombre moyen de jours par an où la température maximale atteint 30 °C, 1991‑2020.", "d0", "fire", 0, 1)]:
        hv = interp(var, hX, hY, helev, lapse, tt=hterr) * scale
        cv = interp(var, cx, cy, calt, lapse, tt=cterr) * scale
        dv = pd.Series(hv).groupby(dep_of_hex).mean()
        K.add_hex_field(id_, hv, dict(zip(big_ok, cv)), dv.to_dict(), float(np.nanmean(hv[hterr == ""])), name=name, g="Climat", ic=ic, desc=desc,
                        src="Météo‑France, données climatologiques mensuelles", fmt=fmt, pal=pal, log=False, clip=None, nd=1)

    # ================================================================== santé
    print("santé")
    ap = pd.read_excel(os.path.join(X2, "apl_mg.xlsx"), sheet_name="APL 2024", header=None, skiprows=10, engine="calamine")
    ap = ap[[0, 2, 7]].dropna(subset=[0]); ap.columns = ["code", "apl", "pop"]
    ap["apl"] = num(ap.apl); ap["pop"] = num(ap["pop"]); ap["code"] = ap.code.astype(str).map(cur)
    ap = ap.groupby("code").apply(lambda g: pd.Series({"w": (g.apl * g["pop"]).sum(), "p": g["pop"].sum()}))
    K.add("apl_mg", "Accès aux généralistes", "Santé", "🩺", "Accessibilité potentielle localisée aux médecins généralistes (2024) : consultations accessibles par habitant et par an, en tenant compte de l'offre des communes voisines et de l'âge de la population. Sous 2,5 : zone sous‑dotée.",
          "DREES, APL 2024", ap.w, ap.p, fmt="d1", pal="green")
    fi = pd.read_csv(os.path.join(X2, "finess.csv"), sep=";", skiprows=1, header=None, dtype=str, on_bad_lines="skip")
    fi = fi[fi[0] == "structureet"]
    fi["code"] = fi[13].str.zfill(2).str[-2:] + fi[12].str.zfill(3)
    fi.loc[fi[13].isin(["2A", "2B"]), "code"] = fi[13] + fi[12].str.zfill(3)
    fi.loc[fi[13].isin(["9A", "9B", "9C", "9D", "9F"]), "code"] = "97" + fi[12].str.zfill(3)
    lab = fi[19].fillna("")
    hosp = fi[lab.str.contains(r"Centre Hospitalier|Hospitalier|Clinique|Etablissement de Soins|Lutte contre le Cancer|Hôpital", case=False, regex=True)]
    ehpad = fi[fi[18] == "500"]
    pharma = fi[fi[18] == "620"]
    K.add("hopitaux", "Hôpitaux & cliniques", "Santé", "🏥", "Établissements sanitaires (centres hospitaliers, CHU, cliniques, centres de lutte contre le cancer, soins de suite) recensés dans FINESS.",
          "FINESS, mai 2026", by_com(hosp, "code"), fmt="int", pal="green", log=True, nd=0)
    K.add("ehpad", "EHPAD", "Santé", "👵", "Établissements d'hébergement pour personnes âgées dépendantes, pour 10 000 habitants de 80 ans et plus.",
          "FINESS, mai 2026 ; INSEE RP 2023", by_com(ehpad, "code"), geo.pop80, mult=1e4, fmt="d1", pal="purple")
    K.add("pharmacies", "Pharmacies", "Santé", "💊", "Officines de pharmacie pour 10 000 habitants.", "FINESS, mai 2026", by_com(pharma, "code"), POP, mult=1e4, fmt="d1", pal="green")

    # ================================================================== finances locales
    print("finances")
    cc = pd.read_csv(os.path.join(X2, "comptes_communes.csv"), sep=";", dtype=str)
    d3 = cc.dep.str.zfill(3)
    cc["code"] = np.where(d3.isin(["101", "102", "103", "104", "106"]), "97" + cc.icom.str.zfill(3), d3.str[1:] + cc.icom.str.zfill(3))
    cc["code"] = cc.code.map(cur)
    for c_ in ["pop1", "charge", "dette", "perso", "pfb", "tfb", "caf", "equip", "prod"]:
        cc[c_] = num(cc[c_])
    cg = cc.groupby("code").agg(pop1=("pop1", "sum"), charge=("charge", "sum"), dette=("dette", "sum"), perso=("perso", "sum"),
                                pfb=("pfb", "sum"), equip=("equip", "sum"), tfbw=("tfb", lambda s: s.mean()))
    K.add("fin_charges", "Dépenses de fonctionnement", "Finances locales", "🏛", "Charges de fonctionnement du budget principal des communes, en euros par habitant (comptes 2025).",
          "DGFiP, comptes individuels des communes 2025", cg.charge * 1000, cg.pop1, fmt="eur", pal="seq", nd=0)
    K.add("fin_dette", "Dette communale", "Finances locales", "💳", "Encours de la dette des communes au 31/12/2025, en euros par habitant.",
          "DGFiP, comptes individuels des communes 2025", cg.dette * 1000, cg.pop1, fmt="eur", pal="fire", nd=0, clip=3000)
    K.add("fin_equip", "Investissement", "Finances locales", "🏗", "Dépenses d'équipement des communes en 2025, en euros par habitant.",
          "DGFiP, comptes individuels des communes 2025", cg.equip * 1000, cg.pop1, fmt="eur", pal="green", nd=0, clip=1200)
    K.add("fin_tfb", "Taux de taxe foncière", "Finances locales", "🧾", "Taux communal de la taxe foncière sur les propriétés bâties voté en 2025 (y compris l'ancienne part départementale), moyenne pondérée par la population.",
          "DGFiP, comptes individuels des communes 2025", cg.tfbw * cg.pop1, cg.pop1, fmt="pct", pal="fire")
    K.add("fin_perso", "Frais de personnel", "Finances locales", "👷", "Charges de personnel des communes, en euros par habitant.",
          "DGFiP, comptes individuels des communes 2025", cg.perso * 1000, cg.pop1, fmt="eur", pal="purple", nd=0)

    # ================================================================== énergie & logement
    print("énergie / logement")
    usec = ["FILIERE", "annee", "Code Commune", "CODE CATEGORIE CONSOMMATION", "Conso totale (MWh)", "Nb sites", "Taux de chauffage électrique"]
    parts = []
    import zipfile
    with zipfile.ZipFile(os.path.join(X2, "ore.zip")) as z:
        with z.open(z.namelist()[0]) as f:
            for ch in pd.read_csv(f, usecols=usec, dtype=str, chunksize=500000):
                parts.append(ch[(ch.annee == ch.annee.max()) | (ch.annee >= "2024")])
    ore = pd.concat(parts)
    yr = ore.annee.max(); ore = ore[ore.annee == yr]
    ore["mwh"] = num(ore["Conso totale (MWh)"])
    res = ore[ore["CODE CATEGORIE CONSOMMATION"] == "RES"]
    el = res[res.FILIERE == "Electricité"]; gz = res[res.FILIERE == "Gaz"]
    K.add("elec_res", "Électricité résidentielle", "Énergie & logement", "🔌", f"Consommation d'électricité du secteur résidentiel ({yr}), en MWh par habitant.",
          f"Agence ORE, consommation par commune {yr}", by_com(el, "Code Commune", "mwh"), POP, fmt="d1", pal="fire", nd=2)
    K.add("gaz_res", "Gaz résidentiel", "Énergie & logement", "🔥", f"Consommation de gaz naturel du secteur résidentiel ({yr}), en MWh par habitant (0 là où il n'y a pas de réseau).",
          f"Agence ORE, consommation par commune {yr}", by_com(gz, "Code Commune", "mwh").reindex(geo.index).fillna(0), POP, fmt="d1", pal="fire", nd=2)
    el["tce"] = num(el["Taux de chauffage électrique"])
    tce = el.dropna(subset=["tce"]).assign(_c=lambda d: d["Code Commune"].map(cur)).groupby("_c").tce.mean()
    if tce.max() <= 1.0: tce = tce * 100
    K.add("chauff_elec", "Chauffage électrique", "Énergie & logement", "♨️", "Part des résidences principales chauffées à l'électricité.",
          f"Agence ORE {yr} (d'après INSEE)", tce * geo.dw_main, geo.dw_main, fmt="pct", pal="blue")
    dpe = pd.read_csv(os.path.join(X2, "dpe_communes.csv"), dtype={"code_insee": str})
    dpe["code"] = dpe.code_insee.map(cur)
    dg = dpe.groupby("code").apply(lambda g: pd.Series({"fg": (g.pct_passoires_fg * g.nb_dpe).sum() / 100, "n": g.nb_dpe.sum()}))
    K.add("dpe_fg", "Passoires thermiques", "Énergie & logement", "🥶", "Part des logements diagnostiqués classés F ou G au DPE (diagnostics réalisés depuis juillet 2021).",
          "ADEME DPE, agrégats par commune 2026", dg.fg, dg.n, mult=100, fmt="pct", pal="fire")
    pi = pd.read_csv(os.path.join(X2, "piscines.csv"), dtype=str)
    pi["NB"] = num(pi.NB)
    K.add("piscines", "Piscines privées", "Énergie & logement", "🏊", "Piscines visibles au plan cadastral (2022), pour 100 résidences principales.",
          "Cadastre DGFiP, extraction C. Quest 2022", by_com(pi[pi.TYPECOM == "COM"], "COM", "NB"), geo.dw_main, mult=100, fmt="d1", pal="blue")

    # ================================================================== mobilité & équipements
    print("mobilité / sport")
    ir = pd.read_csv(os.path.join(X2, "irve.csv"), dtype=str, usecols=["code_insee_commune", "id_pdc_itinerance", "puissance_nominale"])
    ir = ir.drop_duplicates("id_pdc_itinerance")
    K.add("irve", "Bornes de recharge", "Mobilité", "⚡", "Points de recharge publics pour véhicules électriques, pour 10 000 habitants.",
          "Base nationale IRVE (data.gouv.fr), nov. 2026", by_com(ir.dropna(subset=["code_insee_commune"]), "code_insee_commune"), POP, mult=1e4, fmt="d1", pal="green", log=True)
    ve = pd.read_csv(os.path.join(X2, "velo.csv"), dtype={"geocode_commune": str})
    ve = ve[ve.date_mesure == ve.date_mesure.max()]
    K.add("velo", "Aménagements cyclables", "Mobilité", "🚲", "Kilomètres de pistes cyclables et voies vertes, pour 10 000 habitants.",
          "Ecolab / Géovélo via data.gouv.fr", by_com(ve, "geocode_commune", "valeur"), POP, mult=1e4, fmt="d1", pal="green", log=True)
    sp = pd.read_csv(os.path.join(X2, "sport.csv"), sep=";", dtype=str)
    sp.columns = [c.lstrip("﻿") for c in sp.columns]
    K.add("sport", "Équipements sportifs", "Mobilité", "🏟", "Équipements sportifs recensés (terrains, salles, bassins, courts, parcours…), pour 1 000 habitants.",
          "Ministère des Sports, Data ES", by_com(sp, "new_code"), POP, mult=1e3, fmt="d1", pal="green", log=True)
    bass = sp[sp.equip_type_famille.fillna("").str.contains("Bassin", case=False)]
    K.add("bassins", "Piscines publiques", "Mobilité", "🏊‍♂️", "Bassins de natation (piscines publiques ou ouvertes au public), pour 100 000 habitants.",
          "Ministère des Sports, Data ES", by_com(bass, "new_code"), POP, mult=1e5, fmt="d1", pal="blue")

    # ================================================================== agriculture
    bio = pd.read_csv(os.path.join(X2, "bio.csv"), dtype={"geocode_commune": str})
    bio = bio[bio.date_mesure == bio.date_mesure.max()]
    bg = bio.assign(_c=bio.geocode_commune.map(cur)).groupby("_c")[["numerateur", "denominateur"]].sum()
    K.add("bio", "Agriculture biologique", "Agriculture", "🥕", f"Part de la surface agricole utile cultivée en bio ({bio.date_mesure.max()[:4]}).",
          "Agence Bio / Ecolab", bg.numerateur, bg.denominateur, mult=100, fmt="pct", pal="green")

    # ================================================================== déplacements domicile-travail & arrivées (INSEE RP 2023)
    print("navettes / migrations")
    trs = ["tr_none", "tr_walk", "tr_bike", "tr_moto", "tr_car", "tr_public"]
    tr_tot = icom[trs].sum(axis=1, min_count=1)
    for id_, col, name, ic, desc, pal in [
        ("mob_car", "tr_car", "Voiture pour aller travailler", "🚗", "Part des actifs occupés qui vont travailler principalement en voiture, camion ou fourgonnette.", "fire"),
        ("mob_public", "tr_public", "Transports en commun", "🚇", "Part des actifs occupés qui vont travailler principalement en transports en commun.", "blue"),
        ("mob_bike", "tr_bike", "Vélo pour aller travailler", "🚲", "Part des actifs occupés qui vont travailler principalement à vélo (y compris électrique).", "green"),
        ("mob_walk", "tr_walk", "Marche pour aller travailler", "🚶", "Part des actifs occupés qui vont travailler principalement à pied.", "green")]:
        K.add(id_, name, "Mobilité", ic, desc, "INSEE, recensement 2023 (navettes)", icom[col], tr_tot, mult=100, fmt="pct", pal=pal)
    K.add("work_local", "Travaillent dans leur commune", "Mobilité", "🏠", "Part des actifs occupés qui travaillent dans leur commune de résidence.",
          "INSEE, recensement 2023 (navettes)", icom.work_same, icom.work_same + icom.work_other, mult=100, fmt="pct", pal="purple")
    K.add("newcomers", "Nouveaux arrivants", "Mobilité", "📦", "Part des habitants qui vivaient un an plus tôt dans une autre région, dans un autre DROM ou à l'étranger.",
          "INSEE, recensement 2023 (migrations résidentielles)", icom.mig_otherreg + icom.mig_dom + icom.mig_abroad, icom.pop1p, mult=100, fmt="pct", pal="seq")

    # ================================================================== programmes de l'État
    print("programmes")
    pvd = pd.read_csv(os.path.join(X2, "pvd.csv"), dtype=str)
    acv = pd.read_csv(os.path.join(X2, "acv.csv"), sep=";", dtype=str)
    fs = pd.read_csv(os.path.join(X2, "france_services.csv"), sep=";", dtype=str)
    fs.columns = [c.lstrip("﻿") for c in fs.columns]
    K.add("pvd", "Petites villes de demain", "Programmes publics", "🏘", "Communes lauréates du programme Petites villes de demain (revitalisation des villes de moins de 20 000 habitants).",
          "ANCT, 2026", by_com(pvd, "insee_com"), fmt="int", pal="purple", nd=0)
    K.add("acv", "Action cœur de ville", "Programmes publics", "❤️", "Villes moyennes du programme Action cœur de ville.", "ANCT / Caisse des Dépôts", by_com(acv, "insee_com"), fmt="int", pal="purple", nd=0)
    K.add("fservices", "France services", "Programmes publics", "🏢", "Guichets France services (accueil pour les démarches administratives), pour 10 000 habitants.",
          "ANCT, nov. 2026", by_com(fs, "insee_com"), POP, mult=1e4, fmt="d1", pal="green")
    flags = {}
    for code in big:
        f = []
        if code in set(pvd.insee_com): f.append("Petites villes de demain")
        if code in set(acv.insee_com.map(cur)): f.append("Action cœur de ville")
        if f: flags[code] = f

    out = {"indicators": K.meta, "hex": K.hex, "communes": K.coms, "depts": K.deps, "nat": K.nat, "flags": flags}
    with open(os.path.join(OUT, "catalog.json"), "w") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("catalog.json", os.path.getsize(os.path.join(OUT, "catalog.json")) / 1e6, "MB,", len(K.meta), "indicators")


if __name__ == "__main__":
    main()
