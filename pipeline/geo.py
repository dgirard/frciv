"""Shared geography: metropolitan France plus the five overseas départements (DROM) as insets.

Every pipeline projects lon/lat with `TO_L93.transform(lon, lat)` and then rounds to the hex grid.
`TO_L93` here is a drop-in "pseudo Lambert-93": metropolitan points get real Lambert-93 coordinates;
points of a DROM are projected in that territory's own official UTM projection, scaled by `mag`, and
moved into an inset ("cartouche") in the Atlantic, west of Brittany. Because insets live in the same
coordinate frame, their hexes sit on the same lattice as the metropolitan ones and the whole renderer,
the neighbourhood logic and every aggregation keep working unchanged.

A DROM hex is therefore smaller in reality: its real width is 10 km / mag (see `TERRITORIES`).
"""
import math

import numpy as np
from pyproj import Transformer

X0, Y1 = 90_000.0, 7_140_000.0      # grid origin (top-left) in Lambert-93, shared with build.py
HEX_W_KM = 10.0                     # displayed hex width (flat to flat), km of the metropolitan frame

# code, name, region code, official projection, magnification, lon/lat bounding box, placement
# placement: ("column",) stacks the inset in the Atlantic column west of Brittany (the Americas side);
#            (x_left, y_top) puts it at that world-km position (Indian Ocean territories go to the
#            open Mediterranean between Cap Creus and Corsica).
TERRITORIES = [
    ("971", "Guadeloupe", "01", "EPSG:5490", 3.2, (-61.85, 15.82, -60.98, 16.53), ("column",)),
    ("972", "Martinique", "02", "EPSG:5490", 3.8, (-61.25, 14.38, -60.80, 14.89), ("column",)),
    ("973", "Guyane", "03", "EPSG:2972", 0.8, (-54.62, 2.10, -51.62, 5.78), ("column",)),
    ("974", "La Réunion", "04", "EPSG:2975", 3.0, (55.20, -21.40, 55.85, -20.86), ("row",)),
    ("976", "Mayotte", "06", "EPSG:4471", 4.0, (44.98, -13.02, 45.32, -12.63), ("row",)),
]
COLUMN_RIGHT_KM = -70.0             # right edge of the inset column (world km, metro Brittany starts at ~+55)
COLUMN_TOP_KM = 50.0
GAP_KM = 64.0
ROUTE_MARGIN_DEG = 0.35

_L93 = Transformer.from_crs("EPSG:4326", "EPSG:2154", always_xy=True)


class _Terr:
    def __init__(self, code, name, reg, crs, mag, bbox, place):
        self.code, self.name, self.reg, self.mag, self.bbox, self.place = code, name, reg, mag, bbox, place
        self.tr = Transformer.from_crs("EPSG:4326", crs, always_xy=True)
        lo = np.linspace(bbox[0], bbox[2], 25); la = np.linspace(bbox[1], bbox[3], 25)
        LO, LA = np.meshgrid(lo, la)
        x, y = self.tr.transform(LO.ravel(), LA.ravel())
        self.x0, self.x1, self.y0, self.y1 = x.min(), x.max(), y.min(), y.max()
        self.cx, self.cy = (self.x0 + self.x1) / 2, (self.y0 + self.y1) / 2
        self.w_km = (self.x1 - self.x0) / 1000 * mag   # displayed size
        self.h_km = (self.y1 - self.y0) / 1000 * mag

    def to_world(self, lon, lat):
        x, y = self.tr.transform(lon, lat)
        return self.ax + (x - self.cx) / 1000 * self.mag, self.ay + (self.cy - y) / 1000 * self.mag


TERR = [_Terr(*t) for t in TERRITORIES]
_y = COLUMN_TOP_KM
for t in TERR:
    if t.place[0] == "column":  # stack in the Atlantic column, right-aligned
        t.ax = COLUMN_RIGHT_KM - t.w_km / 2
        t.ay = _y + t.h_km / 2
        _y += t.h_km + GAP_KM
    elif t.place[0] != "row":   # explicit top-left corner
        t.ax = t.place[0] + t.w_km / 2
        t.ay = t.place[1] + t.h_km / 2
