// Loads the JSON produced by pipeline/build.py and builds lookup structures.
export const W = {};

const SQ3 = Math.sqrt(3);

// Data comes from data/<name>.json, or, in a self-contained build (sandboxed hubs without network),
// from data/<name>.js scripts that fill window.FRCIV_DATA before the app starts.
// (FRCIV_GZ holds the same files gzip-compressed in base64, unpacked by the browser: 4x lighter to download.)
export function getJSON(n) {
  const pre = globalThis.FRCIV_DATA?.[n];
  if (pre) return Promise.resolve(pre);
  const gz = globalThis.FRCIV_GZ?.[n];
  if (gz) {
    const bytes = Uint8Array.from(atob(gz), (c) => c.charCodeAt(0));
    return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
  }
  return fetch(`data/${n}.json`).then((r) => {
    if (!r.ok) throw new Error(`data/${n}.json: ${r.status}`);
    return r.json();
  });
}

export async function loadWorld() {
  const names = ["meta", "cells", "cities", "wonders", "depts", "borders", "communes", "elections", "extra", "extra_lenses", "catalog", "lines", "mailles"];
  const res = await Promise.all(names.map(getJSON));
  const [meta, cells, cities, wonders, depts, borders, communes, elections, extra, extraLenses, catalog, lines, mailles] = res;
  W.mailles = mailles;
  W.meta = meta;
  W.R = meta.hex.size / 1000; // hex circumradius in km (world units)
  W.c = cells.cells;
  W.lens = cells.lenses;
  W.n = W.c.q.length;
  W.cities = cities;
  W.wonders = wonders;
  W.depts = depts.depts;
  W.regions = depts.regions;
  W.borders = borders;
  W.nat = meta.national;
  W.terr = meta.territories || [];
  W.epci = meta.epci || [];
  // network polylines (world km) with bounding boxes for culling
  const prep = (arr) => arr.map((l) => {
    const p = Float32Array.from(l.p); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let k = 0; k < p.length; k += 2) { x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); y0 = Math.min(y0, p[k + 1]); y1 = Math.max(y1, p[k + 1]); }
    return { ...l, p, bb: [x0, y0, x1, y1] };
  });
  W.lines = { rivers: prep(lines.rivers || []), roads: prep(lines.roads || []), rail: prep(lines.rail || []), src: lines.src };
  W.terrByCode = new Map(W.terr.map((t) => [t.code, t]));
  W.communes = communes;
  Object.assign(W.lens, extraLenses);
  // generic indicator catalogue (pipeline/extra2.py)
  W.cat = catalog;
  for (const ind of catalog.indicators) W.lens[ind.id] = catalog.hex[ind.id];
  // Overseas insets: their hexes are small (2.5-15 km) so most hold no commune centre. For rates
  // (not totals), an empty overseas hex takes the value of the nearest populated hex of the same territory.
  W.domDonor = new Int32Array(W.n).fill(-1);
  const terr = W.c.terr || [];
  const donors = {};
  for (let i = 0; i < W.n; i++) if (terr[i] && W.lens.pop[i] > 0) (donors[terr[i]] ||= []).push(i);
  for (let i = 0; i < W.n; i++) {
    if (!terr[i] || W.lens.pop[i] > 0) continue;
    let best = -1, bd = Infinity;
    for (const j of donors[terr[i]] || []) { const d = (W.c.q[i] - W.c.q[j]) ** 2 + (W.c.r[i] - W.c.r[j]) ** 2 + (W.c.q[i] - W.c.q[j]) * (W.c.r[i] - W.c.r[j]); if (d < bd) { bd = d; best = j; } }
    W.domDonor[i] = best;
  }
  const COUNTS = new Set(["pop", "jobs", "gdp", "mh", "faith", "castle", "beds", "mw", "renew", "students", "museum", "rail", "qpv", "fest", "acc_n",
    ...catalog.indicators.filter((m) => m.sum).map((m) => m.id)]);
  for (const [id, vals] of Object.entries(W.lens)) if (!COUNTS.has(id) && Array.isArray(vals)) fillDom(vals);
  W.COUNTS = COUNTS;
  for (const d of depts.depts) d.cat = catalog.depts[d.code] || {};
  for (const c of communes) { c.cat = catalog.communes[c.code] || {}; c.flags = catalog.flags[c.code] || []; }
  W.xnat = extra.nat;
  for (const d of W.depts) Object.assign(d, extra.depts[d.code] || {});
  for (const c of communes) {
    const x = extra.communes[c.code] || {};
    Object.assign(c, x);
    c.qpv_list = Array.isArray(x.qpv) ? x.qpv : [];
    c.qpv = c.qpv_list.length;
  }
  W.el = elections;
  W.elById = new Map(elections.elections.map((e) => [e.id, e]));
  W.famById = new Map(elections.families.map((f) => [f.id, f]));
  W.communeByCode = new Map(communes.map((c) => [c.code, c]));

  // hex index
  W.idx = new Map();
  W.x = new Float32Array(W.n);
  W.y = new Float32Array(W.n);
  for (let i = 0; i < W.n; i++) {
    const q = W.c.q[i], r = W.c.r[i];
    W.idx.set(hk(q, r), i);
    const p = hexToWorld(q, r);
    W.x[i] = p.x; W.y[i] = p.y;
  }
  W.foreign = (meta.foreign || []).filter(([q, r]) => !W.idx.has(hk(q, r)));
  W.foreignSet = new Set(W.foreign.map(([q, r]) => hk(q, r)));
  // shallow water ring
  W.shallow = [];
  const seen = new Set();
  for (let i = 0; i < W.n; i++) {
    for (const [dq, dr] of NEIGH) {
      const q = W.c.q[i] + dq, r = W.c.r[i] + dr, k = hk(q, r);
      if (!W.idx.has(k) && !W.foreignSet.has(k) && !seen.has(k)) { seen.add(k); W.shallow.push([q, r]); }
    }
  }
  // second ring for nicer coasts
  const ring2 = [];
  for (const [q0, r0] of W.shallow) {
    for (const [dq, dr] of NEIGH) {
      const q = q0 + dq, r = r0 + dr, k = hk(q, r);
      if (!W.idx.has(k) && !W.foreignSet.has(k) && !seen.has(k)) { seen.add(k); ring2.push([q, r]); }
    }
  }
  W.shallow2 = ring2;

  W.cityById = new Map(cities.map((c) => [c.id, c]));
  W.deptByCode = new Map(W.depts.map((d) => [d.code, d]));
  W.regionByCode = new Map(W.regions.map((d) => [d.code, d]));
  cities.forEach((c, i) => {
    c.rank = i + 1;
    c.size = citySize(c.pop);
    const p = hexToWorld(c.q, c.r); c.x = p.x; c.y = p.y;
  });
  // hexes per city (territory)
  W.cityHexes = new Map();
  for (let i = 0; i < W.n; i++) {
    const a = W.c.aav[i];
    if (!a) continue;
    if (!W.cityHexes.has(a)) W.cityHexes.set(a, []);
    W.cityHexes.get(a).push(i);
  }
  communes.forEach((c, i) => {
    c.rank = i + 1;
    c.size = citySize(c.pop);

  });
  wonders.forEach((w, i) => {
    w.id = i;
    const p = hexToWorld(w.q, w.r); w.x = p.x; w.y = p.y;
    const hi = W.idx.get(hk(w.q, w.r));
    w.hex = hi ?? null;
    w.city = hi != null ? W.c.aav[hi] : null;
  });
  // department hexes
  W.deptHexes = new Map();
  for (let i = 0; i < W.n; i++) {
    const d = W.c.dep[i];
    if (!W.deptHexes.has(d)) W.deptHexes.set(d, []);
    W.deptHexes.get(d).push(i);
  }
  // bounds
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < W.n; i++) { x0 = Math.min(x0, W.x[i]); x1 = Math.max(x1, W.x[i]); y0 = Math.min(y0, W.y[i]); y1 = Math.max(y1, W.y[i]); }
  W.bounds = { x0: x0 - 20, y0: y0 - 20, x1: x1 + 20, y1: y1 + 20 };
  // borders to world coordinates
  const X0 = meta.hex.x0, Y1 = meta.hex.y1;
  for (const kind of ["dept", "region"]) {
    for (const b of borders[kind]) b.rings = b.rings.map((ring) => ring.map(([x, y]) => [(x - X0) / 1000, (Y1 - y) / 1000]));
  }
  return W;
}

