import { W, loadWorld, worldToHex, hk, hashParams, encodeHash, shareUrl, esc, USE_VIEW_CODE, VIEW_CODE_HOME, viewCode, parseViewCode } from "./data.js";
import { S, initRender, resize, draw, toWorld, toScreen, miniToWorld } from "./render.js";
import { byId, QUICK, registerCatalog, registerCategories } from "./lenses.js";
import { M, MAILLES } from "./maille.js";
import { ensureHex, electionLens } from "./elections.js";
import * as UI from "./ui.js";
import { initModals, openPedia, openExplorer, openAdvisors, openHelp, closeModal, openDuel } from "./modals.js";
// layers stored in the URL (calques) as a compact list of the ones that are ON
const LAYERS = { res: "showRes", rdt: "showYields", merv: "showWonders", front: "showBorders", reseaux: "showNet" };
const DEFAULT_ON = ["res", "merv", "front", "reseaux"];
const urlExtra = {};   // mission, ouvert (modal)
let applyingHash = false;
import { initHelp } from "./help.js";
import { initProvenance, sourceLineFor } from "./provenance.js";
let provT = 0, provHex = -1;

const $ = (id) => document.getElementById(id);
let dirty = true;
const redraw = () => { dirty = true; };

function loop() {
  if (dirty) { dirty = false; draw(); updateZoomUI(); }
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- camera
const MIN_S = 0.45, MAX_S = 40;
function fit() {
  const b = W.bounds, top = 48;
  // keep the map clear of the floating menu when it is open on a large screen
  const left = document.body.classList.contains("fab-open") && innerWidth > 820 ? 290 : 0;
  S.cam.s = Math.min((S.w - left) / (b.x1 - b.x0), (S.h - top - 110) / (b.y1 - b.y0)) * 0.98;
  S.cam.x = (b.x0 + b.x1) / 2 - left / 2 / S.cam.s;
  S.cam.y = (b.y0 + b.y1) / 2 + 18 / S.cam.s;
}
function zoomAt(sx, sy, f) {
  const [wx, wy] = toWorld(sx, sy);
  S.cam.s = Math.max(MIN_S, Math.min(MAX_S, S.cam.s * f));
  const [wx2, wy2] = toWorld(sx, sy);
  S.cam.x += wx - wx2; S.cam.y += wy - wy2;
  redraw(); scheduleHash();
}
let anim = null;
// Named zoom levels (camera scale in px per km) used by the zoom bar
const LEVELS = [["France", null], ["Région", 2.2], ["Département", 4.5], ["Ville", 10], ["Quartier", 24]];
function smoothZoom(f, sx = S.w / 2, sy = S.h / 2) {
  const [wx, wy] = toWorld(sx, sy);
  const s = Math.max(MIN_S, Math.min(MAX_S, S.cam.s * f));
  // keep the point under (sx, sy) fixed at the end of the animation
  flyTo(wx - (sx - S.w / 2) / s, wy - (sy - S.h / 2) / s, s, 280);
}
function zoomToLevel(i) {
  const s = LEVELS[i][1];
  if (s == null) { const c = { ...S.cam }; fit(); const t = { ...S.cam }; Object.assign(S.cam, c); flyTo(t.x, t.y, t.s); return; }
  // centre on the selection if any, else on the screen centre
  const [x, y] = selectionCenter() || [S.cam.x, S.cam.y];
  flyTo(x, y, s);
}
function selectionCenter() {
  const sel = S.sel; if (!sel) return null;
  if (sel.type === "city") { const c = W.cityById.get(sel.id); return c && [c.x, c.y]; }
  if (sel.type === "commune") { const c = W.communeByCode.get(sel.id); return c && [c.x, c.y]; }
  if (sel.type === "hex") return [W.x[sel.id], W.y[sel.id]];
  if (sel.type === "wonder") { const w = W.wonders[sel.id]; return w && [w.x, w.y]; }
  if (sel.type === "dept") {
    const hs = W.deptHexes.get(sel.id) || []; if (!hs.length) return null;
    let x = 0, y = 0; hs.forEach((i) => { x += W.x[i]; y += W.y[i]; }); return [x / hs.length, y / hs.length];
  }
  return null;
}
function fitBox(x0, y0, x1, y1, pad = 40) {
  const s = Math.max(MIN_S, Math.min(MAX_S, Math.min((S.w - pad * 2) / Math.max(1, x1 - x0), (S.h - 140) / Math.max(1, y1 - y0))));
  flyTo((x0 + x1) / 2, (y0 + y1) / 2, s);
}
function updateZoomUI() {
  const s = S.cam.s;
  let cur = 0; LEVELS.forEach(([, v], i) => { if (v != null && s >= v * 0.8) cur = i; });
  document.querySelectorAll("#z-levels button").forEach((b, i) => b.classList.toggle("on", i === cur));
  $("z-sel").disabled = !S.sel;
  // scale bar: a round distance close to 90 px
  const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500];
  const km = nice.find((k) => k * s >= 60) || 500;
  $("z-scale").querySelector("i").style.width = km * s + "px";
  $("z-scale").querySelector("span").textContent = `${km} km`;
}
function flyTo(x, y, s, dur = 650) {
  const a = { ...S.cam }, b = { x, y, s: s ?? Math.max(S.cam.s, 6) };
  const t0 = performance.now();
  cancelAnimationFrame(anim);
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    const ls = Math.log(a.s) + (Math.log(b.s) - Math.log(a.s)) * e;
    S.cam.s = Math.exp(ls); S.cam.x = a.x + (b.x - a.x) * e; S.cam.y = a.y + (b.y - a.y) * e;
    // keep target clear of the side panel
    redraw();
    if (k < 1) anim = requestAnimationFrame(step); else scheduleHash();
  };
  anim = requestAnimationFrame(step);
}
const panelOffset = () => (!$("panel").hidden && innerWidth > 820 ? 210 / S.cam.s : 0);

