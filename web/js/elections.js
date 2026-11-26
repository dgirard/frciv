// Election results: evolution charts for a geography, detail of one election, and election lenses.
import { W, fmt, esc, fillDom } from "./data.js";

export const TYPE_LABEL = { pres: "Présidentielles", legi: "Législatives", euro: "Européennes", muni: "Municipales", refe: "Référendums" };
const NUANCE_LABEL = {
  RN: "Rassemblement national", FN: "Front national", UG: "Union de la gauche (NFP)", NUP: "NUPES", ENS: "Ensemble (majorité présidentielle)",
  REM: "La République en marche", LR: "Les Républicains", UMP: "UMP", SOC: "Parti socialiste", FI: "La France insoumise", FG: "Front de gauche",
  COM: "Parti communiste", VEC: "Écologistes (EELV)", ECO: "Écologistes divers", MDM: "MoDem", UDF: "UDF", UDFD: "UDF-MoDem", UDI: "UDI",
  DVD: "Divers droite", DVG: "Divers gauche", DVC: "Divers centre", REC: "Reconquête", UXD: "Union de l'extrême droite (LR-RN)", EXG: "Extrême gauche",
  DXG: "Extrême gauche", REG: "Régionalistes", DIV: "Divers", HOR: "Horizons", DLF: "Debout la France", DSV: "Droite souverainiste", MAJ: "Majorité présidentielle",
  NCE: "Nouveau centre", PRV: "Parti radical", RDG: "Radicaux de gauche", PRG: "Radicaux de gauche", MPF: "Mouvement pour la France", CPNT: "Chasse, pêche, nature et traditions",
  MNR: "MNR", PREP: "Pôle républicain", DL: "Démocratie libérale", ALLI: "Alliance centriste", CEN: "Centre", LCR: "LCR", LO: "Lutte ouvrière",
  GAU: "Liste PS-PRG-MDC", DTE: "Liste RPR-DL", VE: "Verts", FRN: "Front national",
};
const lab = (e, l) => (e.type === "legi" && NUANCE_LABEL[l] ? `${NUANCE_LABEL[l]}` : l);

export function famColor(f) { return W.famById.get(f)?.color ?? "#888"; }

function elsOfType(t, key) {
  const r = W.el.res[key] || {};
  return W.el.elections.filter((e) => e.type === t && r[e.id] && (t !== "pres" || true));
}

// ---- HTML for a geography's election section ---------------------------------------
export function electionSection(key, refKey, refName) {
  const r = W.el.res[key];
  if (!r) return "";
  const types = ["pres", "legi", "euro", "muni", "refe"].filter((t) => elsOfType(t, key).length);
  return `<div class="sec el-sec" data-key="${key}" data-ref="${refKey || ""}" data-refname="${esc(refName || "")}">
    <h3>Élections 1999‑2026</h3>
    <div class="el-tabs">${types.map((t, j) => `<button class="el-tab ${j === 0 ? "active" : ""}" data-t="${t}">${TYPE_LABEL[t]}</button>`).join("")}</div>
    <div class="el-chart"></div><div class="el-picks"></div><div class="el-detail"></div>
    <div class="rank" style="margin-top:6px">Familles politiques regroupant les nuances du ministère de l'Intérieur (voir Almanach › Élections). % des suffrages exprimés ; abstention en % des inscrits.</div>
  </div>`;
}

export function bindElectionSection(root) {
  const box = root.querySelector(".el-sec");
  if (!box) return;
  const key = box.dataset.key, ref = box.dataset.ref || null, refName = box.dataset.refname;
  let type = box.querySelector(".el-tab")?.dataset.t, sel = null;
  const render = () => {
    box.querySelectorAll(".el-tab").forEach((b) => b.classList.toggle("active", b.dataset.t === type));
    const els = elsOfType(type, key);
    const chartEls = type === "pres" ? els.filter((e) => e.round === 1) : els;
    if (!sel || !els.includes(sel)) sel = chartEls[chartEls.length - 1] || els[els.length - 1];
    box.querySelector(".el-chart").innerHTML = chart(key, chartEls, type, sel);
    box.querySelector(".el-picks").innerHTML = els.map((e) => `<button class="chip el-pick ${e === sel ? "on" : ""}" data-e="${e.id}">${e.year}${e.type === "pres" ? " T" + e.round : ""}</button>`).join("");
    box.querySelector(".el-detail").innerHTML = detail(key, sel, ref, refName);
    box.querySelectorAll(".el-pick, .el-dot").forEach((b) => b.addEventListener("click", () => { sel = W.elById.get(b.dataset.e); render(); }));
  };
  box.querySelectorAll(".el-tab").forEach((b) => b.addEventListener("click", () => { type = b.dataset.t; sel = null; render(); }));
  render();
}

