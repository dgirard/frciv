"""Download every raw public dataset used by frciv into raw/ (idempotent, cached).

Run:  .venv/bin/python pipeline/fetch.py
"""
import json, os, sys, time, urllib.parse, zipfile, io
import requests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "raw")
UA = {"User-Agent": "frciv-data-pipeline/0.1 (open-data hobby project)"}
os.makedirs(RAW, exist_ok=True)


def get(name, url, params=None, binary=True, timeout=600, headers=None):
    path = os.path.join(RAW, name)
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return path
    print("GET", name, "<-", url[:110], flush=True)
    for attempt in range(4):
        try:
            r = requests.get(url, params=params, headers={**UA, **(headers or {})}, timeout=timeout)
            r.raise_for_status()
            with open(path, "wb") as f:
                f.write(r.content)
            return path
        except Exception as e:  # noqa
            print("  retry", attempt, e, flush=True)
            time.sleep(3 * (attempt + 1))
    print("  FAILED", name, file=sys.stderr)
    return None


ODS = "https://{host}/api/explore/v2.1/catalog/datasets/{ds}/exports/csv"


def ods(name, host, ds, **params):
    params.setdefault("delimiter", ";")
    return get(name, ODS.format(host=host, ds=ds), params=params)


def sparql(name, query):
    return get(name, "https://query.wikidata.org/sparql", params={"query": query, "format": "json"},
               headers={"Accept": "application/sparql-results+json"})