// ---------------------------------------------------------------- selection
function select(sel, fly = false) {
  S.sel = sel;
  if (!sel) { UI.closePanel(); redraw(); scheduleHash(); return; }
  if (sel.type === "city") {
    UI.showCity(sel.id);
    const c = W.cityById.get(sel.id);
    if (fly && c) { const s = Math.max(S.cam.s, c.pop > 1e6 ? 3.2 : c.pop > 2e5 ? 5 : 8); flyTo(c.x + 210 / s, c.y, s); }
  } else if (sel.type === "hex") {
    UI.showHex(sel.id);
    if (fly) flyTo(W.x[sel.id] + 210 / Math.max(S.cam.s, 8), W.y[sel.id], Math.max(S.cam.s, 8));
  } else if (sel.type === "dept") {
    UI.showDept(sel.id);
    const hs = W.deptHexes.get(sel.id) || [];
    if (fly && hs.length) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      hs.forEach((i) => { x0 = Math.min(x0, W.x[i]); x1 = Math.max(x1, W.x[i]); y0 = Math.min(y0, W.y[i]); y1 = Math.max(y1, W.y[i]); });
      const s = Math.min(8, Math.min((S.w - 440) / (x1 - x0 + 40), (S.h - 120) / (y1 - y0 + 40)));
      flyTo((x0 + x1) / 2 + 210 / s, (y0 + y1) / 2, s);
    }
  } else if (sel.type === "commune") {
    UI.showCommune(sel.id);
    const c = W.communeByCode.get(sel.id);
    if (fly && c) { const s = Math.max(S.cam.s, 9); flyTo(c.x + 210 / s, c.y, s); }
  } else if (sel.type === "wonder") {
    UI.showWonder(sel.id);
    const w = W.wonders[sel.id];
    if (fly) flyTo(w.x + 210 / Math.max(S.cam.s, 10), w.y, Math.max(S.cam.s, 10));
  }
  redraw(); scheduleHash();
}

async function setLens(id) {
  if (id && id.startsWith("el:")) {
    $("legend").hidden = false; $("legend").textContent = "Chargement des résultats électoraux…";
    await ensureHex();
    const L = electionLens(id);
    if (L) byId.set(id, L); else id = null;
  }
  S.lens = id && byId.has(id) ? id : null;
  UI.updateLensUI();
  redraw(); scheduleHash();
}

// aggregation level of numeric lenses: hex, EPCI, arrondissement, département, région (maille.js)
function setMaille(id) {
  M.level = MAILLES.some((m) => m.id === id) ? id : "hex";
  UI.updateLensUI(); UI.hideTooltip();
  redraw(); scheduleHash();
}
function setMesure(p) { M.per = p === "tot" ? "tot" : "hab"; UI.updateLensUI(); redraw(); scheduleHash(); }

