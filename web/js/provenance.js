// "D'où vient ce chiffre ?" : hover any number for 3 s to see where it comes from.
// The source is resolved from the context of the number: an explicit data-src, the label of its row,
// the column of a table, the active lens, or a keyword table that maps labels to datasets.
import { W, esc } from "./data.js";
import { M, aggMethod } from "./maille.js";
import { S } from "./render.js";
import { byId, LENSES } from "./lenses.js";
import { SOURCES } from "./modals.js";

const DELAY = 3000;
const $ = (id) => document.getElementById(id);
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9%+ ]+/g, " ").replace(/\s+/g, " ").trim();

// keyword → [dataset label, detail]; first match wins (order matters)
const RULES = [
  [/vote|election|presidentielle|legislatives|europeennes|municipales|referendum|abstention|participation|famille/, "Ministère de l'Intérieur — Données des élections agrégées", "Résultats par bureau de vote, agrégés par commune, département et hexagone."],
  [/pib|or |richesse produite|€ ?\/ ?hab/, "Eurostat — PIB par région NUTS 3", "PIB départemental 2024, ventilé par commune au prorata des emplois (estimation)."],
  [/niveau de vie|pauvrete|revenu/, "INSEE — Filosofi 2023", "Niveau de vie médian et taux de pauvreté (dossier complet)."],
  [/salaire/, "INSEE — Base tous salariés 2024", "Salaire net moyen en équivalent temps plein."],
  [/prix|m² \(dvf\)|ventes|dvf/, "DVF — Statistiques des valeurs foncières", "Médianes des 10 derniers semestres, DGFiP via data.gouv.fr."],
  [/loyer/, "Carte des loyers 2025 (Ministère de la Transition écologique)", "Loyers d'annonce prédits au m², charges comprises."],
  [/delinquance|violences|vols|cambriolage|stupefiants|escroquer|degradation/, "SSMSI — Délinquance enregistrée par commune", "Faits enregistrés en 2025 pour 1 000 habitants, au lieu des faits."],
  [/accident|tues|hospitalises/, "ONISR — Accidents corporels de la circulation (BAAC)", "Moyenne annuelle 2023-2025."],
  [/ips|ecoles/, "Éducation nationale — IPS des écoles", "Indice de position sociale, rentrée 2024-25."],
  [/maire|conseill/, "Répertoire national des élus", "Ministère de l'Intérieur, mandature 2026."],
  [/fibre/, "ARCEP — Déploiement du très haut débit fixe", "Locaux raccordables au FttH, 2e trimestre 2026."],
  [/radon/, "ASN / IRSN — Potentiel radon des communes", ""],
  [/qpv|quartiers prioritaires/, "ANCT — Quartiers prioritaires 2024", ""],
  [/festival/, "Ministère de la Culture — Liste des festivals", ""],
  [/monument|edifices religieux|chateaux|lieux de foi/, "Ministère de la Culture — Base Mérimée", "Immeubles protégés au titre des monuments historiques."],
  [/musee|entrees/, "Ministère de la Culture — Fréquentation des Musées de France", "Dernière année connue."],
  [/etudiant/, "MESR — Effectifs d'étudiants inscrits (SISE)", "Inscrits 2024-25 dans les établissements publics."],
  [/hotel|camping|lits touristiques|tourisme/, "INSEE — Capacité d'hébergement touristique 2025", ""],
  [/mw|electrique|electricite|nucleaire|renouvelable|energie/, "ODRE — Registre national des installations électriques", "Puissance installée au 31/12/2024."],
  [/catnat|catastrophe|inondation|secheresse/, "Géorisques — Base GASPAR", "Arrêtés de catastrophe naturelle depuis 1982."],
  [/temperature|pluie|precipitation|soleil|ensoleillement|gel|chaleur|°c|amplitude|rechauffement|climat/, "Météo-France — Données climatologiques mensuelles", "Normales 1991-2020 et séries 1950-2025, interpolées entre stations."],
  [/foret|vigne|agricole|paysage|terrain|culmin|altitude|relief/, "IGN — Corine Land Cover 2018 et modèle numérique de terrain", "Occupation du sol et altitude, agrégées par hexagone."],
  [/passagers|aeroport/, "Eurostat — trafic des aéroports (avia_paoa)", ""],
  [/voyageurs|gare/, "SNCF — Fréquentation des gares", ""],
  [/salaries prives|quartier|specialite|ape|secteur/, "URSSAF — Effectifs salariés commune × APE", "Emploi salarié privé 2024, quotient de localisation."],
  [/emplois|cadres|ouvriers|employes|agricult|artisans|intermediaires|industrie|btp|chomage|actifs/, "INSEE — Recensement 2023 (dossier complet)", "Emploi au lieu de travail et population active."],
  [/diplom|bac|sans diplome/, "INSEE — Recensement 2023 (dossier complet)", "Diplôme le plus élevé des 15 ans et plus non scolarisés."],
  [/logement|residences|vacants|hlm|proprietaires/, "INSEE — Recensement 2023 (dossier complet)", "Logements et résidences principales."],
  [/habitants|population|croissance|evolution|densite|65 ans|moins de 15|naissances|deces|superficie|communes/, "INSEE — Recensement 2023 et séries historiques", "Populations municipales 1968-2023."],
];

