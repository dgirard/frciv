"""Reconcile every raw dataset onto one hex grid over metropolitan France and
write the compact JSON files the web client reads (web/data/*.json).

Run after fetch.py and extract_insee.py:
    .venv/bin/python pipeline/build.py
"""
import glob, json, math, os, re, unicodedata
from collections import defaultdict, Counter

import numpy as np
import pandas as pd
from PIL import Image
from pyproj import Transformer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW, BUILD, OUT = (os.path.join(ROOT, d) for d in ("raw", "build", "web/data"))
os.makedirs(OUT, exist_ok=True)
Image.MAX_IMAGE_PIXELS = None

import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import TO_L93, TERR, frame, mag_of_world, keep_dept, meta as geo_meta  # noqa: E402  (pseudo Lambert-93 with DROM insets)

# ---------------------------------------------------------------- hex grid --
HEX_W = 10_000.0                 # flat-to-flat width in metres (pointy-top hexes)
S = HEX_W / math.sqrt(3)         # circumradius
X0, Y1 = 90_000.0, 7_140_000.0   # grid origin (top-left) in Lambert-93
SQ3 = math.sqrt(3)


def to_hex(x, y):
    """Vectorised Lambert-93 -> axial (q, r) with cube rounding."""
    x = np.asarray(x, float); y = np.asarray(y, float)
    px, py = x - X0, Y1 - y
    qf = (SQ3 / 3 * px - py / 3) / S
    rf = (2 / 3 * py) / S
    sf = -qf - rf
    q, r, s = np.round(qf), np.round(rf), np.round(sf)
    dq, dr, ds = abs(q - qf), abs(r - rf), abs(s - sf)
    m1 = (dq > dr) & (dq > ds)
    m2 = ~m1 & (dr > ds)
    q = np.where(m1, -r - s, q)
    r = np.where(m2, -q - s, r)
    return q.astype(int), r.astype(int)


def hex_center(q, r):
    px = S * SQ3 * (q + r / 2)
    py = S * 1.5 * r
    return X0 + px, Y1 - py


def key(q, r):
    return int(q) * 10000 + int(r) + 5000  # packed int key (q,r small)


NEIGH = [(1, 0), (1, -1), (0, -1), (-1, 0), (-1, 1), (0, 1)]


def norm(s):
    s = unicodedata.normalize("NFKD", str(s).replace("\u2019", "'")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def jdump(name, obj):
    p = os.path.join(OUT, name)
    with open(p, "w") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    print(f"  wrote {name}: {os.path.getsize(p)/1e6:.2f} MB")


def clean(v, nd=1):
    if v is None:
        return None
    try:
        if isinstance(v, (float, np.floating)) and (math.isnan(v) or math.isinf(v)):
            return None
    except TypeError:
        return v
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (float, np.floating)):
        return round(float(v), nd) if nd else int(round(float(v)))
    return v


# ----------------------------------------------------- Corine land cover --
CLC = {
    111: (230, 0, 77), 112: (255, 0, 0), 121: (204, 77, 242), 122: (204, 0, 0), 123: (230, 204, 204),
    124: (230, 204, 230), 131: (166, 0, 204), 132: (166, 77, 0), 133: (255, 77, 255), 141: (255, 166, 255),
    142: (255, 230, 255), 211: (255, 255, 168), 212: (255, 255, 0), 213: (230, 230, 0), 221: (230, 128, 0),
    222: (242, 166, 77), 223: (230, 166, 0), 231: (230, 230, 77), 241: (255, 230, 166), 242: (255, 230, 77),
    243: (230, 204, 77), 244: (242, 204, 166), 311: (128, 255, 0), 312: (0, 166, 0), 313: (77, 255, 0),
    321: (204, 242, 77), 322: (166, 255, 128), 323: (166, 230, 77), 324: (166, 242, 0), 331: (230, 230, 230),
    332: (204, 204, 204), 333: (204, 255, 204), 334: (0, 0, 0), 335: (166, 230, 204), 411: (166, 166, 255),
    412: (77, 77, 255), 421: (204, 204, 255), 422: (230, 230, 255), 423: (166, 166, 230), 511: (0, 204, 242),
    512: (128, 242, 230), 521: (0, 255, 166), 522: (166, 255, 230), 523: (230, 242, 255), 0: (255, 255, 255),
}
# Land-cover groups used by the game layer
GROUPS = {
    "urban": [111, 112, 121, 122, 123, 124, 141, 142], "quarry": [131, 132, 133],
    "arable": [211, 212, 213], "vine": [221], "orchard": [222], "olive": [223],
    "pasture": [231], "mixedag": [241, 242, 243, 244],
    "forest_b": [311], "forest_c": [312], "forest_m": [313],
    "scrub": [321, 322, 323, 324], "rock": [331, 332, 333, 334], "glacier": [335],
    "wetland": [411, 412], "saltmarsh": [421, 422, 423], "water": [511, 512], "sea": [521, 522, 523], "none": [0],
}
GROUP_OF = {c: g for g, cs in GROUPS.items() for c in cs}
GNAMES = list(GROUPS)


def landcover():
    cache = os.path.join(BUILD, "landcover2.npz")
    codes = np.array(list(CLC.keys()))
    M = np.zeros((len(codes), len(GNAMES)), np.int32)
    for ci, c in enumerate(codes):
        M[ci, GNAMES.index(GROUP_OF[c])] = 1
    if os.path.exists(cache):
        z = np.load(cache)
        return z["keys"], z["codecounts"] @ M, z["codecounts"]
    pal = np.array(list(CLC.values()), float)
    gidx = np.arange(len(codes))          # accumulate per CLC code; groups are derived at the end
    CI = {c: i for i, c in enumerate(codes)}
    acc = defaultdict(lambda: np.zeros(len(codes), np.int32))
    TX0, TY0, TS, PX = 90000, 6030000, 600000, 2400
    for f in sorted(glob.glob(os.path.join(RAW, "clc", "clc_*.png"))):
        i, j = map(int, re.findall(r"clc_(\d)_(\d)", f)[0])
        im = np.asarray(Image.open(f).convert("RGBA"))
        step = 2
        im = im[::step, ::step]
        h, w = im.shape[:2]
        rgb = im[..., :3].reshape(-1, 3).astype(np.int32)
        alpha = im[..., 3].reshape(-1)
        packed = (rgb[:, 0] << 16) | (rgb[:, 1] << 8) | rgb[:, 2]
        uniq, inv = np.unique(packed, return_inverse=True)
        ur = np.stack([(uniq >> 16) & 255, (uniq >> 8) & 255, uniq & 255], 1).astype(float)
        best = np.empty(len(uniq), int)
        for a in range(0, len(uniq), 20000):
            d = ((ur[a:a + 20000, None, :] - pal[None]) ** 2).sum(-1)
            best[a:a + 20000] = d.argmin(1)
        g = gidx[best][inv]
        g[alpha < 128] = CI[0]
        res = TS / PX * step
        cols = np.tile(np.arange(w), h); rows = np.repeat(np.arange(h), w)
        x = TX0 + i * TS + (cols + 0.5) * res
        y = TY0 + (j + 1) * TS - (rows + 0.5) * res
        q, r = to_hex(x, y)
        k = q * 10000 + r + 5000
        df = pd.DataFrame({"k": k, "g": g}).value_counts().reset_index(name="n")
        for kk, gg, n in df.itertuples(index=False):
            acc[kk][gg] += n
        print("  clc tile", f, len(uniq), "colours")
    domkeys = set()
    for t in TERR:
        f = os.path.join(RAW, "clc_dom", f"{t.code}.png")
        if not os.path.exists(f):
            continue
        im = np.asarray(Image.open(f).convert("RGBA"))
        h, w = im.shape[:2]
        rgb = im[..., :3].reshape(-1, 3).astype(np.int32); alpha = im[..., 3].reshape(-1)
        packed = (rgb[:, 0] << 16) | (rgb[:, 1] << 8) | rgb[:, 2]
        uniq, inv = np.unique(packed, return_inverse=True)
        ur = np.stack([(uniq >> 16) & 255, (uniq >> 8) & 255, uniq & 255], 1).astype(float)
        best = ((ur[:, None, :] - pal[None]) ** 2).sum(-1).argmin(1)
        g = gidx[best][inv]
        g[alpha < 128] = CI[0]
        g[g == CI[335]] = CI[411]  # no glaciers in the tropics: CLC DOM mangroves share the colour
        lon0, lat0, lon1, lat1 = t.bbox
        cols = np.tile(np.arange(w), h); rows = np.repeat(np.arange(h), w)
        lon = lon0 + (cols + 0.5) / w * (lon1 - lon0); lat = lat1 - (rows + 0.5) / h * (lat1 - lat0)
        X, Y = TO_L93.transform(lon, lat)
        q, r = to_hex(X, Y)
        k = q * 10000 + r + 5000
        df = pd.DataFrame({"k": k, "g": g}).value_counts().reset_index(name="n")
        for kk, gg, n in df.itertuples(index=False):
            acc[kk][gg] += n; domkeys.add(int(kk))
        print("  clc DROM", t.code, w, "x", h)
    keys = np.array(list(acc.keys()))
    cc = np.stack([acc[k] for k in keys])
    dom = np.array([int(k) in domkeys for k in keys])
    np.savez(cache, keys=keys, codecounts=cc, dom=dom)
    return keys, cc @ M, cc


