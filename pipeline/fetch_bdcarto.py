"""IGN BD CARTO V5 via the Géoplateforme WFS: rivers 15 m wide or more, motorways and national roads.
Pages of 5 000 features, cached in raw/bdcarto/. Run: .venv/bin/python pipeline/fetch_bdcarto.py"""
import json, os, sys, time, urllib.parse
import requests

RAW = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "raw", "bdcarto")
os.makedirs(RAW, exist_ok=True)
B = "https://data.geopf.fr/wfs/ows"
LAYERS = {
    "rivers": ("BDCARTO_V5:troncon_hydrographique", "classe_de_largeur IN ('Entre 15 et 50 m','Plus de 50 m') AND fictif=false",
               "classe_de_largeur,cpx_toponyme_de_cours_d_eau,geometrie"),
    "roads": ("BDCARTO_V5:route_numerotee_ou_nommee", "type_de_route IN ('Autoroute','Route nationale')", "type_de_route,numero,geometrie"),
}
for name, (layer, cql, props) in LAYERS.items():
    start, page = 0, 5000
    while True:
        f = os.path.join(RAW, f"{name}_{start:06d}.json")
        if not os.path.exists(f):
            params = {"SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature", "TYPENAMES": layer, "OUTPUTFORMAT": "application/json",
                      "SRSNAME": "EPSG:4326", "COUNT": page, "STARTINDEX": start, "CQL_FILTER": cql, "PROPERTYNAME": props, "SORTBY": "cleabs"}
            for attempt in range(4):
                try:
                    r = requests.get(B, params=params, timeout=300); r.raise_for_status(); break
                except Exception as e:  # noqa
                    print("retry", name, start, e); time.sleep(5)
            open(f, "w").write(r.text)
        n = len(json.load(open(f))["features"])
        print(name, start, n, flush=True)
        if n < page:
            break
        start += page