function urlFor(name) {
  const n = norm(name);
  let best = null, bestScore = 0;
  for (const [title, , url] of SOURCES) {
    const words = norm(title).split(" ").filter((w) => w.length > 3);
    const score = words.filter((w) => n.includes(w)).length;
    if (score > bestScore) { best = url; bestScore = score; }
  }
  return bestScore >= 2 ? best : null;
}

function fromLens(L) {
  if (!L) return null;
  return { label: L.name, src: L.src, desc: L.desc, url: urlFor(L.src) };
}

const lensByName = () => {
  const m = new Map();
  for (const L of LENSES) m.set(norm(L.name), L);
  for (const ind of W.cat?.indicators || []) m.set(norm(ind.name), byId.get(ind.id));
  return m;
};
let LBN = null;

function resolveLabel(label) {
  const n = norm(label);
  if (!n) return null;
  LBN ||= lensByName();
  if (LBN.has(n)) return fromLens(LBN.get(n));
  for (const [re, src, desc] of RULES) if (re.test(n)) return { label, src, desc, url: urlFor(src) };
  for (const [k, L] of LBN) if (k.length > 5 && (n.includes(k) || k.includes(n))) return fromLens(L);
  return null;
}

// Which element is a "number" and what is its label ?
const SEL = ".kv .v, .ybox, .cit, .el-row, .district .lq, .yield, .ex-table td, .duel-row .dv, .legend .ticks span, .legend .src b, .rtable tr, .tt-grid div, [data-src]";
function contextOf(el) {
  const t = el.closest(SEL);
  if (!t) return null;
  const txt = (t.textContent || "").trim();
  if (!/\d/.test(txt)) return null;
  let label = "", value = txt, info = null;
  if (t.dataset.src) {
    info = t.dataset.src.startsWith("lens:") ? fromLens(byId.get(t.dataset.src.slice(5))) : resolveLabel(t.dataset.src);
  } else if (t.matches(".kv .v")) {
    label = t.previousElementSibling?.textContent || "";
  } else if (t.matches(".ybox")) {
    label = [...t.querySelectorAll("small")].map((s) => s.textContent).join(" "); value = t.querySelector("b")?.textContent || txt;
  } else if (t.matches(".cit")) {
    label = t.querySelector("div > div")?.textContent || ""; value = t.querySelector(".n")?.textContent || txt;
  } else if (t.matches(".el-row")) {
    label = "élection " + (t.querySelector(".el-lab")?.textContent || ""); value = t.querySelector("b")?.textContent || txt;
  } else if (t.matches(".district .lq")) {
    label = "secteur salariés privés quotient";
  } else if (t.matches(".yield")) {
    label = t.querySelector("small")?.textContent || t.dataset.y; value = t.querySelector("b")?.textContent || txt;
  } else if (t.matches(".ex-table td")) {
    const th = t.closest("table").querySelectorAll("thead th")[t.cellIndex];
    label = th?.textContent.replace(/[▾▴]/g, "") || "";
  } else if (t.matches(".duel-row .dv")) {
    label = t.parentElement.querySelector(".dl")?.textContent || "";
  } else if (t.matches(".legend .ticks span, .legend .src b")) {
    info = fromLens(byId.get(S.lens));
  } else if (t.matches(".rtable tr")) {
    label = document.querySelector("#report h3")?.textContent || ""; value = t.lastElementChild?.textContent || txt;
  } else if (t.matches(".tt-grid div")) {
    label = t.querySelector("span")?.textContent || "";
    if (S.lens && t.classList.contains("tt-val")) info = fromLens(byId.get(S.lens));
  }
  info ||= resolveLabel(label);
  if (!info) return null;
  return { ...info, el: t, label: (label || info.label || "").replace(/[+-]?\d[\d\s,]*\s?%\s*par hab\.?/g, "").trim(), value: value.trim() };
}