function chart(key, els, type, sel) {
  if (!els.length) return "";
  const r = W.el.res[key];
  const Wd = 360, H = 170, m = { l: 30, r: 16, t: 10, b: 20 };
  const y0 = 1999, y1 = 2026;
  const px = (y) => m.l + (y - y0) / (y1 - y0) * (Wd - m.l - m.r);
  const series = [];
  if (type === "refe") {
    series.push({ name: "Oui", color: "#6fa8dc", pts: els.map((e) => [e, r[e.id].t.find((x) => x[0] === "Oui")?.[2] ?? 0]) });
  } else {
    W.el.families.forEach((f, k) => {
      const pts = els.map((e) => [e, r[e.id].f[k]]);
      if (pts.some(([, v]) => v >= 2)) series.push({ name: f.name, color: f.color, pts });
    });
  }
  series.push({ name: "Abstention", color: "#9aa4ad", dash: true, pts: els.map((e) => [e, 100 * (1 - r[e.id].v / r[e.id].i)]) });
  const vmax = Math.min(100, Math.max(20, ...series.flatMap((s) => s.pts.map(([, v]) => v))) * 1.08);
  const py = (v) => H - m.b - v / vmax * (H - m.t - m.b);
  const grid = [0, 25, 50, 75, 100].filter((v) => v <= vmax).map((v) => `<line x1="${m.l}" x2="${Wd - m.r}" y1="${py(v)}" y2="${py(v)}" stroke="rgba(255,255,255,.07)"/><text x="${m.l - 4}" y="${py(v) + 3}" fill="#8494a6" font-size="9" text-anchor="end">${v}</text>`).join("");
  const years = [2002, 2007, 2012, 2017, 2022, 2026].map((y) => `<text x="${px(y)}" y="${H - 5}" fill="#8494a6" font-size="9" text-anchor="middle">${y}</text>`).join("");
  const selX = sel && els.includes(sel) ? `<line x1="${px(sel.year)}" x2="${px(sel.year)}" y1="${m.t}" y2="${H - m.b}" stroke="rgba(246,220,140,.45)"/>` : "";
  const lines = series.map((s) => {
    const d = s.pts.map(([e, v], j) => `${j ? "L" : "M"}${px(e.year).toFixed(1)},${py(v).toFixed(1)}`).join("");
    return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.dash ? 1.5 : 2.2}" ${s.dash ? 'stroke-dasharray="4 3"' : ""}/>` +
      s.pts.map(([e, v]) => `<circle class="el-dot" data-e="${e.id}" cx="${px(e.year)}" cy="${py(v)}" r="3.2" fill="${s.color}" stroke="#0e1620"><title>${esc(s.name)} · ${esc(e.label)} : ${fmt.d1(v)} %</title></circle>`).join("");
  }).join("");
  const legend = series.map((s) => `<span style="--c:${s.color}">${esc(s.name)}</span>`).join("");
  return `<svg viewBox="0 0 ${Wd} ${H}" class="el-svg">${grid}${years}${selX}${lines}</svg><div class="legend-row">${legend}</div>`;
}

function stackBar(f) {
  return `<div class="minibar" style="height:12px">${W.el.families.map((fa, k) => f[k] > 0 ? `<i style="width:${f[k]}%;background:${fa.color}" title="${esc(fa.name)} ${fmt.d1(f[k])} %"></i>` : "").join("")}</div>`;
}