def elevation():
    cache = os.path.join(BUILD, "elev.parquet")
    if os.path.exists(cache):
        return pd.read_parquet(cache)
    frames = []
    for f in sorted(glob.glob(os.path.join(RAW, "terrarium", "*_*_*.png"))):
        zz, x, y = map(int, re.findall(r"(\d+)_(\d+)_(\d+)", os.path.basename(f))[0])
        a = np.asarray(Image.open(f).convert("RGB")).astype(float)
        e = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        n = 2 ** zz
        cols, rows = np.meshgrid(np.arange(256), np.arange(256))
        lon = (x + (cols + 0.5) / 256) / n * 360 - 180
        lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (y + (rows + 0.5) / 256) / n))))
        X, Y = TO_L93.transform(lon.ravel(), lat.ravel())
        q, r = to_hex(X, Y)
        lonc = (x + 0.5) / n * 360 - 180
        latc = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + 0.5) / n))))
        tcode = next((t.code for t in TERR if t.bbox[0] - 1 <= lonc <= t.bbox[2] + 1 and t.bbox[1] - 1 <= latc <= t.bbox[3] + 1), "") if zz != 7 else ""
        frames.append(pd.DataFrame({"k": q * 10000 + r + 5000, "e": e.ravel(), "dom": int(zz != 7), "terr": tcode}))
    df = pd.concat(frames)
    # a DROM tile wins over the coarse metropolitan tiles on keys they share (insets drawn over the ocean)
    domk = set(df.k[df.dom == 1])
    df = df[(df.dom == 1) | ~df.k.isin(domk)]
    g = df.groupby("k")["e"].agg(["mean", "max", "min", "std"])
    g.columns = ["elev", "elev_max", "elev_min", "elev_std"]
    g["dom"] = g.index.isin(domk)
    g["terr"] = df[df.dom == 1].groupby("k").terr.agg(lambda v: v.value_counts().index[0]).reindex(g.index).fillna("")
    g.to_parquet(cache)
    return g


# --------------------------------------------------------------- helpers --
def in_scope(lon, lat):
    if -5.5 < lon < 10 and 41.2 < lat < 51.3:
        return True
    return any(t.bbox[0] <= lon <= t.bbox[2] and t.bbox[1] <= lat <= t.bbox[3] for t in TERR)


def wd_points(name):
    out = []
    for b in json.load(open(os.path.join(RAW, name)))["results"]["bindings"]:
        m = re.match(r"Point\(([-\d.eE]+) ([-\d.eE]+)\)", b["coord"]["value"])
        if not m:
            continue
        lon, lat = float(m.group(1)), float(m.group(2))
        if not in_scope(lon, lat):
            continue
        d = {k: v["value"] for k, v in b.items()}
        d["lon"], d["lat"] = lon, lat
        d["qid"] = d["item"].rsplit("/", 1)[-1]
        out.append(d)
    return out


def network_lines():
    """Rivers, motorways/main roads and railways from Natural Earth 1:10m, in world km, simplified."""
    import shapefile
    boxes = [(-6.0, 41.2, 10.5, 51.4)] + [(t.bbox[0] - 0.2, t.bbox[1] - 0.2, t.bbox[2] + 0.2, t.bbox[3] + 0.2) for t in TERR]
    def inbox(lon, lat):
        return any(b[0] <= lon <= b[2] and b[1] <= lat <= b[3] for b in boxes)
    def proj(pts, tol=1.2):
        out = []
        cur = []
        for lon, lat in pts:
            if not inbox(lon, lat):
                if len(cur) > 1: out.append(cur)
                cur = []; continue
            X, Y = TO_L93.transform(lon, lat)
            wx, wy = round((X - X0) / 1000, 1), round((Y1 - Y) / 1000, 1)
            if cur and abs(wx - cur[-1][0]) + abs(wy - cur[-1][1]) < tol:
                continue
            if cur and abs(wx - cur[-1][0]) + abs(wy - cur[-1][1]) > 80:  # jump between territories
                if len(cur) > 1: out.append(cur)
                cur = []
            cur.append((wx, wy))
        if len(cur) > 1: out.append(cur)
        return out
    def read(name):
        r = shapefile.Reader(os.path.join(RAW, "ne", name, name))
        fields = [f[0] for f in r.fields[1:]]
        for sr in r.iterShapeRecords():
            rec = dict(zip(fields, sr.record))
            pts = sr.shape.points; parts = list(sr.shape.parts) + [len(pts)]
            for a, b in zip(parts[:-1], parts[1:]):
                yield rec, pts[a:b]
    rivers, roads, rail = [], [], []
    seen = set()
    bd = sorted(glob.glob(os.path.join(RAW, "bdcarto", "rivers_*.json")))
    if bd:  # IGN BD CARTO: every river 15 m wide or more, merged per river and simplified
        from shapely.geometry import LineString, MultiLineString
        from shapely.ops import linemerge
        groups = defaultdict(list)
        for f in bd:
            for ft in json.load(open(f))["features"]:
                g = ft["geometry"]; pr = ft["properties"]
                if not g: continue
                parts = g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]
                big = pr.get("classe_de_largeur") == "Plus de 50 m"
                nm = (pr.get("cpx_toponyme_de_cours_d_eau") or "").split("/")[0]
                for part in parts:
                    a_ = np.array(part)[:, :2]
                    X, Y = TO_L93.transform(a_[:, 0], a_[:, 1])
                    groups[(nm, big)].append(list(zip((np.asarray(X) - X0) / 1000, (Y1 - np.asarray(Y)) / 1000)))
        for (nm, big), segs in groups.items():
            merged = linemerge(MultiLineString(segs))
            lines_ = list(merged.geoms) if merged.geom_type == "MultiLineString" else [merged]
            for ln in lines_:
                ln = ln.simplify(0.9)
                if ln.length < 3: continue
                rivers.append({"n": nm, "r": 2 if big else 6, "p": [round(v, 1) for xy in ln.coords for v in xy]})
        print(f"  BD CARTO rivers: {len(rivers)} polylines from {sum(len(v) for v in groups.values())} segments")
    for name in ([] if bd else ("ne_10m_rivers_europe", "ne_10m_rivers_lake_centerlines")):
        for rec, pts in read(name):
            if rec.get("featurecla") not in ("River", "Lake Centerline", "Lake Centerline (Intermittent)", "River (Intermittent)"):
                continue
            key = (round(pts[0][0], 3), round(pts[0][1], 3), round(pts[-1][0], 3))
            if key in seen: continue
            seen.add(key)
            for seg in proj(pts):
                rivers.append({"n": rec.get("name_fr") or rec.get("name") or "", "r": int(rec.get("scalerank") or 10),
                               "p": [v for xy in seg for v in xy]})
    bdr = sorted(glob.glob(os.path.join(RAW, "bdcarto", "roads_*.json")))
    if bdr:  # IGN BD CARTO: motorways (class 0) and national roads (class 1)
        from shapely.geometry import MultiLineString
        from shapely.ops import linemerge
        for f in bdr:
            for ft in json.load(open(f))["features"]:
                g = ft["geometry"]; pr = ft["properties"]
                if not g: continue
                parts = g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]
                segs = []
                for part in parts:
                    a_ = np.array(part)[:, :2]
                    X, Y = TO_L93.transform(a_[:, 0], a_[:, 1])
                    segs.append(list(zip((np.asarray(X) - X0) / 1000, (Y1 - np.asarray(Y)) / 1000)))
                merged = linemerge(MultiLineString(segs))
                for ln in (list(merged.geoms) if merged.geom_type == "MultiLineString" else [merged]):
                    ln = ln.simplify(1.2)
                    if ln.length < 2: continue
                    roads.append({"c": 0 if pr.get("type_de_route") == "Autoroute" else 1, "n": pr.get("numero") or "",
                                  "p": [round(v, 1) for xy in ln.coords for v in xy]})
    for rec, pts in ([] if bdr else read("ne_10m_roads")):
        typ = rec.get("type", "")
        if typ not in ("Major Highway", "Secondary Highway", "Road"): continue
        if rec.get("continent") not in ("Europe", "North America", "South America", "Africa"): continue
        cls = 0 if (typ == "Major Highway" or int(rec.get("expressway") or 0) == 1) else 1
        if cls == 1 and int(rec.get("scalerank") or 10) > 7: continue
        for seg in proj(pts, 2.0):
            roads.append({"c": cls, "p": [v for xy in seg for v in xy]})
    for rec, pts in read("ne_10m_railroads"):
        for seg in proj(pts, 2.0):
            rail.append({"c": 0 if int(rec.get("mult_track") or 0) else 1, "p": [v for xy in seg for v in xy]})
    print(f"  lines: {len(rivers)} rivers, {len(roads)} roads, {len(rail)} railways")
    return {"rivers": rivers, "roads": roads, "rail": rail,
            "src": "IGN BD CARTO V5 (cours d'eau de 15 m de large ou plus, autoroutes et routes nationales) ; Natural Earth 1:10m (voies ferrées)"}