export function fillDom(vals) {
  if (!W.domDonor) return vals;
  for (let i = 0; i < vals.length; i++) if (vals[i] == null && W.domDonor[i] >= 0) vals[i] = vals[W.domDonor[i]];
  return vals;
}

// ---- URL state -------------------------------------------------------------
// Inside a claude.ai artifact only a plain "#name" (letters, digits, hyphens) reaches the address bar,
// so there the whole state is packed into "#s-<hex>". The local site keeps the readable "#v=…&lens=…".
export const SHARE_BASE = document.querySelector('meta[name="frciv-share-base"]')?.content || null;
const toHex = (str) => Array.from(new TextEncoder().encode(str), (b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (h) => { try { return new TextDecoder().decode(new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)))); } catch { return ""; } };
export function hashParams() {
  let raw = location.hash.slice(1);
  if (raw.startsWith("s-")) raw = fromHex(raw.slice(2));
  return new URLSearchParams(raw);
}
export function encodeHash(query) {
  return SHARE_BASE ? "#s-" + toHex(query) : "#" + query;
}
export function shareUrl() {
  return SHARE_BASE ? SHARE_BASE + location.hash : location.href;
}
// Hubs that show the page in a frame without passing the link's "#…" to it (SFEIR Artifact Hub):
// the view travels as a short "view code" that the recipient pastes in "Ouvrir une vue".
export const VIEW_CODE_HOME = document.querySelector('meta[name="frciv-view-code"]')?.content ?? null;
export const USE_VIEW_CODE = VIEW_CODE_HOME !== null;
const b64u = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (c) => new TextDecoder().decode(Uint8Array.from(atob(c.replace(/-/g, "+").replace(/_/g, "/")), (x) => x.charCodeAt(0)));
export function viewCode() {
  const q = hashParams().toString().replace(/%3A/g, ":").replace(/%2C/g, ",");
  return q ? "frciv-" + b64u(q) : "";
}
// Accepts a view code, a full link with "#…", or a raw "v=…&lens=…" string; returns the query or null.
export function parseViewCode(text) {
  const t = String(text || "").trim();
  const m = t.match(/frciv-([A-Za-z0-9_-]+)/);
  try {
    const q = m ? unb64u(m[1]) : t.includes("#") ? t.slice(t.indexOf("#") + 1) : t;
    const p = new URLSearchParams(q.startsWith("s-") ? fromHex(q.slice(2)) : q);
    return ["v", "lens", "sel", "mission", "ouvert"].some((k) => p.has(k)) ? p.toString() : null;
  } catch { return null; }
}