function detail(key, e, ref, refName) {
  if (!e) return "";
  const r = W.el.res[key][e.id];
  const rr = ref ? W.el.res[ref]?.[e.id] : null;
  const part = 100 * r.v / r.i, rpart = rr ? 100 * rr.v / rr.i : null;
  const max = Math.max(...r.t.map((x) => x[2]), 1);
  const rows = r.t.slice(0, 6).map(([l, f, v]) => {
    const refV = rr && e.type !== "muni" ? rr.t.find((x) => x[0] === l)?.[2] : null;
    const c = f ? famColor(f) : l === "Oui" ? "#6fa8dc" : l === "Non" ? "#e0794b" : "#888";
    return `<div class="el-row"><span class="el-lab" title="${esc(lab(e, l))}">${esc(lab(e, l))}</span><span class="el-bar"><i style="width:${100 * v / max}%;background:${c}"></i></span><b>${fmt.d1(v)} %</b>${refV != null ? `<small>${fmt.d1(refV)}</small>` : ""}</div>`;
  }).join("");
  const showFam = e.type !== "refe" && r.f.some((v) => v > 0);
  return `<div class="el-head"><b>${esc(e.label)}</b><span>Participation <b>${fmt.d1(part)} %</b>${rpart != null ? ` <small>(${esc(refName)} ${fmt.d1(rpart)} %)</small>` : ""}</span></div>
    ${rows}
    ${rr && e.type !== "muni" ? `<div class="rank" style="text-align:right">petits chiffres : ${esc(refName)}</div>` : ""}
    ${showFam ? `<div class="el-fam"><div class="rank">Familles · ici</div>${stackBar(r.f)}${rr ? `<div class="rank">${esc(refName)}</div>${stackBar(rr.f)}` : ""}</div>` : ""}`;
}

// ---- lenses ------------------------------------------------------------------------
let hexData = null, loading = null;
export async function ensureHex() {
  if (hexData) return hexData;
  if (!loading) loading = fetch("data/elections_hex.json").then((r) => r.json()).then((d) => (hexData = d));
  return loading;
}
export const NATIONAL_ELECTIONS = () => W.el.elections.filter((e) => e.type !== "muni");

export function measuresFor(eid) {
  const e = W.elById.get(eid);
  if (!e) return [];
  const out = [["lead", "Famille en tête"], ["abst", "Abstention"]];
  if (e.type === "refe") out.push(["OUI", "Oui"]);
  else {
    const fr = W.el.res.FR[eid];
    W.el.families.forEach((f, k) => { if (fr.f[k] >= 0.5) out.push([f.id, f.name]); });
  }
  return out;
}

function shade(hex, t) { // t 0..1 from dark to the colour, then lighter
  const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const dark = [22, 28, 38], light = [250, 246, 235];
  const mix = (a, b, k) => a.map((x, i) => Math.round(x + (b[i] - x) * k));
  const v = t < 0.75 ? mix(dark, c, t / 0.75) : mix(c, light, (t - 0.75) / 0.25 * 0.55);
  return `rgb(${v[0]},${v[1]},${v[2]})`;
}

