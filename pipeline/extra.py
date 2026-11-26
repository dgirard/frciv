"""More data.gouv.fr datasets, reconciled onto hexes, communes >= 30 000 hab. and départements.

  - DVF (prix de l'immobilier au m², 10 derniers semestres)            data.gouv.fr / DGFiP
  - Carte des loyers 2025 (loyer d'annonce au m²)                       Ministère de la Transition écologique
  - Délinquance enregistrée par commune (2025)                          SSMSI, Ministère de l'Intérieur
  - Indice de position sociale des écoles (2024-25)                     Éducation nationale
  - Répertoire national des élus : maires et conseillers municipaux     Ministère de l'Intérieur
  - Accidents corporels de la circulation 2023-2025 (BAAC)              ONISR, Ministère de l'Intérieur
  - Déploiement de la fibre (FttH) par commune, T2 2026                  ARCEP
  - Potentiel radon des communes                                         ASN / IRSN
  - Quartiers prioritaires de la politique de la ville 2024             ANCT
  - Festivals en France                                                  Ministère de la Culture
  - Prénoms par département depuis 1900                                  INSEE

Run after build.py and elections.py:  .venv/bin/python pipeline/extra.py
"""
import glob, json, math, os
from collections import defaultdict

import numpy as np
import pandas as pd
from pyproj import Transformer

import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import TO_L93, ELECTION_DEPT, keep_dept, TERR, terr_of_lonlat  # noqa: E402
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW, OUT = os.path.join(ROOT, "raw"), os.path.join(ROOT, "web/data")
X_ = os.path.join(RAW, "extra")


def num(s):
    return pd.to_numeric(s.astype(str).str.replace(",", ".").str.strip(), errors="coerce")