export const NEIGH = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
export const hk = (q, r) => q * 10000 + r;

export function hexToWorld(q, r) {
  const R = W.R;
  return { x: R * SQ3 * (q + r / 2), y: R * 1.5 * r };
}

export function worldToHex(x, y) {
  const R = W.R;
  const qf = (SQ3 / 3 * x - y / 3) / R, rf = (2 / 3 * y) / R, sf = -qf - rf;
  let q = Math.round(qf), r = Math.round(rf); const s = Math.round(sf);
  const dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(s - sf);
  if (dq > dr && dq > ds) q = -r - s; else if (dr > ds) r = -q - s;
  return { q, r };
}

export function citySize(pop) {
  return Math.max(1, Math.round(4 * Math.log10(Math.max(pop || 1, 5000) / 5000)));
}

// ---- formatting ----------------------------------------------------------
const nf0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
export const fmt = {
  int: (v) => (v == null ? "—" : nf0.format(v)),
  d1: (v) => (v == null ? "—" : nf1.format(v)),
  pct: (v, d = 1) => (v == null || !isFinite(v) ? "—" : `${d ? nf1.format(v) : nf0.format(v)} %`),
  eur: (v) => (v == null ? "—" : `${nf0.format(v)} €`),
  big: (v) => {
    if (v == null || !isFinite(v)) return "—";
    const a = Math.abs(v);
    if (a >= 1e9) return `${nf1.format(v / 1e9)} Md`;
    if (a >= 1e6) return `${nf1.format(v / 1e6)} M`;
    if (a >= 1e4) return `${nf0.format(v / 1e3)} k`;
    return nf0.format(v);
  },
  meur: (v) => (v == null ? "—" : v >= 1000 ? `${nf1.format(v / 1000)} Md€` : `${nf0.format(v)} M€`),
  signed: (v, unit = " %") => (v == null || !isFinite(v) ? "—" : `${v > 0 ? "+" : ""}${nf1.format(v)}${unit}`),
};

export function pct(a, b) { return a != null && b ? (100 * a) / b : null; }

export const REGION_COLORS = {
  "11": "#3b63c9", "24": "#c99a3a", "27": "#9c3d58", "28": "#2e8b6a", "32": "#d0603c", "44": "#7b62b8",
  "52": "#3a9db3", "53": "#e8e2d0", "75": "#cf7b2e", "76": "#c23a3a", "84": "#4f8f3a", "93": "#d8b83c", "94": "#8b5a2b",
  "01": "#e05a9c", "02": "#2fb3a0", "03": "#6aa84f", "04": "#e6913a", "06": "#9b6fd6",
};
export const REGION_INK = { "53": "#1b1b1b", "93": "#1b1b1b", "24": "#1b1b1b" };

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