# "row" insets (Indian Ocean) sit side by side under the column, right-aligned with it
_row = [t for t in TERR if t.place[0] == "row"]
_x = COLUMN_RIGHT_KM
for t in reversed(_row):
    t.ax = _x - t.w_km / 2
    t.ay = _y + max(u.h_km for u in _row) / 2
    _x -= t.w_km + 110
TERR_BY_CODE = {t.code: t for t in TERR}


def frame(t, pad=14.0):
    """World-km rectangle of an inset (x0, y0, x1, y1)."""
    return (t.ax - t.w_km / 2 - pad, t.ay - t.h_km / 2 - pad, t.ax + t.w_km / 2 + pad, t.ay + t.h_km / 2 + pad)


def terr_of_lonlat(lon, lat):
    """Array of territory codes ('' for metropolitan France / elsewhere)."""
    lon = np.atleast_1d(np.asarray(lon, float)); lat = np.atleast_1d(np.asarray(lat, float))
    out = np.full(lon.shape, "", dtype=object)
    for t in TERR:
        m = (lon >= t.bbox[0]) & (lon <= t.bbox[2]) & (lat >= t.bbox[1]) & (lat <= t.bbox[3])
        out[m] = t.code
    return out


class PseudoL93:
    """Drop-in for pyproj's Transformer: .transform(lon, lat) -> (X, Y) in the metropolitan frame."""

    def transform(self, lon, lat):
        scalar = np.ndim(lon) == 0
        lon = np.atleast_1d(np.asarray(lon, float)); lat = np.atleast_1d(np.asarray(lat, float))
        X, Y = _L93.transform(lon, lat)
        X = np.array(X, float); Y = np.array(Y, float)
        for t in TERR:
            g = ROUTE_MARGIN_DEG  # route a little beyond the bbox so outlines and border tiles stay in their inset
            m = (lon >= t.bbox[0] - g) & (lon <= t.bbox[2] + g) & (lat >= t.bbox[1] - g) & (lat <= t.bbox[3] + g)
            if m.any():
                wx, wy = t.to_world(lon[m], lat[m])
                X[m] = X0 + np.asarray(wx) * 1000
                Y[m] = Y1 - np.asarray(wy) * 1000
        if scalar:
            return float(X[0]), float(Y[0])
        return X, Y


TO_L93 = PseudoL93()


def mag_of_world(wx, wy):
    """Magnification of the territory a world point belongs to (1 for metropolitan France)."""
    wx = np.atleast_1d(np.asarray(wx, float)); wy = np.atleast_1d(np.asarray(wy, float))
    out = np.ones(wx.shape)
    codes = np.full(wx.shape, "", dtype=object)
    for t in TERR:
        f = frame(t, pad=6)
        m = (wx >= f[0]) & (wx <= f[2]) & (wy >= f[1]) & (wy <= f[3])
        out[m] = t.mag; codes[m] = t.code
    return out, codes


def is_dom_dept(code):
    return str(code) in TERR_BY_CODE


def keep_dept(code):
    """True for metropolitan départements and the five DROM."""
    c = str(code)
    return (len(c) == 2 and c < "97") or c in TERR_BY_CODE


ELECTION_DEPT = {"ZA": "971", "ZB": "972", "ZC": "973", "ZD": "974", "ZM": "976"}


def meta():
    return [{"code": t.code, "name": t.name, "reg": t.reg, "mag": t.mag, "frame": [round(v, 1) for v in frame(t)],
             "hex_km": round(HEX_W_KM / t.mag, 2)} for t in TERR]


if __name__ == "__main__":
    for t in TERR:
        print(t.code, t.name, f"{t.w_km:.0f}x{t.h_km:.0f} km displayed, hex {HEX_W_KM / t.mag:.1f} km, center ({t.ax:.0f},{t.ay:.0f})", frame(t))