// ---------------------------------------------------------------- hash state
let hashT = 0;
function scheduleHash() {
  clearTimeout(hashT);
  hashT = setTimeout(() => {
    const p = new URLSearchParams();
    p.set("v", `${S.cam.x.toFixed(1)},${S.cam.y.toFixed(1)},${S.cam.s.toFixed(2)}`);
    if (S.lens) p.set("lens", S.lens);
    if (M.level !== "hex") p.set("maille", M.level);
    if (M.per === "tot") p.set("mesure", "total");
    if (S.sel) p.set("sel", `${S.sel.type}:${S.sel.id}`);
    if (S.cityMode === "com") p.set("villes", "communes");
    const on = Object.entries(LAYERS).filter(([, k]) => k && S[k]).map(([n]) => n);
    if (on.join(",") !== DEFAULT_ON.join(",")) p.set("calques", on.join(",") || "aucun");
    for (const [k, v] of Object.entries(urlExtra)) if (v) p.set(k, v);
    const h = encodeHash(p.toString().replace(/%3A/g, ":").replace(/%2C/g, ","));
    if (h !== location.hash) { lastHash = h; history.replaceState(null, "", h); }
  }, 250);
}
let lastHash = "";
function setUrlState(k, v) { urlExtra[k] = v || null; if (!applyingHash) scheduleHash(); }
function readHash() {
  applyingHash = true;
  const p = hashParams();
  const cal = p.get("calques");
  if (cal) {
    const on = new Set(cal === "aucun" ? [] : cal.split(","));
    for (const [n, k] of Object.entries(LAYERS)) if (k) { S[k] = on.has(n); const btn = { showRes: "btn-res", showYields: "btn-yields", showWonders: "btn-wonders", showBorders: "btn-borders", showNet: "btn-net" }[k]; $(btn)?.classList.toggle("on", S[k]); }
  }
  urlExtra.mission = p.get("mission"); urlExtra.ouvert = p.get("ouvert");
  const v = p.get("v");
  if (v) { const [x, y, s] = v.split(",").map(Number); if ([x, y, s].every(isFinite)) Object.assign(S.cam, { x, y, s }); }
  if (p.get("villes") === "communes") { S.cityMode = "com"; $("btn-citymode").textContent = "🏘 Communes ≥ 30 000"; $("btn-citymode").classList.add("active"); }
  M.level = MAILLES.some((m) => m.id === p.get("maille")) ? p.get("maille") : "hex";
  M.per = p.get("mesure") === "total" ? "tot" : "hab";
  if (p.get("lens")) setLens(p.get("lens"));
  const sel = p.get("sel");
  if (sel) {
    const [type, id] = sel.split(":");
    if (type === "city" && W.cityById.has(id)) select({ type, id });
    if (type === "dept" && W.deptByCode.has(id)) select({ type, id });
    if (type === "commune" && W.communeByCode.has(id)) { S.cityMode = "com"; select({ type, id }); }
    if ((type === "hex" || type === "wonder") && isFinite(+id)) select({ type, id: +id });
  }
  const ov = p.get("ouvert");
  if (ov) {
    const [kind, ...a] = ov.split(":");
    if (kind === "explorateur") openExplorer(a[0] || "dept", { x: a[1], y: a[2], log: a[3] === "log" });
    else if (kind === "almanach") openPedia(a.join(":") || undefined);
    else if (kind === "conseillers") openAdvisors();
    else if (kind === "duel") openDuel(a[0], a[1]);
  }
  applyingHash = false;
  redraw();
}