// ---------------------------------------------------------------- UI
let timer = 0, cur = null, ring = null, card = null, hideT = 0;
function ensureDom() {
  if (card) return;
  ring = document.createElement("div"); ring.className = "prov-ring"; ring.hidden = true; document.body.appendChild(ring);
  card = document.createElement("div"); card.className = "prov-card"; card.hidden = true; card.setAttribute("role", "dialog");
  document.body.appendChild(card);
  card.addEventListener("pointerenter", () => clearTimeout(hideT));
  card.addEventListener("pointerleave", () => hideSoon());
}
function hideSoon() { clearTimeout(hideT); hideT = setTimeout(() => { card.hidden = true; }, 350); }
function show(ctx) {
  const r = ctx.el.getBoundingClientRect();
  const cite = `${ctx.label ? ctx.label + " : " : ""}${ctx.value} — source : ${ctx.src}`;
  card.innerHTML = `<div class="prov-h">D'où vient ce chiffre ?</div>
    <div class="prov-v"><b>${esc(ctx.value.slice(0, 60))}</b>${ctx.label ? `<span>${esc(ctx.label.slice(0, 80))}</span>` : ""}</div>
    <div class="prov-src">📚 ${ctx.url ? `<a href="${esc(ctx.url)}" target="_blank" rel="noopener">${esc(ctx.src)} ↗</a>` : esc(ctx.src)}</div>
    ${ctx.desc ? `<p>${esc(ctx.desc)}</p>` : ""}
    <div class="prov-act"><button class="btn" data-a="copy">Copier la référence</button><button class="btn" data-a="pedia">Toutes les sources</button></div>`;
  card.querySelector('[data-a="copy"]').onclick = async (e) => {
    try { await navigator.clipboard.writeText(cite); e.target.textContent = "Copié ✓"; } catch { e.target.textContent = "Copie impossible"; }
  };
  card.querySelector('[data-a="pedia"]').onclick = () => { card.hidden = true; document.dispatchEvent(new CustomEvent("frciv:pedia", { detail: "Sources" })); };
  card.hidden = false;
  const cw = card.offsetWidth, ch = card.offsetHeight;
  let x = r.left + r.width / 2 - cw / 2, y = r.bottom + 8;
  if (y + ch > innerHeight - 8) y = r.top - ch - 8;
  card.style.left = Math.max(8, Math.min(innerWidth - cw - 8, x)) + "px";
  card.style.top = Math.max(8, y) + "px";
}
function cancel() { clearTimeout(timer); timer = 0; if (ring) ring.hidden = true; cur?.el.classList.remove("prov-target"); cur = null; }

export function initProvenance() {
  ensureDom();
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch" || e.target.closest(".prov-card")) return;
    const ctx = contextOf(e.target);
    if (cur && ctx && ctx.el === cur.el) return;
    cancel();
    if (!ctx) return;
    cur = ctx; ctx.el.classList.add("prov-target");
    ring.hidden = false; ring.classList.remove("go"); void ring.offsetWidth; ring.classList.add("go");
    timer = setTimeout(() => { ring.hidden = true; show(ctx); }, DELAY);
  });
  document.addEventListener("pointermove", (e) => { if (ring && !ring.hidden) { ring.style.left = e.clientX + 14 + "px"; ring.style.top = e.clientY + 14 + "px"; } });
  document.addEventListener("pointerout", (e) => {
    if (!cur) return;
    const to = e.relatedTarget;
    if (to && (cur.el.contains(to) || to.closest?.(".prov-card"))) return;
    cancel(); if (card && !card.hidden) hideSoon();
  });
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest(".prov-card")) { cancel(); if (card) card.hidden = true; } });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && card && !card.hidden) card.hidden = true; });
}

// Map hover: after 3 s on the same hex, the tooltip gains a source line for the active lens / population.
export function sourceLineFor(lensId) {
  const L = byId.get(lensId);
  const info = L ? fromLens(L) : { src: "INSEE — Recensement 2023 ; IGN — Corine Land Cover 2018" };
  const agg = L && !L.cat && M.level !== "hex" ? `<div class="tt-prov">∑ Agrégé : ${esc(aggMethod(L.id, M.level))}</div>` : "";
  return `<div class="tt-prov">📚 ${esc(info.src)}</div>${agg}`;
}
