// Canvas renderer: terrain hexes, coasts, borders, lenses, resources, wonders, city banners.
import { W, NEIGH, hk, REGION_COLORS, REGION_INK, hexToWorld } from "./data.js";
import { byId, prepareLens } from "./lenses.js";
import { units } from "./maille.js";

const SQ3 = Math.sqrt(3);
export const S = {
  cam: { x: 0, y: 0, s: 1 },
  lens: null,
  showRes: true, showYields: false, showWonders: true, showBorders: true, showNet: true,
  cityMode: "aav",     // "aav" (aires d'attraction) | "com" (communes >= 30 000 hab.)
  hover: -1,
  sel: null,           // {type:'hex'|'city'|'dept'|'wonder', id}
  banners: [],         // hit boxes from last frame
  wonderBoxes: [],
  dpr: 1, w: 0, h: 0,
};

export const TERRAIN = {
  plains: { c: [201, 180, 95], name: "Plaines" },
  grassland: { c: [124, 166, 72], name: "Prairies" },
  hills: { c: [150, 152, 88], name: "Collines" },
  mountain: { c: [128, 116, 100], name: "Montagnes" },
  snow: { c: [226, 234, 240], name: "Neiges éternelles" },
  marsh: { c: [96, 132, 104], name: "Marais" },
  lake: { c: [64, 124, 176], name: "Lac" },
};
export const FEATURE = { forest: "Forêt de feuillus", pine: "Forêt de conifères", urban: "Zone urbaine" };

export const RES = {
  wine: { e: "🍷", n: "Vignoble" }, olives: { e: "🫒", n: "Oliveraie" }, fruit: { e: "🍎", n: "Vergers" },
  wheat: { e: "🌾", n: "Blé (grandes cultures)" }, cattle: { e: "🐄", n: "Bétail (prairies)" }, stone: { e: "🪨", n: "Carrières" },
  salt: { e: "🧂", n: "Marais salants" }, timber: { e: "🪵", n: "Bois (conifères)" }, uranium: { e: "☢️", n: "Uranium (centrale nucléaire)" },
  hydro: { e: "💧", n: "Hydroélectricité" }, wind: { e: "🌬️", n: "Vent (éolien)" }, sun: { e: "☀️", n: "Soleil (photovoltaïque)" },
  oil: { e: "🛢️", n: "Centrale fossile" }, ski: { e: "⛷️", n: "Station de ski" }, fish: { e: "🐟", n: "Port de pêche/commerce" },
};

export const WONDER = {
  museum: { e: "🖼️", n: "Musée", p: 1 }, unesco: { e: "🏛️", n: "Patrimoine mondial UNESCO", p: 2 },
  npark: { e: "🏞️", n: "Parc national", p: 1 }, rpark: { e: "🍃", n: "Parc naturel régional", p: 3 },
  univ: { e: "🎓", n: "Université", p: 2 }, cathedral: { e: "⛪", n: "Cathédrale", p: 3 },
  nuclear: { e: "⚛️", n: "Centrale nucléaire", p: 2 }, dam: { e: "💧", n: "Barrage", p: 2 }, thermal: { e: "🏭", n: "Centrale thermique", p: 3 },
  windfarm: { e: "🌬️", n: "Parc éolien", p: 3 }, solarfarm: { e: "☀️", n: "Centrale solaire", p: 3 }, plant: { e: "⚡", n: "Centrale", p: 3 },
  airport: { e: "✈️", n: "Aéroport", p: 2 }, station: { e: "🚉", n: "Grande gare", p: 2 }, port: { e: "⚓", n: "Grand port maritime", p: 1 },
  base: { e: "🛡️", n: "Base militaire", p: 4 }, ski: { e: "⛷️", n: "Station de ski", p: 9 },
};

export const YIELD = {
  food: { e: "🌾", c: "#7fc35a", n: "Nourriture" }, prod: { e: "⚙️", c: "#e0883a", n: "Production" },
  gold: { e: "🪙", c: "#f2c94c", n: "Or" }, sci: { e: "🔬", c: "#5ab0f0", n: "Science" },
  cult: { e: "🎭", c: "#c07be0", n: "Culture" }, faith: { e: "⛪", c: "#e8e2d0", n: "Foi" },
};

let canvas, ctx, terrainCol, edges, coastEdges, frontierEdges;
let mini, mctx, miniBase;