def main():
    B = "Mozilla/5.0"
    # --- INSEE ---------------------------------------------------------------
    get("comparateur_csv.zip", "https://www.insee.fr/fr/statistiques/fichier/2521169/comparateur_csv.zip", headers={"User-Agent": B})
    get("dossier_complet.parquet", "https://www.insee.fr/fr/statistiques/fichier/5359146/dossier_complet.parquet", headers={"User-Agent": B})
    get("tour.zip", "https://www.insee.fr/fr/statistiques/fichier/2021703/DS_TOUR_CAP_CSV_2025_geo25.zip", headers={"User-Agent": B})
    get("v_mvt_commune.csv", "https://www.insee.fr/fr/statistiques/fichier/8377162/v_mvt_commune_2025.csv", headers={"User-Agent": B})
    get("communes_deleguees.json", "https://geo.api.gouv.fr/communes_associees_deleguees", params={"fields": "nom,code,type,chefLieu"})
    get("aav.zip", "https://www.insee.fr/fr/statistiques/fichier/4803954/AAV2020_au_01-01-2026.zip", headers={"User-Agent": B})
    # --- Geography -------------------------------------------------------------
    get("communes.json", "https://geo.api.gouv.fr/communes",
        params={"fields": "nom,code,population,centre,surface,codeDepartement,codeRegion", "format": "json"})
    gh = "https://raw.githubusercontent.com/gregoiredavid/france-geojson/master/"
    get("depts.geojson", gh + "departements-version-simplifiee.geojson")
    get("regions.geojson", gh + "regions-version-simplifiee.geojson")
    get("metropole.geojson", gh + "metropole-version-simplifiee.geojson")
    # --- Economy ------------------------------------------------------------
    ods("urssaf_na38.csv", "open.urssaf.fr", "etablissements-et-effectifs-salaries-au-niveau-commune-x-ape-last",
        select="code_commune,secteur_na38,sum(effectifs_salaries_2024) as eff", group_by="code_commune,secteur_na38")
    ods("urssaf_ape_big.csv", "open.urssaf.fr", "etablissements-et-effectifs-salaries-au-niveau-commune-x-ape-last",
        select="code_commune,ape,sum(effectifs_salaries_2024) as eff", group_by="code_commune,ape",
        where="effectifs_salaries_2024 >= 200")
    get("eurostat_gdp_nuts3.json", "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/nama_10r_3gdp",
        params={"unit": "MIO_EUR", "lastTimePeriod": "1", "geoLevel": "nuts3"})
    get("eurostat_gdp_pps_nuts3.json", "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/nama_10r_3gdp",
        params={"unit": "EUR_HAB", "lastTimePeriod": "1", "geoLevel": "nuts3"})
    # --- Energy -------------------------------------------------------------
    reg = "registre-national-installation-production-stockage-electricite-agrege-311224"
    ods("energy_by_commune.csv", "odre.opendatasoft.com", reg,
        select="codeinseecommune,filiere,sum(puismaxinstallee) as kw,sum(energieannuelleglissanteinjectee) as kwh,count(*) as n",
        group_by="codeinseecommune,filiere")
    ods("energy_big.csv", "odre.opendatasoft.com", reg,
        select="nominstallation,codeinseecommune,commune,filiere,technologie,puismaxinstallee,energieannuelleglissanteinjectee",
        where="puismaxinstallee >= 50000")
    # --- Transport ----------------------------------------------------------
    get("airports.csv", "https://davidmegginson.github.io/ourairports-data/airports.csv")
    ods("gares_freq.csv", "ressources.data.sncf.com", "frequentation-gares")
    ods("gares.csv", "ressources.data.sncf.com", "gares-de-voyageurs")
    # --- Education ----------------------------------------------------------
    ods("etudiants.csv", "data.enseignementsup-recherche.gouv.fr", "fr-esr-sise-effectifs-d-etudiants-inscrits-esr-public",
        select="etablissement_lib,etablissement_id_wikidata,etablissement_type,etablissement_code_commune,sum(effectif) as n",
        group_by="etablissement_lib,etablissement_id_wikidata,etablissement_type,etablissement_code_commune",
        where="annee_universitaire='2024-25'")
    # --- Culture ------------------------------------------------------------
    get("musees_freq.csv", "https://ministere-culture.s3.sbg.io.cloud.ovh.net/FREQ_MUSEES/ENTREES_ET_CATEGORIES_DE_PUBLIC.csv")
    get("merimee.csv", "https://static.data.gouv.fr/resources/immeubles-proteges-au-titre-des-monuments-historiques-3/20240213-133323/liste-des-immeubles-proteges-au-titre-des-monuments-historiques.csv")
    # --- Risks --------------------------------------------------------------
    get("gaspar.zip", "https://files.georisques.fr/GASPAR/gaspar.zip")
    # --- Wikidata (wonders, parks, ports, bases) ----------------------------
    WD = {
        "wd_unesco.json": """SELECT ?item ?itemLabel ?coord ?inscr WHERE { ?item wdt:P1435 wd:Q9259; wdt:P17 wd:Q142; wdt:P625 ?coord.
            OPTIONAL { ?item p:P1435 ?st. ?st ps:P1435 wd:Q9259; pq:P580 ?inscr. }
            SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en". } }""",
        "wd_parks.json": """SELECT ?item ?itemLabel ?coord ?kind ?area WHERE { VALUES ?kind { wd:Q46169 wd:Q1818761 }
            ?item wdt:P31 ?kind; wdt:P17 wd:Q142; wdt:P625 ?coord. OPTIONAL { ?item wdt:P2046 ?area }
            SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en". } }""",
        "wd_cathedrals.json": """SELECT ?item ?itemLabel ?coord WHERE { ?item wdt:P31 wd:Q2977; wdt:P17 wd:Q142; wdt:P625 ?coord.
            SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en". } }""",
        "wd_ports.json": """SELECT ?item ?itemLabel ?coord ?cargo WHERE { ?item wdt:P31/wdt:P279* wd:Q44782; wdt:P17 wd:Q142; wdt:P625 ?coord.
            OPTIONAL { ?item wdt:P1440 ?cargo }
            SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en". } }""",
        "wd_bases.json": """SELECT DISTINCT ?item ?itemLabel ?coord WHERE { VALUES ?k { wd:Q18691599 wd:Q695850 wd:Q245016 wd:Q2001305 }
            ?item wdt:P31 ?k; wdt:P17 wd:Q142; wdt:P625 ?coord.
            SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en". } }""",
        "wd_ski.json": """SELECT ?item ?itemLabel ?coord ?elev WHERE { ?item wdt:P31 wd:Q130003; wdt:P17 wd:Q142; wdt:P625 ?coord.
            OPTIONAL { ?item wdt:P2044 ?elev }
            SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en". } }""",
        "wd_wine.json": """SELECT ?item ?itemLabel ?coord WHERE { ?item wdt:P31 wd:Q10864048 ; wdt:P17 wd:Q142 . OPTIONAL { ?item wdt:P625 ?coord }
            SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en". } } LIMIT 10""",
    }
    for name, q in WD.items():
        sparql(name, q)
        time.sleep(1)
    # --- Elevation tiles (AWS Terrain Tiles, terrarium encoding, zoom 7) ----
    os.makedirs(os.path.join(RAW, "terrarium"), exist_ok=True)
    for x in range(60, 69):
        for y in range(40, 49):
            get(f"terrarium/7_{x}_{y}.png", f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/7/{x}/{y}.png")
    # --- More data.gouv.fr datasets (pipeline/extra.py) -----------------------
    R = "https://static.data.gouv.fr/resources/"
    acc = R + "bases-de-donnees-annuelles-des-accidents-corporels-de-la-circulation-routiere-annees-de-2005-a-20"
    EXTRA = {
        "dvf_stats.csv": "https://data-pipeline-open.s3.sbg.io.cloud.ovh.net/dvf/stats_whole_period.csv",
        "delinquance.parquet": R + "bases-statistiques-communale-departementale-et-regionale-de-la-delinquance-enregistree-par-la-police-et-la-gendarmerie-nationales/20260709-120017/donnee-comm-data.gouv-parquet-2025-geographie2026-produit-le2026-06-25.parquet",
        "loyer_app.csv": R + "carte-des-loyers-indicateurs-de-loyers-dannonce-par-commune-en-2025/20251211-145010/pred-app-mef-dhup.csv",
        "loyer_mai.csv": R + "carte-des-loyers-indicateurs-de-loyers-dannonce-par-commune-en-2025/20251211-145039/pred-mai-mef-dhup.csv",
        "ips_ecoles.csv": "https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-ips-ecoles-ap2022/exports/csv?delimiter=%3B",
        "maires.csv": R + "repertoire-national-des-elus-1/20261120-104746/elus-maire-mai.csv",
        "conseillers.csv": R + "repertoire-national-des-elus-1/20261120-105204/elus-conseiller-municipal-cm.csv",
        "caract-2025.csv": acc + "25/20261030-141517/caract-2025.csv", "usagers-2025.csv": acc + "25/20261030-141441/usagers-2025.csv",
        "caract-2024.csv": acc + "24/20251021-115900/caract-2024.csv", "usagers-2024.csv": acc + "24/20251021-115506/usagers-2024.csv",
        "caract-2023.csv": acc + "23/20241028-103125/caract-2023.csv", "usagers-2023.csv": acc + "23/20241023-153328/usagers-2023.csv",
        "arcep_commune.zip": R + "le-marche-du-haut-et-tres-haut-debit-fixe-deploiements/20260910-162103/2026t2-commune.zip",
        "radon.csv": R + "connaitre-le-potentiel-radon-de-ma-commune/20190506-174309/radon.csv",
        "qpv.csv": R + "quartiers-prioritaires-de-la-politique-de-la-ville-qpv/20260721-095036/listeqp2024-cog2025.csv",
        "festivals.csv": R + "liste-des-festivals-en-france/20250827-132958/festivals-global-festivals-pl.csv",
        "prenoms_dpt.zip": "https://www.insee.fr/fr/statistiques/fichier/7633685/dpt2022_csv.zip",
    }
    os.makedirs(os.path.join(RAW, "extra"), exist_ok=True)
    for name, url in EXTRA.items():
        get("extra/" + name, url, headers={"User-Agent": B})
    for z, d in (("arcep_commune.zip", "arcep"), ("prenoms_dpt.zip", "prenoms")):
        if not os.path.isdir(os.path.join(RAW, "extra", d)):
            zipfile.ZipFile(os.path.join(RAW, "extra", z)).extractall(os.path.join(RAW, "extra", d))
    # --- Generic catalogue (pipeline/extra2.py) -------------------------------
    os.makedirs(os.path.join(RAW, "extra2", "meteo"), exist_ok=True)
    for d in [f"{i:02d}" for i in range(1, 96) if i != 20] + ["2A", "2B"]:
        get(f"extra2/meteo/MENSQ_{d}_previous-1950-2024.csv.gz",
            f"https://meteofrance.s3.sbg.io.cloud.ovh.net/data/synchro_ftp/BASE/MENS/MENSQ_{d}_previous-1950-2024.csv.gz")
        get(f"extra2/meteo/MENSQ_{d}_latest-2025-2026.csv.gz",
            f"https://meteofrance.s3.sbg.io.cloud.ovh.net/data/synchro_ftp/BASE/MENS/MENSQ_{d}_latest-2025-2026.csv.gz")
    EXTRA2 = {
        "comptes_communes.csv": "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/comptes-individuels-des-communes-fichier-global-2025/exports/csv?delimiter=%3B",
        "apl_mg.xlsx": "https://data.drees.solidarites-sante.gouv.fr/api/v2/catalog/datasets/530_l-accessibilite-potentielle-localisee-apl/attachments/indicateur_d_apl_aux_medecins_generalistes_xlsx",
        "finess.csv": R + "finess-extraction-du-fichier-des-etablissements/20260512-091152/etalab-cs1100507-stock-20260512-0339.csv",
        "ore.zip": "https://opendata.agenceore.fr/data-fair/api/v1/datasets/consommation-annuelle-d-electricite-et-gaz-par-commune/raw",
        "piscines.csv": "https://gist.github.com/cquest/c1403c50bcc5869cd17c14751cbc1974/raw/1bed34b0e02d6d7a049cc112ecf870df52150b63/commune2021-piscines.csv",
        "sport.csv": "https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/data-es-recensement-des-equipements-sportifs-et-lieux-de-pratique-complet/exports/csv?delimiter=%3B&select=new_code,equip_type_famille,equip_type_name",
        "bio.csv": R + "part-de-la-surface-agricole-en-agriculture-biologique-dans-la-surface-agricole-utile/20260908-114852/part-de-la-surface-agricole-en-agriculture-biologique-dans-la-surface-agricole-utile-commune.csv",
        "velo.csv": R + "kilometrage-damenagements-cyclables-securises-pistes-cyclables-et-voies-vertes/20260203-170831/kilometrage-damenagements-cyclables-securises-pistes-cyclables-et-voies-vertes-commune.csv",
        "pvd.csv": R + "programme-petites-villes-de-demain/20260819-140115/liste-pvd-com2026-20260819.csv",
        "acv.csv": "https://opendata.caissedesdepots.fr/api/explore/v2.1/catalog/datasets/villes_action_coeurdeville/exports/csv?delimiter=%3B",
        "france_services.csv": R + "liste-des-structures-labellisees-france-services/20261125-190002/liste-fs-20261125.csv",
    }
    for name, url in EXTRA2.items():
        get("extra2/" + name, url, headers={"User-Agent": B})
    # dataset ids whose resource URLs change with each release: resolve via the data.gouv API
    for name, ds, pick in [("irve.csv", "5448d3e0c751df01f85d0572", "Consolidation de la derni"),
                           ("dpe_communes.csv", "6a2a6c2bf8084f775500cae6", "communes")]:
        if not os.path.exists(os.path.join(RAW, "extra2", name)):
            res = requests.get(f"https://www.data.gouv.fr/api/1/datasets/{ds}/", timeout=60).json()["resources"]
            url = next(r["url"] for r in res if pick in r["title"] or pick in r["url"])
            get("extra2/" + name, url)
    # --- Natural Earth (railways), EPCI, airport traffic ------------------------
    os.makedirs(os.path.join(RAW, "ne"), exist_ok=True)
    for f in ("physical/ne_10m_rivers_lake_centerlines", "physical/ne_10m_rivers_europe", "cultural/ne_10m_roads", "cultural/ne_10m_railroads"):
        b_ = f.split("/")[1]
        z = get(f"ne/{b_}.zip", f"https://naciscdn.org/naturalearth/10m/{f}.zip", headers={"User-Agent": B})
        if z and not os.path.isdir(os.path.join(RAW, "ne", b_)):
            zipfile.ZipFile(z).extractall(os.path.join(RAW, "ne", b_))
    get("epcis.json", "https://geo.api.gouv.fr/epcis", params={"fields": "nom,code"})
    get("communes_epci.json", "https://geo.api.gouv.fr/communes", params={"fields": "code,codeEpci", "format": "json"})
    import pandas as _pd
    _ap = _pd.read_csv(os.path.join(RAW, "airports.csv"), dtype=str)
    _ap = _ap[_ap.iso_country.isin(["FR", "GP", "MQ", "GF", "RE", "YT"]) & _ap.type.isin(["large_airport", "medium_airport"]) & (_ap.scheduled_service == "yes")]
    get("eurostat_avia_paoa.json", "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/avia_paoa",
        params=[("format", "JSON"), ("lang", "fr"), ("tra_meas", "PAS_CRD"), ("schedule", "TOTAL"), ("tra_cov", "TOTAL"), ("unit", "PAS"),
                ("freq", "A"), ("sinceTimePeriod", "2022")] + [("rep_airp", f"FR_{i}") for i in _ap.ident if isinstance(i, str) and len(i) == 4])
    print("done")


if __name__ == "__main__":
    main()