// ---- share by view code (hubs that do not pass "#…" to the page) -------------------------
function openViewFromCode(text) {
  const q = parseViewCode(text);
  if (!q) return false;
  const h = encodeHash(q);
  if (location.hash === h) readHash(); else location.hash = h; // hashchange → readHash
  return true;
}
function openShareCode() {
  const code = viewCode();
  const msg = `${VIEW_CODE_HOME ? VIEW_CODE_HOME + "\n" : ""}Code de vue : ${code}`;
  const card = document.createElement("div");
  card.className = "share-pop";
  card.innerHTML = `<button class="btn btn-icon share-x" aria-label="Fermer">✕</button>
    <h3>🔗 Partager cette vue</h3>
    <p>Ici, un lien seul ne rouvre pas la vue. Envoie le lien de la carte <b>et</b> ce code : la personne clique sur 🔗 Partager, puis colle le code dans « Ouvrir une vue ».</p>
    <textarea readonly rows="4">${esc(msg)}</textarea>
    <div class="share-row"><button class="btn btn-gold" data-a="copy">Copier le lien et le code</button></div>
    <h3>📥 Ouvrir une vue reçue</h3>
    <div class="share-row"><input type="text" placeholder="Colle le code de vue (frciv-…)" aria-label="Code de vue"><button class="btn" data-a="open">Ouvrir</button></div>
    <p class="share-err" hidden>Ce code n'est pas reconnu : vérifie qu'il est complet.</p>`;
  document.body.appendChild(card);
  const ta = card.querySelector("textarea"), inp = card.querySelector("input");
  const close = () => card.remove();
  card.querySelector(".share-x").onclick = close;
  card.querySelector('[data-a="copy"]').onclick = async (e) => {
    try { await navigator.clipboard.writeText(msg); e.target.textContent = "Copié ✓"; }
    catch { ta.focus(); ta.select(); e.target.textContent = "Sélectionné : Cmd+C pour copier"; }
  };
  const go = () => { if (openViewFromCode(inp.value)) { close(); toast("📥 Vue ouverte"); } else card.querySelector(".share-err").hidden = false; };
  card.querySelector('[data-a="open"]').onclick = go;
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); if (e.key === "Escape") close(); });
  setTimeout(() => (code ? ta.select() : inp.focus()), 50);
}
function toast(msg) {
  let t = document.getElementById("toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; document.body.appendChild(t); }
  t.textContent = msg; t.hidden = false; clearTimeout(t._h); t._h = setTimeout(() => (t.hidden = true), 2600);
}

// ---------------------------------------------------------------- picking
function pick(sx, sy) {
  for (let k = S.banners.length - 1; k >= 0; k--) {
    const b = S.banners[k];
    if (sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h) return { type: b.type || "city", id: b.id };
  }
  for (const b of S.pinBoxes || []) if (sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h) return { type: "hex", id: b.id, pin: b.lab };
  for (const t of W.terr || []) { // inset title (just above its frame) opens the overseas département
    const [x0, y0, x1] = t.frame;
    const [a, top] = toScreen(x0, y0), [d] = toScreen(x1, y0);
    if (sx >= a && sx <= d && sy >= top - 22 && sy <= top) return { type: "dept", id: t.code };
  }
  for (const b of S.wonderBoxes) if (sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h) return { type: "wonder", id: b.id };
  const [wx, wy] = toWorld(sx, sy);
  const { q, r } = worldToHex(wx, wy);
  const i = W.idx.get(hk(q, r));
  return i != null ? { type: "hex", id: i } : null;
}

let boxMode = false;
function setBoxMode(on) { boxMode = on; $("z-box")?.classList.toggle("on", on); $("map").classList.toggle("boxing", on); }
function initZoomBar() {
  $("z-levels").innerHTML = LEVELS.map(([n], i) => `<button class="zl" data-i="${i}"><i></i><span>${n}</span></button>`).join("");
  document.querySelectorAll("#z-levels button").forEach((b) => b.addEventListener("click", () => zoomToLevel(+b.dataset.i)));
  $("z-in").onclick = () => smoothZoom(1.8);
  $("z-out").onclick = () => smoothZoom(1 / 1.8);
  $("z-home").onclick = () => zoomToLevel(0);
  $("z-sel").onclick = () => { const c = selectionCenter(); if (c) flyTo(c[0], c[1], Math.max(S.cam.s, S.sel.type === "dept" ? 4.5 : 9)); };
  $("z-box").onclick = () => setBoxMode(!boxMode);
}
// ---------------------------------------------------------------- input
function initInput() {
  const cv = $("map");
  const pointers = new Map();
  let down = null, moved = false, pinch0 = null;
  let box = null;
  const rect = $("z-rect");
  cv.addEventListener("pointerdown", (e) => {
    if ((e.shiftKey || boxMode) && e.button === 0) {
      box = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId);
      Object.assign(rect.style, { left: box.x + "px", top: box.y + "px", width: "0px", height: "0px" }); rect.hidden = false;
      return;
    }
    cv.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    down = { x: e.clientX, y: e.clientY, cx: S.cam.x, cy: S.cam.y }; moved = false;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch0 = { d: Math.hypot(a.x - b.x, a.y - b.y), s: S.cam.s };
    }
  });
  cv.addEventListener("pointermove", (e) => {
    if (box) {
      const x = Math.min(box.x, e.clientX), y = Math.min(box.y, e.clientY);
      Object.assign(rect.style, { left: x + "px", top: y + "px", width: Math.abs(e.clientX - box.x) + "px", height: Math.abs(e.clientY - box.y) + "px" });
      return;
    }
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2 && pinch0) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, (pinch0.s * d / pinch0.d) / S.cam.s);
      moved = true; return;
    }
    if (down && pointers.size === 1) {
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) { moved = true; cv.classList.add("dragging"); }
      if (moved) { S.cam.x = down.cx - dx / S.cam.s; S.cam.y = down.cy - dy / S.cam.s; redraw(); UI.hideTooltip(); }
      return;
    }
    // hover
    const p = pick(e.clientX, e.clientY);
    const hov = p?.type === "hex" ? p.id : -1;
    if (hov !== S.hover) { S.hover = hov; redraw(); }
    if (!p) UI.hideTooltip();
    else if (p.type === "city") UI.showTooltip(e.clientX, e.clientY, UI.cityTooltip(p.id));
    else if (p.type === "commune") UI.showTooltip(e.clientX, e.clientY, UI.communeTooltip(p.id));
    else if (p.type === "wonder") UI.showTooltip(e.clientX, e.clientY, UI.wonderTooltip(p.id));
    else {
      UI.showTooltip(e.clientX, e.clientY, UI.hexTooltip(p.id));
      // after 3 s on the same hex, the tooltip also tells where its figures come from
      if (provHex !== p.id) {
        provHex = p.id; clearTimeout(provT);
        const cx = e.clientX, cy = e.clientY, id = p.id;
        provT = setTimeout(() => { if (S.hover === id) UI.showTooltip(cx, cy, UI.hexTooltip(id) + sourceLineFor(S.lens)); }, 3000);
      }
    }
    if (!p || p.type !== "hex") { provHex = -1; clearTimeout(provT); }
    cv.style.cursor = p && p.type !== "hex" ? "pointer" : "";
  });
  const up = (e) => {
    if (box) {
      rect.hidden = true;
      const [x0, y0] = toWorld(Math.min(box.x, e.clientX), Math.min(box.y, e.clientY));
      const [x1, y1] = toWorld(Math.max(box.x, e.clientX), Math.max(box.y, e.clientY));
      if (Math.abs(e.clientX - box.x) > 12 && Math.abs(e.clientY - box.y) > 12) fitBox(x0, y0, x1, y1, 0);
      box = null; setBoxMode(false); return;
    }
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch0 = null;
    cv.classList.remove("dragging");
    if (down && !moved && pointers.size === 0 && e.button === 0) {
      const p = pick(e.clientX, e.clientY);
      select(p);
    }
    if (pointers.size === 0) { down = null; scheduleHash(); }
  };
  cv.addEventListener("pointerup", up);
  cv.addEventListener("pointercancel", up);
  cv.addEventListener("pointerleave", () => { S.hover = -1; UI.hideTooltip(); redraw(); });
  cv.addEventListener("wheel", (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022))); }, { passive: false });
  // double-click zooms in, Shift + double-click (or right double-click) zooms out
  cv.addEventListener("dblclick", (e) => smoothZoom(e.shiftKey ? 0.5 : 2, e.clientX, e.clientY));
  cv.addEventListener("contextmenu", (e) => { e.preventDefault(); smoothZoom(0.5, e.clientX, e.clientY); });

  $("minimap").addEventListener("click", (e) => {
    const r = e.target.getBoundingClientRect();
    const [x, y] = miniToWorld(e.clientX - r.left, e.clientY - r.top);
    flyTo(x, y, S.cam.s);
  });

  const toggles = { "btn-res": "showRes", "btn-yields": "showYields", "btn-wonders": "showWonders", "btn-borders": "showBorders", "btn-net": "showNet" };
  for (const [id, k] of Object.entries(toggles)) {
    $(id).classList.toggle("on", S[k]);
    $(id).addEventListener("click", () => { S[k] = !S[k]; $(id).classList.toggle("on", S[k]); redraw(); scheduleHash(); });
  }
  const cm = $("btn-citymode");
  const syncCM = () => { cm.textContent = S.cityMode === "com" ? "🏘 Communes ≥ 30 000" : "🏙 Aires urbaines"; cm.classList.toggle("active", S.cityMode === "com"); };
  cm.addEventListener("click", () => { S.cityMode = S.cityMode === "com" ? "aav" : "com"; syncCM(); redraw(); scheduleHash(); });
  syncCM();
  $("btn-pedia").onclick = () => openPedia();
  $("btn-explorer").onclick = () => openExplorer("dept");
  $("btn-advisors").onclick = () => openAdvisors();
  $("btn-help").onclick = () => openHelp();

  addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    const k = e.key;
    if (k === "/" || (k.toLowerCase() === "k" && (e.ctrlKey || e.metaKey))) { e.preventDefault(); $("search-input").focus(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === "Escape") { if (!$("modal").hidden) closeModal(); else if (!$("lens-picker").hidden) $("lens-picker").hidden = true; else if (!$("report").hidden) $("report").hidden = true; else select(null); return; }
    const kl = k.toLowerCase();
    if (kl === "l") $("lens-picker").hidden = !$("lens-picker").hidden;
    else if (kl === "r") $("btn-res").click();
    else if (kl === "y") $("btn-yields").click();
    else if (kl === "w") $("btn-wonders").click();
    else if (kl === "b") $("btn-borders").click();
    else if (kl === "n") $("btn-net").click();
    else if (kl === "c") $("btn-citymode").click();
    else if (kl === "t" && S.lens && !byId.get(S.lens)?.cat) setMaille(MAILLES[(MAILLES.findIndex((m) => m.id === M.level) + (e.shiftKey ? MAILLES.length - 1 : 1)) % MAILLES.length].id);
    else if (kl === "e") openExplorer("dept");
    else if (kl === "a") openAdvisors();
    else if (kl === "p") openPedia();
    else if (k === "?") openHelp();
    else if (k === "0") setLens(null);
    else if (/^[1-7]$/.test(k)) setLens(QUICK[+k - 1] === S.lens ? null : QUICK[+k - 1]);
    else if (k === "+" || k === "=") smoothZoom(1.6);
    else if (k === "-" || k === "_") smoothZoom(1 / 1.6);
    else if (kl === "f") zoomToLevel(0);
    else if (kl === "z") $("z-sel").click();
    else if (kl === "x") $("z-box").click();
    else if (k.startsWith("Arrow")) {
      const d = 120 / S.cam.s;
      if (k === "ArrowLeft") S.cam.x -= d; if (k === "ArrowRight") S.cam.x += d; if (k === "ArrowUp") S.cam.y -= d; if (k === "ArrowDown") S.cam.y += d;
      redraw();
    }
  });
  addEventListener("resize", () => { resize(); redraw(); });
}