function rnd(i, k = 0) {
  let x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function initRender(cv, mcv) {
  canvas = cv; ctx = cv.getContext("2d");
  mini = mcv; mctx = mcv.getContext("2d");
  // per-hex terrain colours with gentle variation
  terrainCol = new Array(W.n);
  const forest = W.lens.forest, farm = W.lens.farm, vine = W.lens.vine, elev = W.lens.elev;
  for (let i = 0; i < W.n; i++) {
    const t = W.c.terrain[i], f = W.c.feature[i];
    let [r, g, b] = TERRAIN[t]?.c ?? [150, 150, 120];
    if (t === "hills" || t === "mountain") {
      // tint by land cover underneath
      const fr = (forest[i] ?? 0) / 100, fa = (farm[i] ?? 0) / 100;
      r = r * (1 - fa * 0.25) + 190 * fa * 0.25; g = g * (1 - fa * 0.25) + 175 * fa * 0.25; b = b * (1 - fa * 0.25) + 90 * fa * 0.25;
      if (fr > 0.3) { r = r * 0.8 + 60 * 0.2; g = g * 0.8 + 100 * 0.2; b = b * 0.8 + 50 * 0.2; }
    }
    if (f === "forest") { r = r * 0.45 + 52 * 0.55; g = g * 0.45 + 104 * 0.55; b = b * 0.45 + 46 * 0.55; }
    if (f === "pine") { r = r * 0.4 + 36 * 0.6; g = g * 0.4 + 82 * 0.6; b = b * 0.4 + 56 * 0.6; }
    if (f === "urban") { r = r * 0.35 + 150 * 0.65; g = g * 0.35 + 138 * 0.65; b = b * 0.35 + 128 * 0.65; }
    if ((vine[i] ?? 0) > 20 && !f) { r = r * 0.85 + 150 * 0.15; g = g * 0.85 + 90 * 0.15; b = b * 0.85 + 110 * 0.15; }
    const e = elev[i] ?? 0;
    const shade = 1 + (rnd(i) - 0.5) * 0.08 - Math.min(e, 2500) / 2500 * 0.06;
    terrainCol[i] = `rgb(${Math.round(r * shade)},${Math.round(g * shade)},${Math.round(b * shade)})`;
  }
  // territory edges (between different AAV / null) and coast edges
  edges = []; coastEdges = []; frontierEdges = [];
  for (let i = 0; i < W.n; i++) {
    const q = W.c.q[i], r = W.c.r[i];
    for (let d = 0; d < 6; d++) {
      const [dq, dr] = NEIGH[d];
      const j = W.idx.get(hk(q + dq, r + dr));
      if (j == null) { (W.foreignSet.has(hk(q + dq, r + dr)) ? frontierEdges : coastEdges).push(edgeOf(i, q + dq, r + dr)); continue; }
      if (j < i) continue;
      if (W.c.aav[i] !== W.c.aav[j]) edges.push({ i, j, seg: edgeOf(i, q + dq, r + dr) });
    }
  }
  buildMini();
}

function edgeOf(i, q2, r2) {
  const ax = W.x[i], ay = W.y[i];
  const b = hexToWorld(q2, r2);
  const mx = (ax + b.x) / 2, my = (ay + b.y) / 2;
  const dx = b.x - ax, dy = b.y - ay, L = Math.hypot(dx, dy);
  const px = -dy / L * W.R / 2, py = dx / L * W.R / 2;
  return [mx - px, my - py, mx + px, my + py];
}

export function resize() {
  S.dpr = Math.min(window.devicePixelRatio || 1, 2);
  S.w = window.innerWidth; S.h = window.innerHeight;
  canvas.width = S.w * S.dpr; canvas.height = S.h * S.dpr;
  canvas.style.width = S.w + "px"; canvas.style.height = S.h + "px";
}

export const toScreen = (x, y) => [(x - S.cam.x) * S.cam.s + S.w / 2, (y - S.cam.y) * S.cam.s + S.h / 2];
export const toWorld = (sx, sy) => [(sx - S.w / 2) / S.cam.s + S.cam.x, (sy - S.h / 2) / S.cam.s + S.cam.y];

function hexPath(c, sx, sy, R) {
  for (let k = 0; k < 6; k++) {
    const a = Math.PI / 180 * (60 * k - 30);
    const x = sx + R * Math.cos(a), y = sy + R * Math.sin(a);
    if (k) c.lineTo(x, y); else c.moveTo(x, y);
  }
  c.closePath();
}

function cityColor(id) {
  const c = W.cityById.get(id);
  if (!c) return "#555";
  const base = REGION_COLORS[c.reg] || "#888";
  return base;
}

let territoryCol = null;
function territoryColors() {
  if (territoryCol) return territoryCol;
  territoryCol = new Array(W.n);
  for (let i = 0; i < W.n; i++) {
    const a = W.c.aav[i];
    if (!a) { territoryCol[i] = "#3a3f3a"; continue; }
    const h = (parseInt(a, 10) * 137.508) % 360;
    const c = W.cityById.get(a);
    const big = c && c.pop > 200000;
    territoryCol[i] = `hsl(${h},${big ? 55 : 42}%,${big ? 52 : 44}%)`;
  }
  return territoryCol;
}

export function draw() {
  const c = ctx, s = S.cam.s, R = W.R * s;
  c.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
  // sea
  c.fillStyle = "#17324f"; c.fillRect(0, 0, S.w, S.h);
  drawWaves(c, R);
  drawFrames(c, false);
  const [wx0, wy0] = toWorld(-R * 2, -R * 2), [wx1, wy1] = toWorld(S.w + R * 2, S.h + R * 2);
  const vis = (x, y) => x > wx0 && x < wx1 && y > wy0 && y < wy1;
  const RR = R + 0.6;
  // shallow water rings
  c.fillStyle = "#1e4467";
  c.beginPath();
  for (const [q, r] of W.shallow2) { const p = hexToWorld(q, r); if (vis(p.x, p.y)) { const [sx, sy] = toScreen(p.x, p.y); hexPath(c, sx, sy, RR); } }
  c.fill();
  c.fillStyle = "#2a5d86";
  c.beginPath();
  for (const [q, r] of W.shallow) { const p = hexToWorld(q, r); if (vis(p.x, p.y)) { const [sx, sy] = toScreen(p.x, p.y); hexPath(c, sx, sy, RR); } }
  c.fill();

  // foreign lands (fog)
  for (let band = 0; band < 4; band++) {
    c.fillStyle = ["#334155", "#2f3b4d", "#2b3748", "#283444"][band];
    c.beginPath();
    for (const [q, r, d] of W.foreign) {
      if (Math.min(3, Math.floor(d / 6)) !== band) continue;
      const p = hexToWorld(q, r); if (vis(p.x, p.y)) { const [sx, sy] = toScreen(p.x, p.y); hexPath(c, sx, sy, RR); }
    }
    c.fill();
  }
  if (R >= 8) {
    c.strokeStyle = "rgba(0,0,0,.18)"; c.lineWidth = 1; c.beginPath();
    for (const [q, r] of W.foreign) { const p = hexToWorld(q, r); if (vis(p.x, p.y)) { const [sx, sy] = toScreen(p.x, p.y); hexPath(c, sx, sy, R); } }
    c.stroke();
  }
  // land
  const L = S.lens ? prepareLens(S.lens) : null;
  let colors = terrainCol;
  if (L) {
    if (L.id === "territory") colors = territoryColors();
    else if (L.id === "regions") colors = W.c.reg.map((r) => REGION_COLORS[r] || "#555");
    else colors = L.colors;
  }
  for (let i = 0; i < W.n; i++) {
    const x = W.x[i], y = W.y[i];
    if (!vis(x, y)) continue;
    const [sx, sy] = toScreen(x, y);
    c.beginPath(); hexPath(c, sx, sy, RR);
    c.fillStyle = colors[i] ?? "#2b3036";
    c.fill();
  }
  // terrain decoration
  if (R >= 9 && !L) decorate(c, R, vis);
  // boundaries of the aggregation units (EPCI, arrondissements, départements, régions)
  if (L?.level) drawUnitEdges(c, R, vis, L.level);
  // grid
  if (R >= 14) {
    c.strokeStyle = L?.level ? "rgba(0,0,0,.1)" : L ? "rgba(0,0,0,.25)" : "rgba(30,25,10,.18)"; c.lineWidth = 1;
    c.beginPath();
    for (let i = 0; i < W.n; i++) { if (!vis(W.x[i], W.y[i])) continue; const [sx, sy] = toScreen(W.x[i], W.y[i]); hexPath(c, sx, sy, R); }
    c.stroke();
  }
  // coast
  c.strokeStyle = L ? "rgba(255,255,255,.35)" : "#e4d6a4"; c.lineWidth = Math.max(1, Math.min(3, R / 6)); c.lineCap = "round";
  c.beginPath();
  for (const [x0, y0, x1, y1] of coastEdges) {
    if (!vis(x0, y0)) continue;
    const [a, b] = toScreen(x0, y0), [d, e] = toScreen(x1, y1); c.moveTo(a, b); c.lineTo(d, e);
  }
  c.stroke();

  // national frontier
  c.strokeStyle = "rgba(248,250,252,.75)"; c.lineWidth = Math.max(1, Math.min(2.2, R / 7)); c.setLineDash([5, 4]);
  c.beginPath();
  for (const [x0, y0, x1, y1] of frontierEdges) {
    if (!vis(x0, y0)) continue;
    const [a, b] = toScreen(x0, y0), [d, e] = toScreen(x1, y1); c.moveTo(a, b); c.lineTo(d, e);
  }
  c.stroke();
  if (S.showNet) drawNetworks(c, R, L);
  c.setLineDash([]);
  if (S.showBorders) drawBorders(c, R, vis);
  const dataLens = L && !L.cat;
  if (S.showRes && R >= 13 && !dataLens) drawResources(c, R, vis, L);
  if (S.showYields && R >= 22) drawYields(c, R, vis);
  drawHighlight(c, R, vis, L);
  S.wonderBoxes = [];
  if (S.showWonders && !dataLens) drawWonders(c, R, vis);
  drawFrames(c, true);
  drawBanners(c, R, L);
  S.pinBoxes = [];
  if (L && !L.cat && L.iMax >= 0) drawPins(c, R, L);
  drawMini();
}

// Rivers (IGN BD CARTO), motorways & national roads (BD CARTO), railways (Natural Earth)
function polyline(c, l, [wx0, wy0, wx1, wy1]) {
  const b = l.bb; if (b[2] < wx0 || b[0] > wx1 || b[3] < wy0 || b[1] > wy1) return false;
  const p = l.p;
  let [x, y] = toScreen(p[0], p[1]); c.moveTo(x, y);
  for (let k = 2; k < p.length; k += 2) { [x, y] = toScreen(p[k], p[k + 1]); c.lineTo(x, y); }
  return true;
}
function drawNetworks(c, R, L) {
  if (!W.lines) return;
  const vb = [...toWorld(-20, -20), ...toWorld(S.w + 20, S.h + 20)];
  const dim = L ? 0.55 : 1;
  c.lineCap = "round"; c.lineJoin = "round";
  // rivers: big ones always, the others from medium zoom
  for (const big of [false, true]) {
    if (!big && R < 6) continue;
    c.beginPath();
    for (const l of W.lines.rivers) if ((l.r <= 2) === big) polyline(c, l, vb);
    c.strokeStyle = L ? `rgba(120,190,255,${0.5 * dim})` : big ? "rgba(37,99,235,.75)" : "rgba(59,130,246,.6)";
    c.lineWidth = big ? Math.max(1.2, Math.min(4, R / 4)) : Math.max(0.8, Math.min(2.4, R / 6));
    c.stroke();
  }
  if (R >= 6.5 && !(L && !L.cat)) {
    // railways: dark line, with ties when zoomed in
    c.beginPath(); for (const l of W.lines.rail) polyline(c, l, vb);
    c.strokeStyle = `rgba(55,45,40,${0.75 * dim})`; c.lineWidth = Math.max(1, Math.min(2.4, R / 8)); c.stroke();
    if (R >= 10) { c.setLineDash([1.5, 5]); c.lineWidth = Math.min(7, R / 3); c.strokeStyle = `rgba(55,45,40,${0.55 * dim})`; c.stroke(); c.setLineDash([]); }
    // roads: national roads thin, motorways cased
    for (const cls of [1, 0]) {
      c.beginPath(); for (const l of W.lines.roads) if (l.c === cls) polyline(c, l, vb);
      const w = cls === 0 ? Math.max(1.6, Math.min(5, R / 3.5)) : Math.max(1, Math.min(3, R / 6));
      if (cls === 0) { c.strokeStyle = `rgba(70,50,30,${0.6 * dim})`; c.lineWidth = w + 2; c.stroke(); }
      c.strokeStyle = cls === 0 ? `rgba(236,214,160,${dim})` : `rgba(228,205,150,${0.85 * dim})`; c.lineWidth = w; c.stroke();
    }
  }
}

// Overseas insets ("cartouches"): a framed box with the territory name and its real hex size.
function drawFrames(c, labels) {
  for (const t of W.terr || []) {
    const [x0, y0, x1, y1] = t.frame;
    const [a, b] = toScreen(x0, y0), [d, e] = toScreen(x1, y1);
    if (d < 0 || a > S.w || e < 0 || b > S.h) continue;
    if (!labels) {
      const g = c.createLinearGradient(a, b, a, e);
      g.addColorStop(0, "rgba(16,92,120,.55)"); g.addColorStop(1, "rgba(10,56,86,.55)");
      c.fillStyle = "#162b44"; c.fillRect(a, b, d - a, e - b);
      c.strokeStyle = "rgba(212,175,55,.55)"; c.lineWidth = 1; c.strokeRect(a + .5, b + .5, d - a - 1, e - b - 1);
      c.strokeStyle = "rgba(138,109,47,.5)"; c.strokeRect(a + 3.5, b + 3.5, d - a - 7, e - b - 7);
    } else {
      // small-caps serif title just above the frame's top edge (details are in the tooltip and the panel)
      const fs = Math.max(10, Math.min(14, (d - a) / 13));
      c.font = `600 ${fs}px "Cinzel","Trajan Pro",Georgia,serif`; c.textAlign = "left"; c.textBaseline = "bottom";
      c.fillStyle = "rgba(226,232,240,.92)"; c.fillText(t.name.toUpperCase(), a + 2, b - 3);
      // graphic scale bar: 10 km
      const km = 10 * t.mag, px = km * S.cam.s;
      if (px > 12 && px < (d - a) * 0.6) {
        c.strokeStyle = "rgba(226,232,240,.7)"; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(d - 10 - px, e - 10); c.lineTo(d - 10, e - 10); c.moveTo(d - 10 - px, e - 13); c.lineTo(d - 10 - px, e - 7); c.moveTo(d - 10, e - 13); c.lineTo(d - 10, e - 7); c.stroke();
        c.font = `10px system-ui,sans-serif`; c.textAlign = "right"; c.fillStyle = "rgba(226,232,240,.8)"; c.fillText("10 km", d - 10, e - 13);
      }
    }
  }
}

function drawWaves(c, R) {
  if (R < 6) return;
  c.strokeStyle = "rgba(255,255,255,.05)"; c.lineWidth = 1;
  const step = 60;
  const ox = ((-S.cam.x * S.cam.s) % step + step) % step, oy = ((-S.cam.y * S.cam.s) % step + step) % step;
  c.beginPath();
  for (let y = oy - step; y < S.h + step; y += step) {
    for (let x = ox - step; x < S.w + step; x += step) {
      const xx = x + ((y / step) % 2) * step / 2;
      c.moveTo(xx, y); c.quadraticCurveTo(xx + 6, y - 4, xx + 12, y); c.quadraticCurveTo(xx + 18, y + 4, xx + 24, y);
    }
  }
  c.stroke();
}

function decorate(c, R, vis) {
  for (let i = 0; i < W.n; i++) {
    const x = W.x[i], y = W.y[i];
    if (!vis(x, y)) continue;
    const [sx, sy] = toScreen(x, y);
    const t = W.c.terrain[i], f = W.c.feature[i];
    if (t === "mountain" || t === "snow") {
      const n = R > 22 ? 3 : 2;
      for (let k = 0; k < n; k++) {
        const ox = (k - (n - 1) / 2) * R * 0.48 + (rnd(i, k) - 0.5) * R * 0.15;
        const oy = (k % 2 ? R * 0.18 : -R * 0.05);
        const h = R * (0.62 + rnd(i, k + 3) * 0.25), w = R * 0.42;
        const bx = sx + ox, by = sy + oy + h * 0.45;
        c.beginPath(); c.moveTo(bx - w, by); c.lineTo(bx, by - h); c.lineTo(bx + w, by); c.closePath();
        c.fillStyle = t === "snow" ? "#c9d3dc" : "#7a6e60"; c.fill();
        c.beginPath(); c.moveTo(bx, by - h); c.lineTo(bx + w, by); c.lineTo(bx + w * 0.15, by); c.closePath();
        c.fillStyle = "rgba(0,0,0,.22)"; c.fill();
        c.beginPath(); c.moveTo(bx - w * 0.32, by - h * 0.68); c.lineTo(bx, by - h); c.lineTo(bx + w * 0.32, by - h * 0.68);
        c.lineTo(bx + w * 0.1, by - h * 0.6); c.lineTo(bx - w * 0.08, by - h * 0.72); c.closePath();
        c.fillStyle = "#f4f6f8"; c.fill();
      }
    } else if (t === "hills") {
      c.strokeStyle = "rgba(50,40,20,.45)"; c.lineWidth = Math.max(1, R / 12);
      for (let k = 0; k < 2; k++) {
        const ox = (k ? 0.3 : -0.28) * R, oy = (k ? 0.2 : -0.12) * R;
        c.beginPath(); c.arc(sx + ox, sy + oy + R * 0.22, R * 0.32, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
      }
    } else if (t === "marsh") {
      c.strokeStyle = "rgba(40,70,60,.7)"; c.lineWidth = 1;
      c.beginPath();
      for (let k = 0; k < 5; k++) { const ox = (rnd(i, k) - 0.5) * R * 1.1, oy = (rnd(i, k + 9) - 0.5) * R * 0.9; c.moveTo(sx + ox, sy + oy); c.lineTo(sx + ox + R * 0.05, sy + oy - R * 0.25); }
      c.stroke();
    }
    if (f === "forest" || f === "pine") {
      const n = R > 20 ? 5 : 3;
      for (let k = 0; k < n; k++) {
        const ox = (rnd(i, k + 20) - 0.5) * R * 1.1, oy = (rnd(i, k + 30) - 0.5) * R * 0.9;
        const tx = sx + ox, ty = sy + oy, h = R * 0.32;
        if (f === "pine") {
          c.beginPath(); c.moveTo(tx, ty - h); c.lineTo(tx + h * 0.45, ty + h * 0.35); c.lineTo(tx - h * 0.45, ty + h * 0.35); c.closePath();
          c.fillStyle = "#1f4a2c"; c.fill();
        } else {
          c.beginPath(); c.arc(tx, ty, h * 0.42, 0, Math.PI * 2); c.fillStyle = "#2e5e26"; c.fill();
          c.beginPath(); c.arc(tx - h * 0.12, ty - h * 0.12, h * 0.2, 0, Math.PI * 2); c.fillStyle = "rgba(160,200,100,.25)"; c.fill();
        }
      }
    } else if (f === "urban" && R >= 12) {
      c.fillStyle = "rgba(70,60,55,.55)";
      for (let k = 0; k < 6; k++) {
        const ox = (rnd(i, k + 40) - 0.5) * R * 1.0, oy = (rnd(i, k + 50) - 0.5) * R * 0.8, w = R * (0.12 + rnd(i, k) * 0.12);
        c.fillRect(sx + ox, sy + oy, w, w * (1 + rnd(i, k + 2)));
      }
    }
  }
}

function drawBorders(c, R, vis) {
  // city territories at closer zoom
  if (R >= 7) {
    c.lineWidth = Math.max(1, Math.min(2.2, R / 14));
    c.lineCap = "round";
    const alpha = Math.min(0.55, (R - 7) / 10);
    for (const e of edges) {
      const [x0, y0, x1, y1] = e.seg;
      if (!vis(x0, y0)) continue;
      const a = W.c.aav[e.i], b = W.c.aav[e.j];
      const [p, q] = toScreen(x0, y0), [r, s] = toScreen(x1, y1);
      // draw each side's colour slightly offset inwards
      const dx = W.x[e.i] - W.x[e.j], dy = W.y[e.i] - W.y[e.j], L = Math.hypot(dx, dy);
      const off = c.lineWidth * 0.55;
      const ox = dx / L * off, oy = dy / L * off;
      if (a) { c.strokeStyle = withAlpha(cityColor(a), alpha); c.beginPath(); c.moveTo(p + ox, q + oy); c.lineTo(r + ox, s + oy); c.stroke(); }
      if (b) { c.strokeStyle = withAlpha(cityColor(b), alpha); c.beginPath(); c.moveTo(p - ox, q - oy); c.lineTo(r - ox, s - oy); c.stroke(); }
    }
  }
  // départements
  c.setLineDash([4, 4]);
  c.strokeStyle = "rgba(20,15,5,.45)"; c.lineWidth = 1;
  c.beginPath();
  for (const d of W.borders.dept) for (const ring of d.rings) ringPath(c, ring);
  c.stroke();
  c.setLineDash([]);
  // régions
  c.strokeStyle = "rgba(240,216,150,.55)"; c.lineWidth = R < 6 ? 1.5 : 2.2;
  c.beginPath();
  for (const d of W.borders.region) for (const ring of d.rings) ringPath(c, ring);
  c.stroke();
}

function ringPath(c, ring) {
  for (let k = 0; k < ring.length; k++) {
    const [x, y] = toScreen(ring[k][0], ring[k][1]);
    if (k) c.lineTo(x, y); else c.moveTo(x, y);
  }
  c.closePath();
}

function withAlpha(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function drawResources(c, R, vis, L) {
  const fs = Math.min(22, R * 0.5);
  c.font = `${fs}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  c.textAlign = "center"; c.textBaseline = "middle";
  c.globalAlpha = L ? 0.55 : 1;
  for (let i = 0; i < W.n; i++) {
    const res = W.c.res[i];
    if (!res.length || !vis(W.x[i], W.y[i])) continue;
    const [sx, sy] = toScreen(W.x[i], W.y[i]);
    const n = Math.min(res.length, R > 30 ? 3 : 1);
    for (let k = 0; k < n; k++) {
      const x = sx + (k - (n - 1) / 2) * fs * 1.15, y = sy + R * 0.45;
      c.beginPath(); c.arc(x, y, fs * 0.62, 0, Math.PI * 2); c.fillStyle = "rgba(15,22,30,.55)"; c.fill();
      c.fillText(RES[res[k]]?.e ?? "•", x, y + 1);
    }
  }
  c.globalAlpha = 1;
}

function drawYields(c, R, vis) {
  const keys = ["food", "prod", "gold", "sci", "cult", "faith"];
  const pr = Math.max(3, R * 0.11);
  c.font = `bold ${Math.round(pr * 1.5)}px system-ui,sans-serif`;
  c.textAlign = "center"; c.textBaseline = "middle";
  for (let i = 0; i < W.n; i++) {
    if (!vis(W.x[i], W.y[i])) continue;
    const [sx, sy] = toScreen(W.x[i], W.y[i]);
    const ys = keys.map((k) => [k, W.c["y_" + k][i]]).filter(([, v]) => v > 0);
    if (!ys.length) continue;
    const total = ys.length;
    ys.forEach(([k, v], j) => {
      const x = sx + (j - (total - 1) / 2) * pr * 2.6, y = sy - R * 0.35;
      c.beginPath(); c.arc(x, y, pr * 1.15, 0, Math.PI * 2); c.fillStyle = YIELD[k].c; c.fill();
      c.lineWidth = 1; c.strokeStyle = "rgba(0,0,0,.6)"; c.stroke();
      c.fillStyle = "#111"; c.fillText(String(v), x, y + 0.5);
    });
  }
}

const unitEdgeCache = {};
function unitEdgesOf(level) {
  if (unitEdgeCache[level]) return unitEdgeCache[level];
  const { gi } = units(level), out = [];
  for (let i = 0; i < W.n; i++) {
    const q = W.c.q[i], r = W.c.r[i];
    for (const [dq, dr] of NEIGH) {
      const j = W.idx.get(hk(q + dq, r + dr));
      if (j == null || j < i || gi[i] === gi[j]) continue;
      out.push(edgeOf(i, q + dq, r + dr));
    }
  }
  return (unitEdgeCache[level] = out);
}
function drawUnitEdges(c, R, vis, level) {
  const fine = level === "epci" || level === "arr";
  c.strokeStyle = fine ? "rgba(10,14,20,.55)" : "rgba(10,14,20,.8)";
  c.lineWidth = fine ? Math.max(0.8, Math.min(1.6, R / 9)) : Math.max(1.2, Math.min(2.6, R / 6));
  c.lineCap = "round"; c.beginPath();
  for (const [x0, y0, x1, y1] of unitEdgesOf(level)) {
    if (!vis(x0, y0)) continue;
    const [a, b] = toScreen(x0, y0), [d, e] = toScreen(x1, y1); c.moveTo(a, b); c.lineTo(d, e);
  }
  c.stroke();
}

function drawHighlight(c, R, vis, L) {
  const sel = S.sel;
  // aggregated lens: outline the unit under the cursor, and the one holding the selected hex
  if (L?.level) {
    const U = L.units;
    // dark casing under a light line, readable on the light and on the dark colours of the ramp
    const ring = (i, col, lw) => { const set = new Set(U.list[U.gi[i]].hexes); outlineSet(c, set, "rgba(8,12,20,.9)", lw + 2.5); outlineSet(c, set, col, lw); };
    if (sel?.type === "hex" && U.gi[sel.id] >= 0) ring(sel.id, "#f6dc8c", Math.max(2, Math.min(3.5, R / 4)));
    if (S.hover >= 0 && U.gi[S.hover] >= 0) ring(S.hover, "#ffffff", Math.max(1.8, Math.min(3, R / 5)));
  }
  if (sel?.type === "city") {
    const hs = W.cityHexes.get(sel.id) || [];
    c.fillStyle = "rgba(255,235,170,.16)";
    c.beginPath();
    for (const i of hs) { const [sx, sy] = toScreen(W.x[i], W.y[i]); hexPath(c, sx, sy, R); }
    c.fill();
    outlineSet(c, new Set(hs), "#f6dc8c", Math.max(2, R / 5));
  } else if (sel?.type === "dept") {
    const hs = W.deptHexes.get(sel.id) || [];
    c.fillStyle = "rgba(170,210,255,.12)";
    c.beginPath();
    for (const i of hs) { const [sx, sy] = toScreen(W.x[i], W.y[i]); hexPath(c, sx, sy, R); }
    c.fill();
    const b = W.borders.dept.find((d) => d.code === sel.id);
    if (b) { c.strokeStyle = "#bfe0ff"; c.lineWidth = 2.5; c.beginPath(); for (const ring of b.rings) ringPath(c, ring); c.stroke(); }
  } else if (sel?.type === "hex" || sel?.type === "wonder") {
    const i = sel.type === "hex" ? sel.id : W.wonders[sel.id].hex;
    if (i != null) { const [sx, sy] = toScreen(W.x[i], W.y[i]); c.beginPath(); hexPath(c, sx, sy, R); c.strokeStyle = "#fff"; c.lineWidth = 2.5; c.stroke(); }
  }
  if (sel?.type === "commune") {
    const cm = W.communeByCode.get(sel.id);
    if (cm) { const [sx, sy] = toScreen(cm.x, cm.y); c.beginPath(); c.arc(sx, sy, Math.max(9, R * 0.6), 0, Math.PI * 2); c.strokeStyle = "#f6dc8c"; c.lineWidth = 3; c.stroke(); }
  }
  if (S.hover >= 0 && R >= 5) {
    const [sx, sy] = toScreen(W.x[S.hover], W.y[S.hover]);
    c.beginPath(); hexPath(c, sx, sy, R); c.strokeStyle = "rgba(255,255,255,.7)"; c.lineWidth = 1.5; c.stroke();
  }
}

function outlineSet(c, set, color, lw) {
  c.strokeStyle = color; c.lineWidth = lw; c.lineCap = "round";
  c.beginPath();
  for (const i of set) {
    const q = W.c.q[i], r = W.c.r[i];
    for (const [dq, dr] of NEIGH) {
      const j = W.idx.get(hk(q + dq, r + dr));
      if (j != null && set.has(j)) continue;
      const [x0, y0, x1, y1] = edgeOf(i, q + dq, r + dr);
      const [a, b] = toScreen(x0, y0), [d, e] = toScreen(x1, y1);
      c.moveTo(a, b); c.lineTo(d, e);
    }
  }
  c.stroke();
}

function drawWonders(c, R, vis) {
  const maxP = R < 4 ? 1 : R < 8 ? 1 : R < 14 ? 2 : R < 24 ? 3 : 5;
  const fs = Math.max(12, Math.min(26, R * 0.62));
  c.font = `${fs}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  c.textAlign = "center"; c.textBaseline = "middle";
  const occupied = new Set();
  const list = W.wonders.filter((w) => {
    const p = WONDER[w.kind]?.p ?? 5;
    if (w.kind === "museum" && R < 8 && (w.value || 0) < 1.5e6) return false;
    if (w.kind === "airport" && !w.big && R < 14) return false;
    return p <= maxP && vis(w.x, w.y);
  });
  for (const w of list) {
    // spread several wonders on the same hex
    const k = hk(w.q, w.r);
    let n = 0; while (occupied.has(k * 10 + n)) n++;
    occupied.add(k * 10 + n);
    if (n > 3) continue;
    const [sx0, sy0] = toScreen(w.x, w.y);
    const ang = n * 2.1 + 0.6;
    const sx = sx0 + (n ? Math.cos(ang) * R * 0.5 : 0), sy = sy0 + (n ? Math.sin(ang) * R * 0.5 : -R * 0.05);
    const rad = fs * 0.72;
    c.beginPath(); c.arc(sx, sy, rad, 0, Math.PI * 2);
    c.fillStyle = "rgba(14,20,28,.82)"; c.fill();
    c.lineWidth = 1.6; c.strokeStyle = w.kind === "unesco" || w.kind === "museum" ? "#e9c977" : "rgba(220,220,220,.7)"; c.stroke();
    c.fillText(WONDER[w.kind]?.e ?? "★", sx, sy + 1);
    S.wonderBoxes.push({ x: sx - rad, y: sy - rad, w: rad * 2, h: rad * 2, id: w.id });
  }
}

function minPopFor(R) {
  if (R < 3.2) return 400000;
  if (R < 5) return 150000;
  if (R < 8) return 60000;
  if (R < 13) return 25000;
  if (R < 20) return 10000;
  return 0;
}

function drawPins(c, R, L) {
  const pins = [[L.iMax, "🥇", "Record haut", "#f6dc8c"], [L.iMin, "🧊", "Record bas", "#bfe0ff"]];
  for (const [i, e, lab, col] of pins) {
    if (i < 0 || (i === L.iMin && L.iMin === L.iMax)) continue;
    const [sx, sy] = toScreen(W.x[i], W.y[i]);
    if (sx < -40 || sx > S.w + 40 || sy < -40 || sy > S.h + 40) continue;
    const y = sy - Math.max(14, R * 0.9);
    c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx - 6, y + 8); c.lineTo(sx + 6, y + 8); c.closePath(); c.fillStyle = col; c.fill();
    c.beginPath(); c.arc(sx, y, 15, 0, Math.PI * 2); c.fillStyle = "rgba(12,18,26,.92)"; c.fill(); c.lineWidth = 2.5; c.strokeStyle = col; c.stroke();
    c.font = `17px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText(e, sx, y + 1);
    S.pinBoxes.push({ x: sx - 16, y: y - 16, w: 32, h: 32, id: i, lab });
  }
}

function drawBanners(c, R, L) {
  S.banners = [];
  const comMode = S.cityMode === "com";
  const minPop = comMode ? (R < 3.2 ? 150000 : R < 5 ? 80000 : R < 8 ? 45000 : 0) : minPopFor(R);
  const selType = comMode ? "commune" : "city";
  const list = comMode ? W.communes : W.cities;
  const placed = [];
  const big = R >= 9;
  const fs = big ? 12.5 : 11;
  // national view: only the 12 largest areas (Gemini UX review)
  const topN = R < 4.5 ? 12 : R < 6 ? 30 : Infinity;
  let shown = 0;
  for (const city of list) {
    const cid = comMode ? city.code : city.id;
    const isSel = S.sel?.type === selType && S.sel.id === cid;
    if (city.pop < minPop && !isSel) continue;
    if (city.x == null) continue;
    if (shown >= topN && !isSel && !W.terrByCode.get(city.dep)) continue;
    const [sx, sy] = toScreen(city.x, city.y);
    if (sx < -150 || sx > S.w + 150 || sy < -40 || sy > S.h + 40) continue;
    c.font = `600 ${fs}px "Avenir Next","Segoe UI",system-ui,sans-serif`;
    const label = comMode ? city.name : shortName(city.name);
    const tw = c.measureText(label).width;
    const sw = fs + 10; // size block
    const bw = sw + tw + 12, bh = fs + 8;
    const bx = sx - bw / 2, by = sy - (big && !comMode ? R * 0.95 : 6) - bh;
    if (placed.some((p) => bx < p.x + p.w + 3 && bx + bw + 3 > p.x && by < p.y + p.h + 2 && by + bh + 2 > p.y)) continue;
    placed.push({ x: bx, y: by, w: bw, h: bh });
    shown++;
    // three tiers instead of region colours; neutral under a data lens (Gemini UX review)
    const tier = city.size >= 10 ? ["#d4af37", "#1a1408"] : city.size >= 7 ? ["#aab4c3", "#111"] : ["#a87432", "#fff"];
    const col = L && !L.cat ? "#475569" : tier[0];
    const ink = L && !L.cat ? "#fff" : tier[1];
    // city centre marker
    if (R >= 4) {
      c.beginPath(); c.arc(sx, sy, Math.max(2.5, Math.min(R * 0.28, 8)), 0, Math.PI * 2);
      c.fillStyle = col; c.fill(); c.lineWidth = 1.5; c.strokeStyle = "#111"; c.stroke();
    }
    // banner
    c.save();
    c.shadowColor = "rgba(0,0,0,.6)"; c.shadowBlur = 6; c.shadowOffsetY = 2;
    roundRect(c, bx, by, bw, bh, 4);
    c.fillStyle = "rgba(11,19,32,.9)"; c.fill();
    c.restore();
    c.lineWidth = 1; c.strokeStyle = isSel ? "#f6dc8c" : "rgba(212,175,55,.5)";
    roundRect(c, bx, by, bw, bh, 4); c.stroke();
    // size block
    roundRect(c, bx + 2, by + 2, sw - 4, bh - 4, 3); c.fillStyle = col; c.fill();
    c.fillStyle = ink; c.textAlign = "center"; c.textBaseline = "middle";
    c.font = `700 ${fs}px system-ui,sans-serif`;
    c.fillText(String(city.size), bx + sw / 2, by + bh / 2 + 0.5);
    c.font = `600 ${fs}px "Avenir Next","Segoe UI",system-ui,sans-serif`;
    const capital = comMode ? city.code === "75056" : city.id === "001";
    c.fillStyle = capital ? "#f6dc8c" : "#f2ead8"; c.textAlign = "left";
    c.fillText(label, bx + sw + 5, by + bh / 2 + 0.5);
    if (capital) { c.fillStyle = "#f6dc8c"; c.font = `${fs}px sans-serif`; c.fillText("★", bx + bw - 2, by - 2); }
    S.banners.push({ x: bx, y: by, w: bw, h: bh, id: cid, type: selType });
  }
}

export function sigEmoji(t) {
  const m = [[/automobile|pneu|deux-roues/, "🚗"], [/aéronautique|aérienne/, "✈️"], [/naval|port|pêche/, "⚓"], [/vin|spiritueux/, "🍷"],
    [/pharma|biotech|hospital/, "💊"], [/semi|électro|instruments/, "💾"], [/énergie|aluminium/, "⚡"], [/financ/, "🏦"], [/acier|armement/, "⚒️"],
    [/lait|charcuterie|légumes|chocolat|boulangers/, "🧀"], [/parfum/, "🌸"], [/textile|maroquinerie/, "🧵"], [/porcelaine|joaillerie|horlog/, "💎"],
    [/garnison/, "🛡️"], [/touristique|casinos|eaux/, "🏖️"], [/tech/, "💻"], [/recherche|universitaire/, "🎓"], [/plastic|chimique|raffinerie|papier/, "🧪"],
    [/ferroviaire/, "🚆"]];
  for (const [re, e] of m) if (re.test(t.toLowerCase())) return e;
  return "⭐";
}

export function shortName(n) {
  return n.replace(/ \(partie française\)/, "").replace(/ - /g, "–");
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

// ---- minimap ---------------------------------------------------------------
let mm = null;
function buildMini() {
  const b = W.bounds;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cw = 190, ch = 180;
  mini.width = cw * dpr; mini.height = ch * dpr;
  const sc = Math.min(cw / (b.x1 - b.x0), ch / (b.y1 - b.y0));
  mm = { sc, ox: (cw - (b.x1 - b.x0) * sc) / 2 - b.x0 * sc, oy: (ch - (b.y1 - b.y0) * sc) / 2 - b.y0 * sc, cw, ch, dpr };
  miniBase = document.createElement("canvas");
  miniBase.width = mini.width; miniBase.height = mini.height;
  const m = miniBase.getContext("2d");
  m.setTransform(dpr, 0, 0, dpr, 0, 0);
  m.fillStyle = "#17324f"; m.fillRect(0, 0, cw, ch);
  const R = W.R * sc + 0.4;
  m.fillStyle = "#3a3d36";
  for (const [q, r] of W.foreign) { const p = hexToWorld(q, r); m.beginPath(); hexPath(m, p.x * sc + mm.ox, p.y * sc + mm.oy, R); m.fill(); }
  m.strokeStyle = "rgba(240,216,150,.5)"; m.lineWidth = 1;
  for (const t of W.terr || []) { const [x0, y0, x1, y1] = t.frame; m.strokeRect(x0 * sc + mm.ox, y0 * sc + mm.oy, (x1 - x0) * sc, (y1 - y0) * sc); }
  for (let i = 0; i < W.n; i++) {
    m.beginPath(); hexPath(m, W.x[i] * sc + mm.ox, W.y[i] * sc + mm.oy, R);
    m.fillStyle = terrainCol[i]; m.fill();
  }
}

function drawMini() {
  if (!mm) return;
  document.body.classList.toggle("mini-off", S.cam.s < 1.6);
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  mctx.drawImage(miniBase, 0, 0);
  mctx.setTransform(mm.dpr, 0, 0, mm.dpr, 0, 0);
  const [x0, y0] = toWorld(0, 48), [x1, y1] = toWorld(S.w, S.h);
  mctx.strokeStyle = "#f6dc8c"; mctx.lineWidth = 1.5;
  mctx.strokeRect(x0 * mm.sc + mm.ox, y0 * mm.sc + mm.oy, (x1 - x0) * mm.sc, (y1 - y0) * mm.sc);
}

export function miniToWorld(px, py) {
  return [(px - mm.ox) / mm.sc, (py - mm.oy) / mm.sc];
}