def main():
    # ------------------------------------------------------------ communes
    print("communes")
    com = pd.DataFrame(json.load(open(os.path.join(RAW, "communes.json"))))
    com = com[com.codeDepartement.map(keep_dept) & com.centre.notna()].copy()
    com["lon"] = com.centre.map(lambda c: c["coordinates"][0])
    com["lat"] = com.centre.map(lambda c: c["coordinates"][1])
    com["X"], com["Y"] = TO_L93.transform(com.lon.values, com.lat.values)
    com["q"], com["r"] = to_hex(com.X, com.Y)
    com["k"] = com.q * 10000 + com.r + 5000
    com = com.set_index("code")

    ins = pd.read_parquet(os.path.join(BUILD, "insee_wide.parquet"))
    icom = ins[ins.GEO_OBJECT == "COM"].set_index("GEO")
    iaav = ins[ins.GEO_OBJECT == "AAV2020"].set_index("GEO")
    idep = ins[ins.GEO_OBJECT == "DEP"].set_index("GEO")
    ireg = ins[ins.GEO_OBJECT == "REG"].set_index("GEO")
    ifr = ins[(ins.GEO_OBJECT == "FRANCE") & (ins.GEO == "F")].iloc[0].copy()
    ifm = ins[(ins.GEO_OBJECT == "FRANCE") & (ins.GEO == "FM")].iloc[0]
    for k_ in ifr.index:
        if pd.isna(ifr[k_]):
            ifr[k_] = ifm[k_]
    num_cols = [c for c in icom.columns if c not in ("GEO_OBJECT", "label")]
    com = com.join(icom[num_cols], how="left")

    # AAV composition
    xl = pd.ExcelFile(os.path.join(RAW, "aav", "AAV2020_au_01-01-2026.xlsx"), engine="calamine")
    aavc = pd.read_excel(xl, "Composition_communale", skiprows=5, dtype=str).set_index("CODGEO")
    aavl = pd.read_excel(xl, "AAV2020", skiprows=5, dtype=str).set_index("AAV2020")
    com["aav"] = aavc["AAV2020"].reindex(com.index)
    com["aav_cat"] = pd.to_numeric(aavc["CATEAAV2020"].reindex(com.index), errors="coerce")

    # --------------------------------------------- sector employment (URSSAF)
    print("urssaf")
    na = pd.read_csv(os.path.join(RAW, "urssaf_na38.csv"), sep=";", dtype={"code_commune": str})
    na["na38"] = na.secteur_na38.str.split(" ", n=1).str[0]
    na_lab = dict(zip(na.na38, na.secteur_na38.str.split(" ", n=1).str[1]))
    na = na[na.code_commune.isin(com.index)]
    na["aav"] = com.aav.reindex(na.code_commune).values
    na["k"] = com.k.reindex(na.code_commune).values
    nat_na = na.groupby("na38").eff.sum()
    ape = pd.read_csv(os.path.join(RAW, "urssaf_ape_big.csv"), sep=";", dtype={"code_commune": str})
    ape = ape[ape.code_commune.isin(com.index)]
    ape["code"] = ape.ape.str.split(" ", n=1).str[0]
    ape["lib"] = ape.ape.str.split(" ", n=1).str[1]
    ape["aav"] = com.aav.reindex(ape.code_commune).values

    # ------------------------------------------------------------- energy
    print("energy")
    en = pd.read_csv(os.path.join(RAW, "energy_by_commune.csv"), sep=";", dtype={"codeinseecommune": str})
    en = en[en.codeinseecommune.isin(com.index)]
    en["k"] = com.k.reindex(en.codeinseecommune).values
    en_f = {"Nucléaire": "nuc", "Hydraulique": "hydro", "Eolien": "wind", "Solaire": "solar",
            "Thermique non renouvelable": "fossil", "Bioénergies": "bio"}
    en["f"] = en.filiere.map(en_f).fillna("other")
    en_hex = en.pivot_table(index="k", columns="f", values="kw", aggfunc="sum").fillna(0) / 1000  # MW
    enbig = pd.read_csv(os.path.join(RAW, "energy_big.csv"), sep=";", dtype={"codeinseecommune": str})

    # ------------------------------------------------------------- tourism
    tour = pd.read_csv(os.path.join(RAW, "tour", "DS_TOUR_CAP_2025_data.csv"), sep=";", dtype=str)
    tour["OBS_VALUE"] = pd.to_numeric(tour.OBS_VALUE, errors="coerce")
    tour = tour[(tour.GEO_OBJECT == "COM") & (tour.UNIT_LOC_RANKING == "_T") & (tour.L_STAY == "_T") & (tour.TOUR_MEASURE == "PLACE")]
    t_hotel = tour[tour.ACTIVITY == "I551"].groupby("GEO").OBS_VALUE.sum()
    t_camp = tour[tour.ACTIVITY == "I553"].groupby("GEO").OBS_VALUE.sum()
    com["hotel_rooms"] = t_hotel.reindex(com.index).fillna(0)
    com["camp_places"] = t_camp.reindex(com.index).fillna(0)

    # ------------------------------------------------------------- heritage
    print("merimee")
    mer = pd.read_csv(os.path.join(RAW, "merimee.csv"), sep=";", dtype=str,
                      usecols=["Reference", "COG_Insee_lors_de_la_protection", "Denomination_de_l_edifice",
                               "coordonnees_au_format_WGS84", "Commune_forme_editoriale"])
    mer["code"] = mer.COG_Insee_lors_de_la_protection.str.split(";").str[0].str.strip()
    den = mer.Denomination_de_l_edifice.fillna("").str.lower()
    mer["faith"] = den.str.contains(r"église|eglise|cathédrale|chapelle|abbaye|prieuré|basilique|couvent|temple|synagogue|mosquée|calvaire|croix|monastère|collégiale")
    mer["castle"] = den.str.contains(r"château|chateau|fort|citadelle|remparts|enceinte")
    mer_c = mer.groupby("code").agg(mh=("Reference", "size"), mh_faith=("faith", "sum"), mh_castle=("castle", "sum"))
    com = com.join(mer_c, how="left")
    for c in ("mh", "mh_faith", "mh_castle"):
        com[c] = com[c].fillna(0)

    # ------------------------------------------------------------- disasters
    print("catnat")
    cat = pd.read_csv(glob.glob(os.path.join(RAW, "gaspar", "catnat_gaspar_*.csv"))[0], sep=";", dtype=str,
                      usecols=["code_commune", "lib_risque_jo", "date_debut"], encoding="utf-8", encoding_errors="replace")
    cat["year"] = pd.to_numeric(cat.date_debut.str[:4], errors="coerce")
    rl = cat.lib_risque_jo.fillna("").str.lower()
    cat["kind"] = np.select([rl.str.contains("inond|coulée|crue|submersion|remontée"), rl.str.contains("sécheresse|secheresse|séch|retrait"),
                             rl.str.contains("tempête|vent|cyclon|vagues|grêle|neige"), rl.str.contains("mouvement|glissement|effondrement|éboul|avalanche"),
                             rl.str.contains("séisme|seisme")], ["flood", "drought", "storm", "ground", "quake"], "other")
    catc = cat.drop_duplicates(["code_commune", "date_debut", "kind"]).pivot_table(index="code_commune", columns="kind", values="year", aggfunc="count").fillna(0)
    catc["catnat"] = catc.sum(1)
    com = com.join(catc.add_prefix("cn_"), how="left")
    for c in [c for c in com.columns if c.startswith("cn_")]:
        com[c] = com[c].fillna(0)

    # ------------------------------------------------------------- museums
    mus = pd.read_csv(os.path.join(RAW, "musees_freq.csv"), sep=";", dtype={"codeInseeCommune": str, "IDMuseofile": str})
    mus["total"] = pd.to_numeric(mus.total, errors="coerce")
    mus = mus.dropna(subset=["total"]).sort_values("annee").groupby("IDMuseofile").last()
    mus = mus[mus.codeInseeCommune.isin(com.index)]
    com["museum_visits"] = mus.groupby("codeInseeCommune").total.sum().reindex(com.index).fillna(0)

    # ------------------------------------------------------------- students
    stu = pd.read_csv(os.path.join(RAW, "etudiants.csv"), sep=";", dtype={"etablissement_code_commune": str})
    stu = stu[stu.etablissement_code_commune.isin(com.index)]
    com["students"] = stu.groupby("etablissement_code_commune").n.sum().reindex(com.index).fillna(0)

    # ------------------------------------------------------------- GDP (Eurostat NUTS3)
    print("gdp")
    dept_geo = json.load(open(os.path.join(RAW, "depts.geojson")))
    dom_geo = json.load(open(os.path.join(RAW, "departements-avec-outre-mer.geojson")))
    dept_geo["features"] += [f for f in dom_geo["features"] if f["properties"]["code"] in {t.code for t in TERR}]
    dep_names = {f["properties"]["code"]: f["properties"]["nom"] for f in dept_geo["features"]}
    def eurostat(fn):
        d = json.load(open(os.path.join(RAW, fn)))
        idx = d["dimension"]["geo"]["category"]["index"]; lab = d["dimension"]["geo"]["category"]["label"]
        year = list(d["dimension"]["time"]["category"]["label"])[0]
        out = {}
        for g, i in idx.items():
            if g.startswith("FR") and len(g) == 5 and str(i) in d["value"]:
                out[norm(lab[g])] = d["value"][str(i)]
        return out, year
    gdp_n, gdp_year = eurostat("eurostat_gdp_nuts3.json")
    alias = {"corse du sud": "corse du sud", "haute corse": "haute corse"}
    dep_gdp = {}
    for code, nm in dep_names.items():
        v = gdp_n.get(norm(nm)) or gdp_n.get(alias.get(norm(nm), ""))
        if v is None:
            print("  no GDP for", code, nm)
        dep_gdp[code] = v
    com["dep"] = com.codeDepartement
    dep_jobs = com.groupby("dep").jobs.sum()
    com["gdp"] = com.dep.map(dep_gdp) * com.jobs / com.dep.map(dep_jobs)  # M€ allocated by jobs

    # ------------------------------------------------------------- terrain
    print("landcover / elevation")
    lk, lc, lcc = landcover()
    lcdf = pd.DataFrame(lc, index=lk, columns=GNAMES)
    el = elevation()
    tot = lcdf.sum(1)
    land_px = tot - lcdf["sea"] - lcdf["none"]
    expect = (HEX_W ** 2 * SQ3 / 2) / (500 ** 2)
    zdom = np.load(os.path.join(BUILD, "landcover2.npz"))["dom"]
    dom_lc = pd.Series(zdom, index=lk)
    denom_px = np.where(dom_lc.reindex(lcdf.index).fillna(False).values, tot.values, expect)
    land_keys = set(lcdf.index[(land_px / denom_px) >= 0.32])
    land_keys |= set(com.k[(com.population.fillna(0) > 0)].unique())
    # DROM: every hex whose centre lies inside the département outline is land (Corine DOM only covers
    # the coastal strip of Guyane); where Corine has no pixel, the hex is tropical forest
    from shapely.geometry import shape, Point
    from shapely.prepared import prep
    dom_geo_ = json.load(open(os.path.join(RAW, "departements-avec-outre-mer.geojson")))
    for f in dom_geo_["features"]:
        code = f["properties"]["code"]
        if code not in {t.code for t in TERR}:
            continue
        geom = shape(f["geometry"])
        polys = list(geom.geoms) if geom.geom_type == "MultiPolygon" else [geom]
        from shapely.geometry import Polygon, MultiPolygon
        pp = []
        for pg in polys:
            ring = np.array(pg.exterior.coords)
            X_, Y_ = TO_L93.transform(ring[:, 0], ring[:, 1])
            pp.append(Polygon(np.c_[X_, Y_]))
        P = prep(MultiPolygon(pp))
        cand = [k for k in el.index[el["dom"]]]
        added = 0
        for k in cand:
            q_, r_ = k // 10000, k % 10000 - 5000
            x_, y_ = hex_center(q_, r_)
            if P.contains(Point(x_, y_)):
                if k not in land_keys:
                    added += 1
                land_keys.add(k)
                if k not in lcdf.index:
                    lcdf.loc[k] = 0
                if lcdf.loc[k, [c for c in GNAMES if c not in ("sea", "none")]].sum() == 0:
                    lcdf.loc[k, "forest_b"] = 100
        print(f"  {code}: +{added} hexes from the département outline")
    # drop specks far from mainland coverage (e.g. clipped edges): keep keys inside grid bounds
    keys = sorted(land_keys)
    print("  land hexes:", len(keys))

    # aggregate commune sums per hex
    SUMS = ["pop", "population", "pop_lt15", "pop_15_24", "pop_65_79", "pop_80p", "area_km2", "actifs", "chomeurs",
            "pop_nonscol", "dip_none", "dip_bac5", "dip_bac3", "dip_bac2", "jobs", "pcs_agri", "pcs_artisan", "pcs_cadre",
            "pcs_inter", "pcs_employe", "pcs_ouvrier", "jobs_agri", "jobs_industry", "jobs_construction", "jobs_services",
            "jobs_public", "dw", "dw_main", "dw_second", "dw_vacant", "dw_owner", "dw_social", "estab", "births", "deaths",
            "bpe_doctor", "bpe_pharma", "bpe_library", "bpe_bakery", "bpe_ev", "pop2012", "pop1968", "hotel_rooms", "camp_places",
            "mh", "mh_faith", "mh_castle", "museum_visits", "students", "gdp", "cn_catnat", "cn_flood", "cn_drought", "cn_storm", "cn_ground"]
    SUMS = [c for c in SUMS if c in com.columns]
    com["inc_w"] = com.med_income * com["pop"].where(com.med_income.notna())
    com["inc_p"] = com["pop"].where(com.med_income.notna())
    com["pov_w"] = com.poverty * com["pop"].where(com.poverty.notna())
    com["pov_p"] = com["pop"].where(com.poverty.notna())
    com["ncom"] = 1
    H = com.groupby("k")[SUMS + ["inc_w", "inc_p", "pov_w", "pov_p", "ncom"]].sum(min_count=1)
    # dominant commune / dept / AAV per hex
    top = com.sort_values("population", ascending=False).groupby("k").head(1).set_index("k")
    aav_pop = com[com.aav.notna() & (com.aav != "000")].groupby(["k", "aav"]).population.sum().reset_index()
    aav_top = aav_pop.sort_values("population", ascending=False).drop_duplicates("k").set_index("k").aav
    dep_top = com.groupby(["k", "dep"]).area_km2.sum().reset_index().sort_values("area_km2", ascending=False).drop_duplicates("k").set_index("k").dep

    # nearest-dept fill for hexes without a commune centroid
    hx = pd.DataFrame(index=pd.Index(keys, name="k"))
    hx["q"] = hx.index // 10000
    hx["r"] = hx.index % 10000 - 5000
    cx, cy = hex_center(hx.q.values, hx.r.values)
    hx["X"], hx["Y"] = cx, cy
    hx = hx.join(H).join(lcdf).join(el)
    hx["dep"] = dep_top.reindex(hx.index)
    hx["aav"] = aav_top.reindex(hx.index)
    hx["name"] = top.nom.reindex(hx.index)
    epc = pd.DataFrame(json.load(open(os.path.join(RAW, "communes_epci.json")))).set_index("code")
    epci_names = {e["code"]: e["nom"] for e in json.load(open(os.path.join(RAW, "epcis.json")))}
    hx["epci"] = [epc.codeEpci.get(c) if isinstance(c, str) else None for c in top.index.map(lambda k_: None).tolist()] if False else None
    top_code = com.reset_index().sort_values("population", ascending=False).drop_duplicates("k").set_index("k")["code"]
    hx["epci"] = top_code.reindex(hx.index).map(lambda c: epc.codeEpci.get(c) if isinstance(c, str) else None)
    from scipy.spatial import cKDTree  # noqa
    tree = cKDTree(com[["X", "Y"]].values)
    miss = hx.dep.isna()
    _, ii = tree.query(np.c_[hx.X[miss], hx.Y[miss]])
    hx.loc[miss, "dep"] = com.dep.values[ii]
    hx.loc[miss, "name"] = com.nom.values[ii]
    hx["reg"] = hx.dep.map(com.groupby("dep").codeRegion.first())
    hx = hx.join(en_hex.reindex(hx.index).fillna(0).add_prefix("mw_"))
    for c in [c for c in hx.columns if c.startswith("mw_")]:
        hx[c] = hx[c].fillna(0)
    hx["elev"] = hx.elev.interpolate().fillna(0)
    for c in ("elev_max", "elev_min", "elev_std"):
        hx[c] = hx[c].fillna(hx.elev)

    # land cover shares (of classified land pixels)
    lc_land = hx[GNAMES].drop(columns=["sea", "none"]).fillna(0)
    denom = lc_land.sum(1).replace(0, np.nan)
    sh = lc_land.div(denom, axis=0).fillna(0)
    sh["forest"] = sh.forest_b + sh.forest_c + sh.forest_m
    sh["farm"] = sh.arable + sh.mixedag
    sh["natural"] = sh.scrub + sh.rock + sh.glacier
    seafrac = (hx["sea"].fillna(0) + hx["none"].fillna(0)) / expect

    # coast
    kset = set(keys)
    def is_coast(k):
        q, r = k // 10000, k % 10000 - 5000
        return any(((q + dq) * 10000 + (r + dr) + 5000) not in kset for dq, dr in NEIGH)
    hx["coast"] = [is_coast(k) for k in hx.index]

    # ------------------------------------------------------------- terrain classes
    relief = hx.elev_max - hx.elev_min
    terrain = np.full(len(hx), "plains", object)
    terrain[(sh.pasture + sh.mixedag + sh.scrub * 0.5 > sh.arable).values] = "grassland"
    terrain[(sh.wetland + sh.saltmarsh > 0.25).values] = "marsh"
    terrain[((hx.elev > 520) | (relief > 450)).values] = "hills"
    terrain[((hx.elev > 1250) | ((relief > 1200) & (hx.elev > 900))).values] = "mountain"
    terrain[(((sh.glacier > 0.08) | (hx.elev_max > 3300)) & (hx.elev > 1200)).values] = "snow"
    terrain[(sh.water > 0.45).values] = "lake"
    hx["terrain"] = terrain
    feature = np.full(len(hx), "", object)
    feature[(sh.forest > 0.42).values] = "forest"
    feature[((sh.forest > 0.42) & (sh.forest_c > sh.forest_b + sh.forest_m)).values] = "pine"
    feature[(sh.urban > 0.30).values] = "urban"
    feature[(hx.terrain == "lake").values] = ""
    hx["feature"] = feature
    # Landscape ("biome") of each hex from detailed CLC codes, and relief class from the elevation spread
    codes_ = list(CLC.keys())
    ccdf = pd.DataFrame(lcc, index=lk, columns=codes_).reindex(hx.index).fillna(0)
    landc = [c for c in codes_ if c not in (0, 521, 522, 523)]
    tot_ = ccdf[landc].sum(1).replace(0, np.nan)
    shc = ccdf[landc].div(tot_, axis=0).fillna(0)
    S_ = lambda cs: shc[[c for c in cs if c in shc]].sum(1)
    built = S_([111, 112, 121, 122, 123, 124, 132, 133])
    fam = pd.DataFrame({
        "forest": S_([311, 312, 313]), "shrub": S_([322, 323, 324, 334]), "grass": S_([321, 333, 141, 142]),
        "bocage": S_([231, 242, 243, 244]), "crops": S_([211, 212, 213, 221, 222, 223, 241]), "wet": S_([411, 412, 421, 422, 423]),
        "rock": S_([331, 332, 131]), "ice": S_([335]), "lake": S_([511, 512])})
    dom_ = fam.idxmax(axis=1)
    cover = np.full(len(hx), "", object)
    for i_, (k_, d_) in enumerate(dom_.items()):
        if tot_.get(k_, np.nan) != tot_.get(k_, np.nan):   # no land pixel
            # inside a DROM outline but outside Corine's coverage (interior of Guyane)
            cover[i_] = "Forêt tropicale" if bool(el["dom"].get(k_, False)) else ""
            continue
        if built.get(k_, 0) >= 0.30:
            cover[i_] = "Ville"
        elif d_ == "forest":
            f3 = {"Forêt de feuillus": shc.at[k_, 311], "Forêt de conifères": shc.at[k_, 312], "Forêt mélangée": shc.at[k_, 313]}
            cover[i_] = max(f3, key=f3.get)
        elif d_ == "crops":
            v, o = shc.at[k_, 221], shc.at[k_, 222] + shc.at[k_, 223]
            cover[i_] = "Vignobles" if v >= 0.4 * fam.at[k_, "crops"] else "Vergers et oliveraies" if o >= 0.4 * fam.at[k_, "crops"] else "Grandes cultures"
        else:
            cover[i_] = {"shrub": "Landes et maquis", "grass": "Pelouses et alpages", "bocage": "Prairies et bocage",
                         "wet": "Zones humides", "rock": "Roche et sable", "ice": "Glaciers et neiges", "lake": "Lacs et étangs"}[d_]
    hx["cover"] = cover
    std_ = hx.elev_std.fillna(0)
    hx["relief"] = np.select([hx.elev >= 2100, (std_ >= 170) | (hx.elev >= 1500), std_ >= 45], ["Sommets", "Montagnes", "Collines"], "Plaine")
    for c in ["urban", "forest", "farm", "vine", "orchard", "olive", "pasture", "arable", "wetland", "glacier", "natural", "water", "forest_c"]:
        hx["lc_" + c] = sh[c]

    # ------------------------------------------------------------- resources on tiles
    res = defaultdict(list)
    def addres(k, kind):
        if k in kset and kind not in res[k]:
            res[k].append(kind)
    for k, row in sh.iterrows():
        if row.vine > 0.12: addres(k, "wine")
        if row.olive > 0.10 and hx.at[k, "Y"] < 6_480_000: addres(k, "olives")
        if row.orchard > 0.08: addres(k, "fruit")
        if row.arable > 0.70: addres(k, "wheat")
        if row.pasture > 0.45: addres(k, "cattle")
        if row.quarry > 0.06: addres(k, "stone")
        if row.saltmarsh > 0.15 and hx.at[k, "coast"]: addres(k, "salt")
        if row.forest_c > 0.45: addres(k, "timber")
    for k, row in hx[["mw_nuc", "mw_hydro", "mw_wind", "mw_solar", "mw_fossil"]].iterrows():
        if row.mw_nuc > 0: addres(k, "uranium")
        if row.mw_hydro > 150: addres(k, "hydro")
        if row.mw_wind > 60: addres(k, "wind")
        if row.mw_solar > 60: addres(k, "sun")
        if row.mw_fossil > 300: addres(k, "oil")
    ski = wd_points("wd_ski.json")
    for s in ski:
        X, Y = TO_L93.transform(s["lon"], s["lat"]); q, r = to_hex(X, Y); addres(int(q * 10000 + r + 5000), "ski")
    # fish on coastal hexes holding a port
    ports = wd_points("wd_ports.json")
    for p in ports:
        X, Y = TO_L93.transform(p["lon"], p["lat"]); q, r = to_hex(X, Y); k = int(q * 10000 + r + 5000)
        if k in kset and hx.at[k, "coast"]: addres(k, "fish")

    # ------------------------------------------------------------- yields per hex
    def pos(s):
        return s.fillna(0).clip(lower=0)
    food_raw = pos(hx.jobs_agri) * 1.0 + (sh.farm + sh.pasture + sh.vine + sh.orchard + sh.olive) * 400
    prod_raw = pos(hx.jobs_industry) + pos(hx.jobs_construction) * 0.6 + (hx.mw_nuc + hx.mw_hydro + hx.mw_fossil + hx.mw_wind + hx.mw_solar) * 2
    gold_raw = pos(hx.gdp)
    sci_raw = pos(hx.pcs_cadre) + pos(hx.students) * 0.5
    cult_raw = pos(hx.mh) * 40 + pos(hx.museum_visits) / 500 + (pos(hx.hotel_rooms) + pos(hx.camp_places) * 0.3) * 0.5
    faith_raw = pos(hx.mh_faith)
    def tiers(s, n=6):
        s = s.fillna(0)
        nz = s[s > 0]
        if nz.empty:
            return s * 0
        qs = nz.quantile([0.35, 0.65, 0.85, 0.95, 0.99]).values
        return np.searchsorted(qs, s.values, side="right") * (s.values > 0) + (s.values > 0) * 0
    Y = {"food": food_raw, "prod": prod_raw, "gold": gold_raw, "sci": sci_raw, "cult": cult_raw, "faith": faith_raw}
    for k_, s_ in Y.items():
        hx["y_" + k_] = tiers(s_)
        hx["raw_" + k_] = s_

    # ------------------------------------------------------------- cities (AAV)
    print("cities")
    aavs = [a for a in aavl.index if a != "000"]
    cities = []
    na_aav = na.groupby(["aav", "na38"]).eff.sum().unstack(fill_value=0)
    nat_share = nat_na / nat_na.sum()
    ape_aav = ape.groupby(["aav", "code", "lib"]).eff.sum().reset_index()
    nat_ape = ape.groupby("code").eff.sum()
    aav_jobs_urssaf = na_aav.sum(1)
    nat_tot = nat_na.sum()

    DISTRICT = {
        "MB": ("campus", "Campus de recherche"), "JC": ("campus", "Pôle numérique"), "JB": ("campus", "Pôle télécoms"),
        "KZ": ("commerce", "Quartier financier"), "GZ": ("commerce", "Pôle commercial"), "LZ": ("commerce", "Pôle immobilier"),
        "MA": ("commerce", "Quartier d'affaires"), "MC": ("commerce", "Agences & conseil"), "NZ": ("commerce", "Services aux entreprises"),
        "HZ": ("harbor", "Plateforme logistique"), "CL": ("industry", "Matériels de transport"), "CA": ("industry", "Agroalimentaire"),
        "CE": ("industry", "Chimie"), "CF": ("industry", "Pharmacie"), "CD": ("industry", "Raffinage"), "CH": ("industry", "Métallurgie"),
        "CG": ("industry", "Plasturgie & matériaux"), "CI": ("industry", "Électronique"), "CJ": ("industry", "Équipements électriques"),
        "CK": ("industry", "Machines"), "CM": ("industry", "Autres industries"), "CB": ("industry", "Textile & cuir"), "CC": ("industry", "Bois & papier"),
        "DZ": ("power", "Énergie"), "EZ": ("power", "Eau & déchets"), "IZ": ("leisure", "Tourisme & restauration"),
        "RZ": ("theater", "Arts & spectacles"), "OZ": ("admin", "Administration"), "QA": ("health", "Pôle santé"),
        "QB": ("health", "Médico-social"), "PZ": ("campus", "Enseignement"), "FZ": ("industry", "BTP"), "AZ": ("farm", "Agriculture"),
        "BZ": ("industry", "Extraction"), "SZ": ("commerce", "Autres services"), "JA": ("theater", "Édition & audiovisuel"),
    }
    SIGNATURE = [
        (r"^291", "Cité de l'automobile"), (r"^293", "Cité de l'automobile"), (r"^303", "Cité de l'aéronautique et de l'espace"),
        (r"^301", "Chantiers navals"), (r"^1102", "Capitale du vin"), (r"^1101", "Capitale des spiritueux"),
        (r"^212", "Pôle pharmaceutique"), (r"^211", "Pôle pharmaceutique"), (r"^261", "Vallée des semi-conducteurs"),
        (r"^3511", "Cité de l'énergie"), (r"^3512", "Cité de l'énergie"), (r"^641", "Place financière"),
        (r"^24", "Cité de l'acier"), (r"^105", "Pays du lait"), (r"^204", "Capitale du parfum et de la cosmétique"),
        (r"^13", "Cité textile"), (r"^234", "Cité de la porcelaine"), (r"^321", "Cité de la joaillerie"),
        (r"^8422", "Ville de garnison"), (r"^5510", "Station touristique"), (r"^552", "Station touristique"),
        (r"^5530", "Station touristique"), (r"^62", "Tech hub"), (r"^7211", "Biotech"), (r"^7219", "Cité de la recherche"),
        (r"^222", "Plastics Vallée"), (r"^2652", "Cité horlogère"), (r"^2651", "Pôle d'instruments de navigation"), (r"^2211", "Capitale du pneumatique"), (r"^101", "Capitale de la charcuterie"),
        (r"^1013", "Capitale de la charcuterie"), (r"^102", "Port de pêche & conserverie"), (r"^8542", "Ville universitaire"),
        (r"^2011", "Pôle chimique"), (r"^2014", "Pôle chimique"), (r"^2016", "Pôle chimique"), (r"^192", "Raffinerie"),
        (r"^5110", "Capitale aérienne"), (r"^5222", "Grand port"), (r"^5224", "Grand port"), (r"^9200", "Ville de casinos"),
        (r"^2442", "Cité de l'aluminium"), (r"^3030", "Cité de l'aéronautique et de l'espace"), (r"^1107", "Ville d'eaux"),
        (r"^8610", "Cité hospitalière"), (r"^1071", "Ville de boulangers"), (r"^2711", "Cité électrotechnique"),
        (r"^3091", "Cité du deux-roues"), (r"^3020", "Cité ferroviaire"), (r"^2540", "Cité de l'armement"),
        (r"^1082", "Cité du chocolat"), (r"^103", "Cité des légumes"), (r"^172", "Cité du papier"), (r"^1512", "Cité de la maroquinerie"),
    ]
    sig_re = [(re.compile(p), t) for p, t in SIGNATURE]

    for a in aavs:
        cm = com[com.aav == a]
        if cm.empty:
            continue
        poles = cm[cm.aav_cat == 11]
        ctr = (poles if not poles.empty else cm).sort_values("population", ascending=False).iloc[0]
        ia = iaav.loc[a] if a in iaav.index else None
        def g(col):
            return ia[col] if ia is not None and col in ia and pd.notna(ia[col]) else (cm[col].sum() if col in cm and col not in ("med_income", "poverty", "salary") else None)
        pop = g("pop") or cm.population.sum()
        c = {
            "id": a, "name": aavl.at[a, "LIBAAV2020"], "center": ctr.name, "centerName": ctr.nom,
            "dep": ctr.dep, "reg": ctr.codeRegion, "q": int(ctr.q), "r": int(ctr.r), "ncom": int(len(cm)),
            "pop": clean(pop, 0), "pop2012": clean(g("pop2012"), 0), "pop1968": clean(g("pop1968"), 0),
            "jobs": clean(g("jobs"), 0), "actifs": clean(g("actifs"), 0), "chomeurs": clean(g("chomeurs"), 0),
            "med_income": clean(g("med_income"), 0), "poverty": clean(g("poverty"), 1), "salary": clean(g("salary"), 0),
            "area": clean(g("area_km2"), 0),
        }
        for col in ["pcs_agri", "pcs_artisan", "pcs_cadre", "pcs_inter", "pcs_employe", "pcs_ouvrier", "jobs_agri", "jobs_industry",
                    "jobs_construction", "jobs_services", "jobs_public", "pop_nonscol", "dip_none", "dip_bac", "dip_bac2", "dip_bac3", "dip_bac5",
                    "dw", "dw_second", "dw_vacant", "dw_social", "dw_owner", "dw_main", "pop_65_79", "pop_80p", "pop_lt15", "pop_15_24",
                    "estab", "estab_500p", "births", "deaths", "bpe_doctor"]:
            c[col] = clean(g(col), 0)
        for col in ["hotel_rooms", "camp_places", "mh", "mh_faith", "mh_castle", "museum_visits", "students", "gdp", "cn_catnat"]:
            c[col] = clean(cm[col].sum(), 0)
        ks = cm.k.unique()
        enc = en[en.k.isin(ks)].groupby("f").kw.sum() / 1000
        c["mw"] = {k_: round(float(v), 1) for k_, v in enc.items() if v >= 1}
        # districts by location quotient (URSSAF private employment)
        ds = []
        if a in na_aav.index and aav_jobs_urssaf.get(a, 0) > 0:
            row = na_aav.loc[a]
            sh_a = row / row.sum()
            lq = (sh_a / nat_share).dropna()
            for code, v in lq.sort_values(ascending=False).items():
                if code not in DISTRICT or code in ("SZ", "GZ", "FZ", "QB", "OZ", "PZ", "NZ", "AZ"):
                    continue
                if v >= 1.35 and row[code] >= max(300, 0.02 * row.sum()):
                    kind, label = DISTRICT[code]
                    ds.append({"kind": kind, "label": label, "na38": code, "lq": round(float(v), 2), "jobs": int(row[code])})
            c["sectors"] = [{"na38": k_, "jobs": int(v)} for k_, v in row.sort_values(ascending=False).head(12).items() if v > 0]
            c["urssaf_jobs"] = int(row.sum())
        c["districts"] = ds[:6]
        # signature specialties from big establishments (APE level)
        sigs = []
        if a in set(ape_aav.aav):
            sub = ape_aav[ape_aav.aav == a].copy()
            tot_a = max(aav_jobs_urssaf.get(a, 0), 1)
            sub["lq"] = (sub.eff / tot_a) / (sub.code.map(nat_ape) / nat_tot)
            sub = sub[(sub.eff >= max(600, 0.004 * tot_a)) & (sub.lq >= 3)]
            sub = sub.assign(score=sub.eff * sub.lq.clip(upper=12)).sort_values("score", ascending=False)
            for _, s_ in sub.iterrows():
                for rx, title in sig_re:
                    if rx.match(s_.code.replace(".", "")):
                        if title not in [x["title"] for x in sigs]:
                            sigs.append({"title": title, "ape": s_.code, "lib": s_.lib, "jobs": int(s_.eff), "lq": round(float(s_.lq), 1)})
                        break
        c["signatures"] = sigs[:3]
        cities.append(c)
    cities.sort(key=lambda c: -(c["pop"] or 0))
    print("  cities:", len(cities))

    # yields per city (for banners): aggregate hex raw yields across the city's communes' hexes weighted by commune share
    # simpler: compute from city aggregates
    nat = {k_: float(ifr[k_]) for k_ in ifr.index if k_ not in ("GEO_OBJECT", "GEO", "label") and pd.notna(ifr[k_])}
    nat["gdp"] = float(np.nansum(list(dep_gdp.values())))
    nat["students"] = float(com.students.sum()); nat["mh"] = float(com.mh.sum()); nat["mh_faith"] = float(com.mh_faith.sum())
    nat["museum_visits"] = float(com.museum_visits.sum()); nat["hotel_rooms"] = float(com.hotel_rooms.sum())
    nat["camp_places"] = float(com.camp_places.sum()); nat["cn_catnat"] = float(com.cn_catnat.sum())
    nat["gdp_year"] = gdp_year
    nat["mw"] = {k_: round(float(v), 0) for k_, v in (en.groupby("f").kw.sum() / 1000).items()}
    nat["na38"] = {k_: int(v) for k_, v in nat_na.items()}
    nat["na38_lab"] = na_lab

    # ------------------------------------------------------------- wonders & points of interest
    print("wonders")
    def place(lon, lat):
        X, Y = TO_L93.transform(lon, lat); q, r = to_hex(X, Y); return int(q), int(r)
    def com_place(code):
        if code in com.index:
            return int(com.at[code, "q"]), int(com.at[code, "r"]), com.at[code, "nom"]
        return None
    wonders = []
    # museums (top by attendance)
    mtop = mus.sort_values("total", ascending=False).head(30)
    for mid, m in mtop.iterrows():
        p = com_place(m.codeInseeCommune)
        if p and m.total >= 250000:
            wonders.append({"kind": "museum", "name": m.nom_du_musee[:1].upper() + m.nom_du_musee[1:], "q": p[0], "r": p[1], "where": p[2],
                            "value": int(m.total), "year": int(m.annee), "unit": "entrées"})
    # UNESCO
    seen = set()
    for u in wd_points("wd_unesco.json"):
        nm = u["itemLabel"]
        if nm in seen or re.match(r"^Q\d+$", nm):
            continue
        seen.add(nm)
        q, r = place(u["lon"], u["lat"])
        if key(q, r) not in kset:
            continue
        wonders.append({"kind": "unesco", "name": nm[:1].upper() + nm[1:], "q": q, "r": r, "qid": u["qid"],
                        "year": int(u["inscr"][:4]) if u.get("inscr") else None})
    # national & regional parks
    for p in wd_points("wd_parks.json"):
        q, r = place(p["lon"], p["lat"])
        if key(q, r) not in kset:
            continue
        nat_park = p["kind"].endswith("Q46169")
        wonders.append({"kind": "npark" if nat_park else "rpark", "name": p["itemLabel"][:1].upper() + p["itemLabel"][1:], "q": q, "r": r,
                        "qid": p["qid"], "area": clean(float(p["area"]), 0) if p.get("area") else None})
    # universities (top by students)
    st = stu.sort_values("n", ascending=False)
    for _, s_ in st.head(20).iterrows():
        p = com_place(s_.etablissement_code_commune)
        if p:
            wonders.append({"kind": "univ", "name": s_.etablissement_lib, "q": p[0], "r": p[1], "where": p[2], "value": int(s_.n), "unit": "étudiants", "year": 2024})
    # cathedrals (faith)
    for c_ in wd_points("wd_cathedrals.json"):
        q, r = place(c_["lon"], c_["lat"])
        if key(q, r) in kset:
            wonders.append({"kind": "cathedral", "name": c_["itemLabel"][:1].upper() + c_["itemLabel"][1:], "q": q, "r": r, "qid": c_["qid"]})
    # nuclear plants and other big plants (aggregate per commune+filiere)
    eb = enbig.copy()
    eb = eb[eb.codeinseecommune.isin(com.index)]
    agg = eb.groupby(["codeinseecommune", "filiere"]).agg(mw=("puismaxinstallee", "sum"), gwh=("energieannuelleglissanteinjectee", "sum"),
                                                          n=("nominstallation", "size"), nm=("nominstallation", "first")).reset_index()
    for _, e in agg.iterrows():
        p = com_place(e.codeinseecommune)
        if not p:
            continue
        mw = e.mw / 1000
        kind = {"Nucléaire": "nuclear", "Hydraulique": "dam", "Thermique non renouvelable": "thermal", "Eolien": "windfarm",
                "Solaire": "solarfarm"}.get(e.filiere, "plant")
        if kind == "nuclear" or mw >= 300:
            lab = {"nuclear": "Centrale nucléaire", "dam": "Aménagement hydroélectrique", "thermal": "Centrale thermique",
                   "windfarm": "Parc éolien", "solarfarm": "Centrale solaire"}.get(kind, "Centrale")
            wonders.append({"kind": kind, "name": f"{lab} de {p[2]}", "q": p[0], "r": p[1], "where": p[2], "value": round(mw),
                            "unit": "MW", "gwh": round(e.gwh / 1e6) if e.gwh else None, "units": int(e.n)})
    # airports
    ap = pd.read_csv(os.path.join(RAW, "airports.csv"), dtype=str)
    AIR_PAX, AIR_YEAR = {}, None
    pp_ = os.path.join(RAW, "eurostat_avia_paoa.json")
    if os.path.exists(pp_):
        d_ = json.load(open(pp_))
        gi = d_["dimension"]["rep_airp"]["category"]["index"]; ti = d_["dimension"]["time"]["category"]["index"]
        nt = len(ti); last = max(ti, key=lambda y: ti[y])
        AIR_YEAR = int(last)
        for code_, i_ in gi.items():
            for y_ in sorted(ti, key=lambda y: -ti[y]):
                v_ = d_["value"].get(str(i_ * nt + ti[y_]))
                if v_:
                    AIR_PAX[code_.split("_", 1)[1]] = v_; break
    ap = ap[(ap.iso_country == "FR") & ap.type.isin(["large_airport", "medium_airport"]) & (ap.scheduled_service == "yes")]
    for _, a_ in ap.iterrows():
        lon, lat = float(a_.longitude_deg), float(a_.latitude_deg)
        if not in_scope(lon, lat):
            continue
        q, r = place(lon, lat)
        if key(q, r) in kset:
            pax = AIR_PAX.get(a_.ident)
            wonders.append({"kind": "airport", "name": a_["name"], "q": q, "r": r, "iata": a_.iata_code if isinstance(a_.iata_code, str) else None,
                            "big": a_.type == "large_airport" or (pax or 0) >= 5e6, **({"value": int(pax), "unit": "passagers/an", "year": AIR_YEAR} if pax else {})})
    # stations
    gf = pd.read_csv(os.path.join(RAW, "gares_freq.csv"), sep=";", dtype=str)
    gcol = [c for c in gf.columns if c.startswith("total_voyageurs_2") and "non" not in c][-1]
    gf["v"] = pd.to_numeric(gf[gcol], errors="coerce")
    gs = pd.read_csv(os.path.join(RAW, "gares.csv"), sep=";", dtype=str)
    gs["uic"] = gs.codes_uic.str.split(",").str[0].str.strip()
    gf["uic"] = gf.code_uic_complet.str.strip()
    gj = gf.merge(gs[["uic", "position_geographique", "codeinsee"]], on="uic", how="left").sort_values("v", ascending=False)
    rail = []
    for _, g_ in gj.iterrows():
        if not isinstance(g_.position_geographique, str):
            continue
        lat, lon = map(float, g_.position_geographique.split(","))
        q, r = place(lon, lat)
        if key(q, r) not in kset or not (g_.v > 0):
            continue
        rail.append({"name": g_.nom_gare, "q": q, "r": r, "v": int(g_.v)})
    for g_ in rail[:15]:
        wonders.append({"kind": "station", "name": "Gare de " + g_["name"] if not g_["name"].lower().startswith("paris") else g_["name"],
                        "q": g_["q"], "r": g_["r"], "value": g_["v"], "unit": "voyageurs/an", "year": int(gcol[-4:])})
    # ports: grand ports maritimes + main named ports
    for p in ports:
        nm = p["itemLabel"]
        if re.search(r"grand port maritime|port autonome", nm, re.I):
            q, r = place(p["lon"], p["lat"])
            if key(q, r) in kset or True:
                wonders.append({"kind": "port", "name": nm[:1].upper() + nm[1:], "q": q, "r": r, "qid": p["qid"]})
    # military bases
    for b in wd_points("wd_bases.json"):
        q, r = place(b["lon"], b["lat"])
        if key(q, r) in kset:
            wonders.append({"kind": "base", "name": b["itemLabel"][:1].upper() + b["itemLabel"][1:], "q": q, "r": r, "qid": b["qid"]})
    # ski resorts
    for s_ in ski:
        q, r = place(s_["lon"], s_["lat"])
        if key(q, r) in kset:
            wonders.append({"kind": "ski", "name": s_["itemLabel"], "q": q, "r": r, "elev": clean(float(s_["elev"]), 0) if s_.get("elev") else None})
    print("  points:", Counter(w["kind"] for w in wonders))

    # rail stations as a per-hex value
    rail_hex = defaultdict(int)
    for g_ in rail:
        rail_hex[key(g_["q"], g_["r"])] += g_["v"]
    hx["rail"] = [rail_hex.get(k, 0) for k in hx.index]

    # ------------------------------------------------------------- départements & régions
    print("depts")
    depts = []
    for code, nm in sorted(dep_names.items()):
        d = {"code": code, "name": nm}
        if code in idep.index:
            for col in num_cols:
                v = idep.at[code, col]
                d[col] = clean(v, 1 if col in ("poverty",) else 0)
        cm = com[com.dep == code]
        d["reg"] = cm.codeRegion.iloc[0] if len(cm) else None
        for col_ in ("area_km2", "jobs"):  # INSEE has no département row for Mayotte: sum its communes
            if not d.get(col_) and len(cm) and col_ in cm:
                d[col_] = clean(cm[col_].sum(), 0) or None
        if not d.get("pop") and len(cm):
            d["pop"] = clean(max(cm["pop"].sum(), cm.population.sum()), 0)
        for col in ["hotel_rooms", "camp_places", "mh", "mh_faith", "mh_castle", "museum_visits", "students", "cn_catnat", "cn_flood", "cn_drought"]:
            d[col] = clean(cm[col].sum(), 0)
        d["gdp"] = clean(dep_gdp.get(code), 0)
        d["mw"] = clean((en[en.codeinseecommune.isin(cm.index)].kw.sum()) / 1000, 0)
        d["mw_nuc"] = clean((en[en.codeinseecommune.isin(cm.index) & (en.f == "nuc")].kw.sum()) / 1000, 0)
        d["mw_renew"] = clean((en[en.codeinseecommune.isin(cm.index) & en.f.isin(["hydro", "wind", "solar", "bio"])].kw.sum()) / 1000, 0)
        hh = hx[hx.dep == code]
        d["forest"] = clean(float((hh.lc_forest).mean()) * 100 if len(hh) else None, 1)
        d["elev"] = clean(float(hh.elev.mean()) if len(hh) else None, 0)
        d["elev_max"] = clean(float(hh.elev_max.max()) if len(hh) else None, 0)
        d["vine"] = clean(float(hh.lc_vine.mean()) * 100 if len(hh) else None, 2)
        d["nhex"] = int(len(hh))
        depts.append(d)
    regions = []
    rg = json.load(open(os.path.join(RAW, "regions.geojson")))
    rg_dom = json.load(open(os.path.join(RAW, "regions-avec-outre-mer.geojson")))
    rg["features"] += [f for f in rg_dom["features"] if f["properties"]["code"] in {t.reg for t in TERR}]
    for f in rg["features"]:
        code = f["properties"]["code"]
        d = {"code": code, "name": f["properties"]["nom"]}
        if code in ireg.index:
            for col in ["pop", "jobs", "med_income", "poverty", "area_km2", "pop2012"]:
                d[col] = clean(ireg.at[code, col], 1 if col == "poverty" else 0)
        d["gdp"] = clean(sum(v or 0 for c_, v in dep_gdp.items() if com[com.dep == c_].codeRegion.head(1).eq(code).any()), 0)
        regions.append(d)

    # ------------------------------------------------------------- borders (projected, simplified)
    def proj_geom(geom, tol=1500):
        polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
        out = []
        for poly in polys:
            ring = np.array(poly[0])
            X, Y = TO_L93.transform(ring[:, 0], ring[:, 1])
            pts = [[round(x), round(y)] for x, y in zip(X, Y)]
            # light decimation
            dec = [pts[0]]
            for p in pts[1:]:
                if abs(p[0] - dec[-1][0]) + abs(p[1] - dec[-1][1]) > tol:
                    dec.append(p)
            if len(dec) > 3:
                out.append(dec)
        return out
    borders = {
        "dept": [{"code": f["properties"]["code"], "rings": proj_geom(f["geometry"])} for f in dept_geo["features"]],
        "region": [{"code": f["properties"]["code"], "rings": proj_geom(f["geometry"], 1200)} for f in rg["features"]],
    }

    # ------------------------------------------------------------- write hex table (columnar)
    print("write")
    wx_, wy_ = (hx.X - X0) / 1000, (Y1 - hx.Y) / 1000
    hx["mag"], hx["terr"] = mag_of_world(wx_.values, wy_.values)
    hx["dens"] = hx.population / (HEX_W ** 2 * SQ3 / 2 / 1e6 / hx["mag"] ** 2)
    def ratio(a, b, mult=100, nd=1):
        return (hx[a] / hx[b].replace(0, np.nan) * mult)
    lens_cols = {
        "pop": hx.population, "dens": hx.dens,
        "growth": (hx["pop"] / hx.pop2012.replace(0, np.nan) - 1) * 100,
        "growth68": (hx["pop"] / hx.pop1968.replace(0, np.nan) - 1) * 100,
        "income": hx.inc_w / hx.inc_p.replace(0, np.nan),
        "poverty": hx.pov_w / hx.pov_p.replace(0, np.nan),
        "unemp": ratio("chomeurs", "actifs"),
        "bac5": ratio("dip_bac5", "pop_nonscol"),
        "nodip": ratio("dip_none", "pop_nonscol"),
        "cadres": ratio("pcs_cadre", "jobs"),
        "ouvriers": ratio("pcs_ouvrier", "jobs"),
        "old": (hx.pop_65_79 + hx.pop_80p) / hx["pop"].replace(0, np.nan) * 100,
        "young": hx.pop_lt15 / hx["pop"].replace(0, np.nan) * 100,
        "second": ratio("dw_second", "dw"), "vacant": ratio("dw_vacant", "dw"), "social": ratio("dw_social", "dw_main"),
        "beds": (hx.hotel_rooms * 2 + hx.camp_places * 3), "mh": hx.mh, "faith": hx.mh_faith, "castle": hx.mh_castle,
        "catnat": hx.cn_catnat / hx.ncom.replace(0, np.nan), "flood": hx.cn_flood / hx.ncom.replace(0, np.nan),
        "drought": hx.cn_drought / hx.ncom.replace(0, np.nan),
        "mw": hx.mw_nuc + hx.mw_hydro + hx.mw_wind + hx.mw_solar + hx.mw_fossil + hx.get("mw_bio", 0) + hx.get("mw_other", 0),
        "renew": hx.mw_hydro + hx.mw_wind + hx.mw_solar + hx.get("mw_bio", 0),
        "jobs": hx.jobs, "jobratio": hx.jobs / hx.actifs.replace(0, np.nan),
        "industry": ratio("jobs_industry", "jobs"), "agri": ratio("jobs_agri", "jobs"), "public": ratio("jobs_public", "jobs"),
        "gdp": hx.gdp, "doctors": hx.bpe_doctor / hx["pop"].replace(0, np.nan) * 10000,
        "elev": hx.elev, "forest": hx.lc_forest * 100, "vine": hx.lc_vine * 100, "farm": (hx.lc_farm + hx.lc_pasture) * 100,
        "rail": hx.rail, "births": hx.births / hx["pop"].replace(0, np.nan) * 1000,
        "natbal": (hx.births - hx.deaths) / hx["pop"].replace(0, np.nan) * 1000,
        "students": hx.students, "museum": hx.museum_visits,
    }
    nd = {"dens": 0, "income": 0, "pop": 0, "beds": 0, "mh": 0, "faith": 0, "castle": 0, "mw": 0, "renew": 0, "jobs": 0, "gdp": 0,
          "elev": 0, "rail": 0, "students": 0, "museum": 0, "jobratio": 2, "catnat": 1, "flood": 1, "drought": 1}
    epci_list = sorted({e for e in hx.epci if isinstance(e, str) and e in epci_names})
    epci_set = set(epci_list)
    cells = {
        "q": hx.q.astype(int).tolist(), "r": hx.r.astype(int).tolist(),
        "terrain": hx.terrain.tolist(), "feature": hx.feature.tolist(), "coast": hx.coast.astype(int).tolist(),
        "dep": hx.dep.tolist(), "reg": hx.reg.tolist(), "aav": [a if isinstance(a, str) else None for a in hx.aav],
        "name": [n if isinstance(n, str) else None for n in hx.name],
        "elev_max": [clean(v, 0) for v in hx.elev_max], "res": [res.get(k, []) for k in hx.index],
        "terr": [t_ or "" for t_ in hx.terr],
        "cover": hx.cover.tolist(), "relief": hx.relief.tolist(),
        "epci": [epci_list.index(e) if isinstance(e, str) and e in epci_set else -1 for e in hx.epci],
    }
    for yk in Y:
        cells["y_" + yk] = hx["y_" + yk].astype(int).tolist()
        cells["raw_" + yk] = [clean(v, 1) for v in hx["raw_" + yk]]
    lenses = {k_: [clean(v, nd.get(k_, 1)) for v in s_.reindex(hx.index)] for k_, s_ in lens_cols.items()}

    # foreign land: hexes outside France whose mean elevation is above sea level
    frames_ = [frame(t) for t in TERR]
    def in_frames(k):
        q_, r_ = k // 10000, k % 10000 - 5000
        x_, y_ = hex_center(q_, r_); wx, wy = (x_ - X0) / 1000, (Y1 - y_) / 1000
        return any(f[0] <= wx <= f[2] and f[1] <= wy <= f[3] for f in frames_)
    fr_by = {t.code: frame(t) for t in TERR}
    def in_own_frame(k, code):
        f = fr_by.get(code)
        if not f:
            return False
        q_, r_ = k // 10000, k % 10000 - 5000
        x_, y_ = hex_center(q_, r_); wx, wy = (x_ - X0) / 1000, (Y1 - y_) / 1000
        return f[0] <= wx <= f[2] and f[1] <= wy <= f[3]

    def wx_of(k):
        q_, r_ = k // 10000, k % 10000 - 5000
        return (hex_center(q_, r_)[0] - X0) / 1000
    col_right = max(frame(t)[2] for t in TERR if t.place[0] == "column") + 25  # the Atlantic inset column, west of Brittany
    # metropolitan neighbours (Spain, Portugal, UK…) never enter the inset column; overseas neighbours
    # (Suriname, Brazil, Dominica…) only inside their own inset
    fk = [k for k, row in el[(el.elev > 3)].iterrows() if k not in kset
          and ((bool(row["dom"]) and in_own_frame(k, row["terr"])) or (not row["dom"] and not in_frames(k) and wx_of(k) > col_right))]
    fq = [int(k // 10000) for k in fk]; fr_ = [int(k % 10000 - 5000) for k in fk]
    from scipy.spatial import cKDTree as _T
    lt = _T(np.c_[hx.q + hx.r / 2, hx.r * SQ3 / 2])
    dist, _ = lt.query(np.c_[np.array(fq) + np.array(fr_) / 2, np.array(fr_) * SQ3 / 2])
    foreign = [[q, r, int(round(d))] for q, r, d in zip(fq, fr_, dist) if d <= 22]
    print("  foreign hexes:", len(foreign))
    lines = network_lines()
    jdump("lines.json", lines)
    meta = {
        "hex": {"w": HEX_W, "size": S, "x0": X0, "y1": Y1, "orientation": "pointy"},
        "national": {k_: clean(v, 1) if not isinstance(v, (dict, str)) else v for k_, v in nat.items()},
        "counts": {"hexes": len(hx), "cities": len(cities), "communes": int(len(com)), "depts": len(depts), "wonders": len(wonders)},
        "na38": na_lab,
        "built": pd.Timestamp.now().strftime("%Y-%m-%d"),
        "foreign": foreign,
        "territories": geo_meta(),
        "epci": [epci_names[e] for e in epci_list],
    }
    jdump("meta.json", meta)
    jdump("cells.json", {"cells": cells, "lenses": lenses})
    jdump("cities.json", cities)
    jdump("wonders.json", wonders)
    jdump("depts.json", {"depts": depts, "regions": regions})
    jdump("borders.json", borders)


if __name__ == "__main__":
    main()