// Build (or rebuild) a lens object for an election measure; values put into W.lens[id].
export function electionLens(id) {
  const [, eid, m, gran] = id.split(":");
  const e = W.elById.get(eid);
  if (!e || !hexData) return null;
  const vals = new Array(W.n).fill(null);
  if (gran === "dep") {
    for (let i = 0; i < W.n; i++) {
      const r = W.el.res["D:" + W.c.dep[i]]?.[eid];
      if (r) vals[i] = valueOf(r, m);
    }
  } else {
    const h = hexData[eid];
    if (!h) return null;
    for (let i = 0; i < W.n; i++) {
      if (m === "lead") {
        let best = -1, bf = null;
        W.el.families.forEach((f) => { const v = h[f.id]?.[i]; if (v != null && v > best) { best = v; bf = f.id; } });
        if (e.type === "refe") { const o = h.OUI?.[i]; vals[i] = o == null ? null : o >= 500 ? "OUI" : "NON"; }
        else vals[i] = bf;
      } else {
        const v = h[m]?.[i];
        vals[i] = v == null ? null : v / 10;
      }
    }
  }
  if (gran !== "dep") fillDom(vals);
  W.lens[id] = vals;
  const fam = W.famById.get(m);
  const mlabel = m === "lead" ? "Famille en tête" : m === "abst" ? "Abstention" : m === "OUI" ? "Oui" : fam?.name;
  const L = {
    id, g: "Élections", ic: "🗳", name: `${mlabel} · ${e.label}`, src: "Ministère de l'Intérieur via data.gouv.fr",
    desc: `${mlabel} ${m === "abst" ? "en % des inscrits" : m === "lead" ? "parmi les familles politiques" : "en % des suffrages exprimés"}, ${gran === "dep" ? "par département" : "par hexagone (communes agrégées)"}.`,
    f: (v) => fmt.pct(v),
  };
  if (m === "lead") {
    L.precolored = true; L.cat = true;
    L.colors = vals.map((v) => v == null ? null : v === "OUI" ? "#6fa8dc" : v === "NON" ? "#e0794b" : famColor(v));
    L.catLegend = e.type === "refe" ? [["Oui majoritaire", "#6fa8dc"], ["Non majoritaire", "#e0794b"]] :
      W.el.families.filter((f) => vals.includes(f.id)).map((f) => [f.name, f.color]);
    L.fmtVal = (v) => v === "OUI" ? "Oui majoritaire" : v === "NON" ? "Non majoritaire" : W.famById.get(v)?.name ?? "n.d.";
  } else if (m === "OUI") {
    L.pal = ["#b8322a", "#e0794b", "#f3c39a", "#f2eee2", "#c4dcef", "#6fa2d6", "#2b5fa8"]; L.div = 50;
  } else if (m === "abst") {
    L.pal = ["#1b2a4a", "#24557a", "#2f8a8a", "#5fb36f", "#c7d35a", "#f3a83b", "#e2522f"];
  } else {
    const c = fam.color;
    L.pal = [0, 0.2, 0.4, 0.6, 0.75, 0.88, 1].map((t) => shade(c, t)).map((s) => { const [r, g, b] = s.match(/\d+/g).map(Number); return "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join(""); });
  }
  const r = W.el.res.FR[eid];
  L.natRef = m === "abst" ? 100 * (1 - r.v / r.i) : m === "OUI" ? r.t.find((x) => x[0] === "Oui")?.[2] : fam ? r.f[W.el.families.indexOf(fam)] : null;
  return L;
}

function valueOf(r, m) {
  if (m === "abst") return 100 * (1 - r.v / r.i);
  if (m === "OUI") return r.t.find((x) => x[0] === "Oui")?.[2] ?? null;
  if (m === "lead") {
    if (r.t.some((x) => x[0] === "Oui")) return (r.t.find((x) => x[0] === "Oui")[2] >= 50) ? "OUI" : "NON";
    let b = -1, bf = null; W.el.families.forEach((f, k) => { if (r.f[k] > b) { b = r.f[k]; bf = f.id; } }); return bf;
  }
  const k = W.el.families.findIndex((f) => f.id === m);
  return k >= 0 ? r.f[k] : null;
}

// Values usable in the explorer
export function electionColumns(prefix) {
  const out = [];
  for (const e of NATIONAL_ELECTIONS()) {
    const grp = e.label;
    out.push([`abs_${e.id}`, `Abstention — ${e.label}`, (d) => { const r = W.el.res[prefix(d)]?.[e.id]; return r ? 100 * (1 - r.v / r.i) : null; }, fmt.d1, grp]);
    if (e.type === "refe") out.push([`oui_${e.id}`, `Oui — ${e.label}`, (d) => W.el.res[prefix(d)]?.[e.id]?.t.find((x) => x[0] === "Oui")?.[2] ?? null, fmt.d1, grp]);
    else W.el.families.forEach((f, k) => {
      if (W.el.res.FR[e.id].f[k] >= 1) out.push([`${f.id}_${e.id}`, `${f.name} — ${e.label}`, (d) => W.el.res[prefix(d)]?.[e.id]?.f[k] ?? null, fmt.d1, grp]);
    });
  }
  return out;
}