def main():
    # ---------------------------------------------------------- geography
    geo = pd.DataFrame(json.load(open(os.path.join(RAW, "communes.json")))).set_index("code")
    geo = geo[geo.codeDepartement.map(keep_dept) & geo.centre.notna()]
    cells = json.load(open(os.path.join(OUT, "cells.json")))["cells"]
    meta = json.load(open(os.path.join(OUT, "meta.json")))
    S, X0, Y1 = meta["hex"]["size"], meta["hex"]["x0"], meta["hex"]["y1"]
    tr = TO_L93
    X, Y = tr.transform(geo.centre.map(lambda c: c["coordinates"][0]).values, geo.centre.map(lambda c: c["coordinates"][1]).values)
    px, py = X - X0, Y1 - Y
    qf = (math.sqrt(3) / 3 * px - py / 3) / S; rf = (2 / 3 * py) / S; sf = -qf - rf
    q, r, s = np.round(qf), np.round(rf), np.round(sf)
    dq, dr, ds = abs(q - qf), abs(r - rf), abs(s - sf)
    m1 = (dq > dr) & (dq > ds); m2 = ~m1 & (dr > ds)
    q = np.where(m1, -r - s, q); r = np.where(m2, -q - s, r)
    idx = {qq * 10000 + rr: i for i, (qq, rr) in enumerate(zip(cells["q"], cells["r"]))}
    geo["hex"] = [idx.get(int(a) * 10000 + int(b)) for a, b in zip(q, r)]
    geo["pop"] = geo.population.fillna(0)
    n = len(cells["q"])

    mv = pd.read_csv(os.path.join(RAW, "v_mvt_commune.csv"), dtype=str)
    mv = mv[mv.MOD.isin(["31", "32", "33", "34", "41"]) & (mv.TYPECOM_AP == "COM") & (mv.COM_AV != mv.COM_AP)]
    remap = dict(zip(mv.COM_AV, mv.COM_AP))
    def cur(c):
        c = str(c).strip().zfill(5) if str(c)[:2] not in ("2A", "2B") else str(c).strip()
        if c.startswith("751") and c != "75056": c = "75056"
        if c.startswith("6938"): c = "69123"
        if c[:3] == "132" and 201 <= int(c[2:]) <= 216: c = "13055"
        k = 0
        while c in remap and k < 10: c = remap[c]; k += 1
        return c

    C = pd.DataFrame(index=geo.index)  # per-commune metrics
    D = defaultdict(dict)               # per-département metrics
    big = {c["code"] for c in json.load(open(os.path.join(OUT, "communes.json")))}
    BIG = defaultdict(dict)             # extra details for communes >= 30k

    # ---------------------------------------------------------- DVF
    print("dvf")
    dv = pd.read_csv(os.path.join(X_, "dvf_stats.csv"), dtype=str)
    for col in ["nb_ventes_whole_apt_maison", "med_prix_m2_whole_apt_maison", "med_prix_m2_whole_appartement", "med_prix_m2_whole_maison",
                "nb_ventes_whole_appartement", "nb_ventes_whole_maison"]:
        dv[col] = num(dv[col])
    dc = dv[dv.echelle_geo == "commune"].copy()
    dc["code"] = dc.code_geo.map(cur)
    dc = dc.groupby("code").agg(n=("nb_ventes_whole_apt_maison", "sum"), m2=("med_prix_m2_whole_apt_maison", "median"),
                                app=("med_prix_m2_whole_appartement", "median"), mai=("med_prix_m2_whole_maison", "median"))
    C["dvf_n"] = dc.n; C["dvf_m2"] = dc.m2; C["dvf_app"] = dc.app; C["dvf_mai"] = dc.mai
    for _, row in dv[dv.echelle_geo == "departement"].iterrows():
        D[row.code_geo].update({"dvf_m2": row.med_prix_m2_whole_apt_maison, "dvf_app": row.med_prix_m2_whole_appartement,
                                "dvf_mai": row.med_prix_m2_whole_maison, "dvf_n": row.nb_ventes_whole_apt_maison})

    # ---------------------------------------------------------- rents
    print("loyers")
    for kind, fn in [("loyer_app", "loyer_app.csv"), ("loyer_mai", "loyer_mai.csv")]:
        lo = pd.read_csv(os.path.join(X_, fn), sep=";", dtype=str, encoding="latin1")
        lo["v"] = num(lo.loypredm2)
        lo["code"] = lo.INSEE_C.map(cur)
        C[kind] = lo.groupby("code").v.mean()

    # ---------------------------------------------------------- crime
    print("délinquance")
    de = pd.read_parquet(os.path.join(X_, "delinquance.parquet"))
    year = int(de.annee.max())
    de = de[de.annee == year].copy()
    de["indicateur"] = de.indicateur.astype(str)
    GROUPS = {
        "crime_viol": ["Violences physiques intrafamiliales", "Violences physiques hors cadre familial", "Violences sexuelles"],
        "crime_vol": ["Vols avec armes", "Vols violents sans arme", "Vols sans violence contre des personnes"],
        "crime_cambr": ["Cambriolages de logement"],
        "crime_veh": ["Vols de véhicule", "Vols dans les véhicules", "Vols d'accessoires sur véhicules"],
        "crime_degr": ["Destructions et dégradations volontaires"],
        "crime_stup": ["Usage de stupéfiants", "Trafic de stupéfiants"],
        "crime_escr": ["Escroqueries et fraudes aux moyens de paiement"],
    }
    de["code"] = de.CODGEO_2026.map(cur)
    diff = de[de.est_diffuse == "diff"]
    for g, inds in GROUPS.items():
        C[g] = diff[diff.indicateur.isin(inds)].groupby("code").nombre.sum()
    C["crime_pop"] = diff.groupby("code").insee_pop.first()  # population of communes whose figures are published
    dd = pd.read_csv(os.path.join(X_, "delinquance_dep.csv"), sep=";", dtype=str)
    dd = dd[dd.annee.astype(int) == year]
    dd["nombre"] = num(dd.nombre); dd["insee_pop"] = num(dd.insee_pop)
    for dep, g_ in dd.groupby("Code_departement"):
        pop = g_.insee_pop.iloc[0]
        for gname, inds in GROUPS.items():
            D[dep][gname] = round(1000 * g_[g_.indicateur.isin(inds)].nombre.sum() / pop, 2)
    crime_year = year

    # ---------------------------------------------------------- IPS écoles
    print("ips")
    ip = pd.read_csv(os.path.join(X_, "ips_ecoles.csv"), sep=";", dtype=str)
    last = sorted(ip.rentree_scolaire.unique())[-1]
    ip = ip[ip.rentree_scolaire == last].copy()
    ip["ips"] = num(ip.ips)
    ip["code"] = ip.code_insee_de_la_commune.map(cur)
    C["ips_sum"] = ip.groupby("code").ips.sum(); C["ips_n"] = ip.groupby("code").ips.count()
    C["ips_priv"] = ip[ip.secteur.str.contains("priv", na=False)].groupby("code").ips.count()
    for dep, g_ in ip.groupby("code_du_departement"):
        D[dep.zfill(2) if dep.isdigit() else dep]["ips"] = round(float(g_.ips.mean()), 1)
        D[dep.zfill(2) if dep.isdigit() else dep]["ips_priv_share"] = round(100 * g_.secteur.str.contains("priv", na=False).mean(), 1)

    # ---------------------------------------------------------- élus
    print("élus")
    ma = pd.read_csv(os.path.join(X_, "maires.csv"), sep=";", dtype=str)
    ma["code"] = ma["Code de la commune"].map(cur)
    ma["age"] = (pd.Timestamp("2026-11-26") - pd.to_datetime(ma["Date de naissance"], errors="coerce")).dt.days / 365.25
    ma["F"] = (ma["Code sexe"] == "F").astype(int)
    ma = ma.drop_duplicates("code")
    C["maire_f"] = ma.set_index("code").F; C["maire_age"] = ma.set_index("code").age
    for _, row in ma[ma.code.isin(big)].iterrows():
        prenom, nom = row["Prénom de l'élu"], row["Nom de l'élu"]
        BIG[row.code]["maire"] = {"nom": f"{prenom} {nom.title()}", "sexe": row["Code sexe"],
                                  "age": int(row.age) if pd.notna(row.age) else None, "csp": row["Libellé de la catégorie socio-professionnelle"],
                                  "depuis": row["Date de début de la fonction"]}
    cm = pd.read_csv(os.path.join(X_, "conseillers.csv"), sep=";", dtype=str, usecols=["Code de la commune", "Code sexe", "Code du département"])
    cm["code"] = cm["Code de la commune"].map(cur)
    C["cm_n"] = cm.groupby("code").size(); C["cm_f"] = cm[cm["Code sexe"] == "F"].groupby("code").size()
    for dep, g_ in ma.groupby("Code du département"):
        D[dep]["maire_f"] = round(100 * g_.F.mean(), 1); D[dep]["maire_age"] = round(float(g_.age.mean()), 1)
    for dep, g_ in cm.groupby("Code du département"):
        D[dep]["cm_f"] = round(100 * (g_["Code sexe"] == "F").mean(), 1)

    # ---------------------------------------------------------- road accidents
    print("accidents")
    acc = []
    for y in (2023, 2024, 2025):
        ca = pd.read_csv(os.path.join(X_, f"caract-{y}.csv"), sep=";", dtype=str)
        us = pd.read_csv(os.path.join(X_, f"usagers-{y}.csv"), sep=";", dtype=str)
        us["grav"] = us.grav.str.strip()
        k = us[us.grav == "2"].groupby("Num_Acc").size().rename("tues")
        h = us[us.grav == "3"].groupby("Num_Acc").size().rename("hosp")
        ca = ca.set_index("Num_Acc").join(k).join(h).fillna({"tues": 0, "hosp": 0})
        acc.append(ca[["dep", "com", "tues", "hosp"]])
    acc = pd.concat(acc)
    acc["code"] = acc.com.map(cur)
    C["acc_n"] = acc.groupby("code").size() / 3; C["acc_tues"] = acc.groupby("code").tues.sum() / 3
    C["acc_hosp"] = acc.groupby("code").hosp.sum() / 3

    # ---------------------------------------------------------- fibre
    print("fibre")
    from dbfread import DBF
    fb = pd.DataFrame(iter(DBF(os.path.join(X_, "arcep", "communes_2026T2.dbf"), encoding="latin1")))
    fb["code"] = fb.INSEE_COM.map(cur)
    fb = fb.groupby("code")[["Locaux", "ftth"]].sum()
    C["fibre_loc"] = fb.Locaux; C["fibre_ok"] = fb.ftth

    # ---------------------------------------------------------- radon
    rd = pd.read_csv(os.path.join(X_, "radon.csv"), sep=";", dtype=str, encoding="latin1")
    rd["code"] = rd.insee_com.str.zfill(5).map(cur)
    C["radon"] = num(rd.set_index("code").classe_potentiel).groupby(level=0).max()

    # ---------------------------------------------------------- QPV
    qp = pd.read_csv(os.path.join(X_, "qpv.csv"), sep=";", dtype=str)
    qp["code"] = qp.insee_com.str.replace(r'[="]', "", regex=True).map(cur)
    C["qpv"] = qp.groupby("code").size()
    for _, row in qp[qp.code.isin(big)].iterrows():
        BIG[row.code].setdefault("qpv", []).append(row.lib_qp)

    # ---------------------------------------------------------- festivals
    fe = pd.read_csv(os.path.join(X_, "festivals.csv"), sep=";", dtype=str)
    fe.columns = [c.lstrip("﻿") for c in fe.columns]
    fe["code"] = fe["Code Insee commune"].dropna().map(lambda c: cur(str(c).split(".")[0]))
    C["fest"] = fe.groupby("code").size()
    for code, g_ in fe[fe.code.isin(big)].groupby("code"):
        BIG[code]["festivals"] = [[a, b] for a, b in zip(g_["Nom du festival"].fillna("?"), g_["Discipline dominante"].fillna(""))][:40]
    fe["dep"] = fe.code.str[:2]
    for dep, g_ in fe.groupby("dep"):
        D[dep]["fest"] = int(len(g_))

    # ---------------------------------------------------------- prénoms by département
    print("prénoms")
    pr = pd.read_csv(os.path.join(X_, "prenoms", "dpt2022.csv"), sep=";", dtype={"dpt": str, "annais": str})
    pr = pr[(pr.preusuel != "_PRENOMS_RARES") & (pr.annais != "XXXX") & (pr.dpt != "XX")]
    pr["annais"] = pr.annais.astype(int)
    pr["decade"] = pr.annais // 10 * 10
    pr = pr[pr.decade.isin([1920, 1950, 1970, 1990, 2010, 2020])]
    top = pr.groupby(["dpt", "decade", "sexe", "preusuel"]).nombre.sum().reset_index().sort_values("nombre", ascending=False)
    top = top.groupby(["dpt", "decade", "sexe"]).head(3)
    for (dep, dec, sx), g_ in top.groupby(["dpt", "decade", "sexe"]):
        D[dep].setdefault("prenoms", {}).setdefault(str(dec), {})["F" if sx == 2 else "M"] = [p.title() for p in g_.preusuel]
    natp = pr.groupby(["decade", "sexe", "preusuel"]).nombre.sum().reset_index().sort_values("nombre", ascending=False).groupby(["decade", "sexe"]).head(3)
    nat_prenoms = {}
    for (dec, sx), g_ in natp.groupby(["decade", "sexe"]):
        nat_prenoms.setdefault(str(dec), {})["F" if sx == 2 else "M"] = [p.title() for p in g_.preusuel]

    # ---------------------------------------------------------- aggregate to hexes
    print("hex")
    C["pop"] = geo["pop"]; C["hex"] = geo.hex
    C = C[C.hex.notna()]
    C["dvf_w"] = C.dvf_m2 * C.dvf_n
    C["dvf_nw"] = C.dvf_n.where(C.dvf_m2.notna())
    for k in ("loyer_app", "loyer_mai", "maire_age", "radon"):
        C[k + "_w"] = C[k] * C["pop"].where(C[k].notna())
        C[k + "_p"] = C["pop"].where(C[k].notna())
    C["has_maire"] = C.maire_f.notna().astype(int)
    C["crime_all"] = C[list(GROUPS)].sum(axis=1, min_count=1)
    C["ncom"] = 1
    H = C.groupby("hex").sum(min_count=1)
    def arr(series, nd=1):
        a = [None] * n
        for i, v in series.items():
            if v is not None and not (isinstance(v, float) and math.isnan(v)) and np.isfinite(v):
                a[int(i)] = round(float(v), nd) if nd else int(round(float(v)))
        return a
    L = {}
    L["dvf"] = arr(H.dvf_w / H.dvf_nw, 0)
    L["loyer"] = arr(H.loyer_app_w / H.loyer_app_p, 1)
    L["loyer_mai"] = arr(H.loyer_mai_w / H.loyer_mai_p, 1)
    for g in list(GROUPS) + ["crime_all"]:
        L[g] = arr(1000 * H[g] / H.crime_pop.where(H.crime_pop > 0), 1)
    L["ips"] = arr(H.ips_sum / H.ips_n, 1)
    L["maire_f"] = arr(100 * H.maire_f / H.has_maire, 0)
    L["maire_age"] = arr(H.maire_age_w / H.maire_age_p, 1)
    L["cm_f"] = arr(100 * H.cm_f / H.cm_n, 1)
    L["acc_tues"] = arr(1e5 * H.acc_tues / H["pop"].where(H["pop"] > 0), 1)
    L["acc_n"] = arr(H.acc_n, 1)
    L["fibre"] = arr(100 * H.fibre_ok / H.fibre_loc.where(H.fibre_loc > 0), 1)
    L["radon"] = arr(H.radon_w / H.radon_p, 2)
    L["qpv"] = arr(H.qpv.fillna(0), 0)
    L["fest"] = arr(H.fest.fillna(0), 0)
    with open(os.path.join(OUT, "extra_lenses.json"), "w") as f:
        json.dump(L, f, separators=(",", ":"))
    print("  extra_lenses.json", os.path.getsize(os.path.join(OUT, "extra_lenses.json")) / 1e6, "MB")

    # ---------------------------------------------------------- communes >= 30k and départements
    com_out = {}
    for code in big:
        if code not in C.index:
            continue
        c = C.loc[code]
        g = lambda k, nd=1: (None if pd.isna(c.get(k)) else round(float(c.get(k)), nd))
        d = {"dvf_m2": g("dvf_m2", 0), "dvf_app": g("dvf_app", 0), "dvf_mai": g("dvf_mai", 0), "dvf_n": g("dvf_n", 0),
             "loyer_app": g("loyer_app"), "loyer_mai": g("loyer_mai"),
             "ips": round(c.ips_sum / c.ips_n, 1) if c.ips_n and not pd.isna(c.ips_n) else None,
             "ips_n": g("ips_n", 0), "ips_priv": g("ips_priv", 0),
             "cm_f": round(100 * c.cm_f / c.cm_n, 1) if c.cm_n and not pd.isna(c.cm_n) else None,
             "acc_n": g("acc_n"), "acc_tues": g("acc_tues"), "acc_hosp": g("acc_hosp"),
             "fibre": round(100 * c.fibre_ok / c.fibre_loc, 1) if c.fibre_loc and not pd.isna(c.fibre_loc) else None,
             "radon": g("radon", 0), "qpv": g("qpv", 0) or 0, "fest": g("fest", 0) or 0}
        for gname in GROUPS:
            d[gname] = round(1000 * c[gname] / c.crime_pop, 2) if c.crime_pop and not pd.isna(c[gname]) else None
        d.update(BIG.get(code, {}))
        com_out[code] = d
    Dd = {k: {kk: (None if isinstance(vv, float) and math.isnan(vv) else vv) for kk, vv in v.items()} for k, v in D.items()}
    for dep in Dd:
        cc = C[C.index.str[:2] == dep]
        Dd[dep]["fibre"] = round(100 * cc.fibre_ok.sum() / cc.fibre_loc.sum(), 1) if cc.fibre_loc.sum() else None
        Dd[dep]["acc_tues"] = round(1e5 * cc.acc_tues.sum() / cc["pop"].sum(), 1) if cc["pop"].sum() else None
        Dd[dep]["qpv"] = int(cc.qpv.sum())
        Dd[dep]["radon3"] = round(100 * (cc.radon == 3).sum() / max(cc.radon.notna().sum(), 1), 1)
        Dd[dep]["loyer_app"] = round(float((cc.loyer_app * cc["pop"]).sum() / cc["pop"].where(cc.loyer_app.notna()).sum()), 1) if cc.loyer_app.notna().any() else None
    nat = {"prenoms": nat_prenoms, "crime_year": crime_year, "ips_year": last,
           "dvf_m2": float(C.dvf_w.sum() / C.dvf_nw.sum()), "fibre": round(100 * C.fibre_ok.sum() / C.fibre_loc.sum(), 1),
           "acc_tues": round(1e5 * C.acc_tues.sum() / C["pop"].sum(), 1), "maire_f": round(100 * C.maire_f.sum() / C.has_maire.sum(), 1),
           "cm_f": round(100 * C.cm_f.sum() / C.cm_n.sum(), 1), "loyer_app": round(float(C.loyer_app_w.sum() / C.loyer_app_p.sum()), 1),
           "ips": round(float(C.ips_sum.sum() / C.ips_n.sum()), 1)}
    for g in GROUPS:
        nat[g] = round(1000 * dd[dd.indicateur.isin(GROUPS[g])].nombre.sum() / dd.groupby("Code_departement").insee_pop.first().sum(), 2)
    with open(os.path.join(OUT, "extra.json"), "w") as f:
        json.dump({"communes": com_out, "depts": Dd, "nat": nat}, f, ensure_ascii=False, separators=(",", ":"), default=lambda o: None)
    print("  extra.json", os.path.getsize(os.path.join(OUT, "extra.json")) / 1e6, "MB")
    print(json.dumps(nat)[:900])


if __name__ == "__main__":
    main()