// ---------------------------------------------------------------- boot
async function main() {
  try {
    await loadWorld();
  } catch (err) {
    $("loading").textContent = "Impossible de charger les données : " + err.message;
    return;
  }
  registerCatalog(W.cat);
  registerCategories();
  initRender($("map"), $("minimap"));
  resize(); fit();
  const app = {
    redraw, select, setLens, setMaille, setMesure, flyTo, fit: () => { fit(); redraw(); scheduleHash(); }, setUrlState,
    openExplorer, openDuel, openShareCode,
    highlightDept: (code) => { if (code) select({ type: "dept", id: code }, true); },
    highlightCity: (id) => { if (id) select({ type: "city", id }, true); },
    highlightCommune: (code) => { if (code) { S.cityMode = "com"; document.getElementById("btn-citymode").textContent = "🏘 Communes ≥ 30 000"; select({ type: "commune", id: code }, true); } },
  };
  UI.initUI(app); initModals(app);
  UI.buildTopbar(); UI.buildLensDock(); UI.initSearch();
  initInput();
  initZoomBar();
  initHelp(app);
  initProvenance();
  document.addEventListener("frciv:pedia", (e) => openPedia(e.detail));
  if (!location.hash.includes("v=")) fit(); // re-frame now that the floating menu state is known
  $("help-banner-keys").onclick = openHelp;
  readHash();
  // a hash pasted into the address bar (same tab) is applied too
  addEventListener("hashchange", () => { if (location.hash !== lastHash) { lastHash = location.hash; readHash(); } });
  $("btn-share").onclick = async () => {
    scheduleHash();
    await new Promise((r) => setTimeout(r, 300));
    if (USE_VIEW_CODE) return openShareCode();
    const url = shareUrl();
    try { await navigator.clipboard.writeText(url); toast("🔗 Lien copié : il rouvre exactement cette vue"); }
    catch { toast("Copiez l'adresse de la page : elle rouvre exactement cette vue"); }
  };
  $("loading").hidden = true;
  loop();
}
main();
