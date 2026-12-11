// Panels, tooltip, lens dock & legend, search, national report.
import { W, fmt, pct, esc, REGION_COLORS, hk } from "./data.js";
import { S, TERRAIN, FEATURE, RES, WONDER, YIELD, shortName, sigEmoji } from "./render.js";
import { LENSES, QUICK, byId, prepareLens, formatLens, catFormat } from "./lenses.js";
import { MAILLES, M, maille, aggMethod, aggKind } from "./maille.js";
import { kidText } from "./help.js";
import { electionSection, bindElectionSection, NATIONAL_ELECTIONS, measuresFor } from "./elections.js";

let app; // {redraw, flyTo, select, setLens}
export function initUI(a) { app = a; }

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- helpers
const nat = () => W.nat;
function ratioTxt(v, ref) {
  if (v == null || ref == null || !ref) return "";
  const r = v / ref;
  const cls = r >= 1.1 ? "up" : r <= 0.9 ? "down" : "";
  return `<small class="${cls}">×${fmt.d1(r)} vs Fr.</small>`;
}
function kv(rows) {
  return `<div class="kv">${rows.filter(Boolean).map(([k, v]) => `<div class="k">${k}</div><div class="v">${v}</div>`).join("")}</div>`;
}
function sec(title, body) { return body ? `<div class="sec"><h3>${title}</h3>${body}</div>` : ""; }
function regionName(code) { return W.regionByCode.get(code)?.name ?? ""; }
function deptName(code) { return W.deptByCode.get(code)?.name ?? code; }

const PCS = [
  ["pcs_agri", "Agriculteurs", "🚜", "#7fc35a"], ["pcs_artisan", "Artisans, commerçants, chefs d'entreprise", "🛠", "#e0b14a"],
  ["pcs_cadre", "Cadres & prof. intellectuelles", "🔬", "#5ab0f0"], ["pcs_inter", "Professions intermédiaires", "📋", "#8fb7d8"],
  ["pcs_employe", "Employés", "🗂", "#c07be0"], ["pcs_ouvrier", "Ouvriers", "🔧", "#e0883a"],
];
const DIST_ICON = { campus: ["🔬", "#3d7fc0"], commerce: ["💰", "#c9a43a"], harbor: ["⚓", "#2f8fb0"], industry: ["⚙️", "#c06a2a"],
  power: ["⚡", "#d0b030"], leisure: ["🎡", "#c0508a"], theater: ["🎭", "#9a5ac0"], admin: ["🏛", "#7a8a9a"], health: ["⚕️", "#3aa070"], farm: ["🌾", "#6a9a3a"] };

export function openPanel(html) {
  const p = $("panel");
  p.innerHTML = html;
  p.hidden = false; p.scrollTop = 0;
  document.body.classList.add("panel-open");
  p.querySelector("[data-close]")?.addEventListener("click", () => app.select(null));
  p.querySelectorAll("[data-city]").forEach((el) => el.addEventListener("click", () => app.select({ type: "city", id: el.dataset.city }, true)));
  p.querySelectorAll("[data-dept]").forEach((el) => el.addEventListener("click", () => app.select({ type: "dept", id: el.dataset.dept }, true)));
  p.querySelectorAll("[data-wonder]").forEach((el) => el.addEventListener("click", () => app.select({ type: "wonder", id: +el.dataset.wonder }, true)));
  p.querySelectorAll("[data-lens]").forEach((el) => el.addEventListener("click", () => app.setLens(el.dataset.lens)));
  p.querySelectorAll("[data-explore]").forEach((el) => el.addEventListener("click", () => app.openExplorer(el.dataset.explore)));
  p.querySelectorAll("[data-duel]").forEach((el) => el.addEventListener("click", () => app.openDuel(el.dataset.duel)));
  p.querySelectorAll("[data-commune]").forEach((el) => el.addEventListener("click", () => app.select({ type: "commune", id: el.dataset.commune }, true)));
  bindElectionSection(p);
}
export function closePanel() { $("panel").hidden = true; document.body.classList.remove("panel-open"); }

function header(title, sub, tags = "") {
  return `<div class="ph"><button class="close icon-btn" data-close aria-label="Fermer">✕</button><h2>${title}</h2><div class="sub">${sub}</div>${tags ? `<div class="tags">${tags}</div>` : ""}</div>`;
}

// ---------------------------------------------------------------- city panel
export function cityYields(c) {
  return {
    food: c.jobs_agri, prod: (c.jobs_industry || 0) + (c.jobs_construction || 0), gold: c.gdp, sci: c.pcs_cadre,
    cult: c.mh, faith: c.mh_faith,
  };
}

export function showCity(id) {
  const c = W.cityById.get(id);
  if (!c) return;
  const N = nat();
  const y = cityYields(c);
  const natY = { food: N.jobs_agri, prod: N.jobs_industry + N.jobs_construction, gold: N.gdp, sci: N.pcs_cadre, cult: N.mh, faith: N.mh_faith };
  const popShare = c.pop / N.pop;
  const ybox = (k, v, label) => {
    const share = natY[k] ? v / natY[k] : null;
    const idx = share != null && popShare ? share / popShare : null;
    return `<div class="ybox" title="${YIELD[k].n} : ${label}"><div class="ic">${YIELD[k].e}</div><b>${k === "gold" ? fmt.meur(v) : fmt.big(v)}</b><small>${label}</small><small class="${idx > 1.1 ? "up" : idx < 0.9 ? "down" : ""}" title="Par habitant, comparé à la moyenne française (×${idx != null ? fmt.d1(idx) : "—"})">${idx != null ? (idx >= 1 ? "+" : "") + Math.round((idx - 1) * 100) + " % par hab." : ""}</small></div>`;
  };
  const yrow = `<div class="yrow">${ybox("food", y.food, "emplois agricoles")}${ybox("prod", y.prod, "emplois industrie+BTP")}${ybox("gold", y.gold, "PIB estimé")}${ybox("sci", y.sci, "cadres")}${ybox("cult", y.cult, "monuments")}${ybox("faith", y.faith, "édifices religieux")}</div>`;

  // citizens
  const totJobs = PCS.reduce((s, [k]) => s + (c[k] || 0), 0);
  const natJobs = PCS.reduce((s, [k]) => s + (N[k] || 0), 0);
  let best = null;
  const cit = PCS.map(([k, lab, ic, col]) => {
    const sh = totJobs ? (c[k] || 0) / totJobs : 0, nsh = (N[k] || 0) / natJobs;
    const lq = nsh ? sh / nsh : 0;
    if (!best || lq > best.lq) best = { k, lab, sh, nsh, lq };
    return `<div class="cit" title="${lab} : ${fmt.pct(sh * 100)} des emplois (France : ${fmt.pct(nsh * 100)})"><span>${ic}</span><div><div style="font-size:11.5px;color:var(--ink-2);margin-bottom:2px">${lab}</div><div class="bar"><i style="width:${Math.min(100, sh * 250)}%;background:${col}" data-lq="${lq.toFixed(2)}"></i><em style="left:${Math.min(100, nsh * 250)}%"></em></div></div><span class="n">${fmt.pct(sh * 100, 0)}</span></div>`;
  }).join("");
  const oneIn = (s) => Math.max(1, Math.round(1 / s));
  const callout = best && best.lq > 1.08 ? `<div class="callout">Ici, <b>1 emploi sur ${oneIn(best.sh)}</b> est occupé par des <b>${best.lab.toLowerCase()}</b>, contre 1 sur ${oneIn(best.nsh)} en France.</div>` : "";

  const dists = (c.districts || []).map((d) => {
    const [ic, col] = DIST_ICON[d.kind] || ["◆", "#888"];
    return `<div class="district"><div class="di" style="background:${col}">${ic}</div><div><b>${esc(d.label)}</b><small>${fmt.int(d.jobs)} salariés privés · ${esc(W.meta.na38[d.na38] || d.na38)}</small></div><div class="lq" title="Quotient de localisation : part de ce secteur dans l'emploi local rapportée à la part nationale">×${fmt.d1(d.lq)}</div></div>`;
  }).join("");
  const sigs = (c.signatures || []).map((s) => `<div class="district"><div class="di" style="background:#5a4320">${sigEmoji(s.title)}</div><div><b>${esc(s.title)}</b><small>${fmt.int(s.jobs)} salariés · ${esc(s.lib)} (APE ${s.ape})</small></div><div class="lq">×${fmt.d1(s.lq)}</div></div>`).join("");

  const ws = W.wonders.filter((w) => w.city === id && w.kind !== "ski" && w.kind !== "base").sort((a, b) => (WONDER[a.kind].p - WONDER[b.kind].p) || ((b.value || 0) - (a.value || 0)));
  const skis = W.wonders.filter((w) => w.city === id && w.kind === "ski").length;
  const wl = ws.slice(0, 14).map((w) => `<div class="witem" data-wonder="${w.id}"><span class="wi">${WONDER[w.kind].e}</span><span>${esc(w.name)}</span><small>${w.value ? fmt.big(w.value) + " " + (w.unit || "") : WONDER[w.kind].n}</small></div>`).join("") + (skis ? `<div class="witem"><span class="wi">⛷️</span><span>${skis} station${skis > 1 ? "s" : ""} de ski</span></div>` : "");

  const g12 = c.pop2012 ? (c.pop / c.pop2012 - 1) * 100 : null, g68 = c.pop1968 ? (c.pop / c.pop1968 - 1) * 100 : null;
  const ng12 = (N.pop / N.pop2012 - 1) * 100;
  const old = pct((c.pop_65_79 || 0) + (c.pop_80p || 0), c.pop);
  const unemp = pct(c.chomeurs, c.actifs), nunemp = pct(N.chomeurs, N.actifs);
  const bac5 = pct(c.dip_bac5, c.pop_nonscol), nbac5 = pct(N.dip_bac5, N.pop_nonscol);
  const mw = c.mw || {};
  const mwTxt = Object.entries(mw).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<span class="chip">${{ nuc: "⚛️ Nucléaire", hydro: "💧 Hydraulique", wind: "🌬️ Éolien", solar: "☀️ Solaire", fossil: "🛢️ Fossile", bio: "🌱 Bioénergies", other: "⚡ Autre" }[k] || k} ${fmt.int(v)} MW</span>`).join("");
  const tags = [
    `<span class="tag">Taille ${c.size}</span>`, `<span class="tag">#${c.rank} des aires d'attraction</span>`, `<span class="tag linkish duel-tag" data-duel="${c.id}">⚔️ Duel avec une autre ville</span>`,
    ...(c.signatures || []).map((s) => `<span class="tag blue">${sigEmoji(s.title)} ${esc(s.title)}</span>`),
  ].join("");
  const html = header(esc(shortName(c.name)),
    `Aire d'attraction de ${esc(c.centerName)} · ${c.ncom} communes · <span class="linkish" data-dept="${c.dep}">${esc(deptName(c.dep))}</span> · ${esc(regionName(c.reg))}`, tags)
    + sec("Richesses de la ville (rendements)", yrow)
    + sec("Les métiers de ceux qui y travaillent", `<div class="citizens">${cit}</div>${callout}`)
    + sec("Quartiers spécialisés", dists || `<div class="rank">Aucun secteur nettement surreprésenté : une économie diversifiée.</div>`)
    + (sigs ? sec("Spécialités emblématiques", sigs) : "")
    + sec("Démographie", kv([
      ["Population (2023)", fmt.int(c.pop)],
      ["Évolution depuis 2012", `<span class="${g12 > ng12 ? "up" : "down"}">${fmt.signed(g12)}</span> <small>Fr. ${fmt.signed(ng12)}</small>`],
      ["Évolution depuis 1968", fmt.signed(g68)],
      ["65 ans et plus", `${fmt.pct(old)} ${ratioTxt(old, pct(N.pop_65_79 + N.pop_80p, N.pop))}`],
      ["Naissances / décès (an)", `${fmt.int(c.births)} / ${fmt.int(c.deaths)}`],
      ["Superficie", `${fmt.int(c.area)} km²`],
    ]))
    + sec("Économie", kv([
      ["Emplois", fmt.int(c.jobs)],
      ["PIB estimé", `${fmt.meur(c.gdp)} <small>(${fmt.int(c.gdp * 1e6 / c.pop)} €/hab)</small>`],
      ["Niveau de vie médian", `${fmt.eur(c.med_income)} ${ratioTxt(c.med_income, N.med_income)}`],
      ["Taux de pauvreté", `${fmt.pct(c.poverty)} <small>Fr. ${fmt.pct(N.poverty)}</small>`],
      ["Chômage (recensement)", `${fmt.pct(unemp)} <small>Fr. ${fmt.pct(nunemp)}</small>`],
      ["Salaire net moyen (EQTP)", c.salary ? `${fmt.eur(c.salary)}/mois` : "—"],
      ["Établissements de 500+ salariés", fmt.int(c.estab_500p)],
    ]))
    + sec("Savoir", kv([
      ["Diplômés bac+5", `${fmt.pct(bac5)} ${ratioTxt(bac5, nbac5)}`],
      ["Sans diplôme", fmt.pct(pct(c.dip_none, c.pop_nonscol))],
      ["Étudiants (établissements publics)", fmt.int(c.students)],
    ]))
    + sec("Logement", kv([
      ["Logements", fmt.int(c.dw)],
      ["Résidences secondaires", `${fmt.pct(pct(c.dw_second, c.dw))} ${ratioTxt(pct(c.dw_second, c.dw), pct(N.dw_second, N.dw))}`],
      ["Logements vacants", fmt.pct(pct(c.dw_vacant, c.dw))],
      ["Locataires HLM", fmt.pct(pct(c.dw_social, c.dw_main))],
      ["Propriétaires", fmt.pct(pct(c.dw_owner, c.dw_main))],
    ]))
    + sec("Culture & tourisme", kv([
      ["Monuments historiques", fmt.int(c.mh)],
      ["dont édifices religieux / châteaux", `${fmt.int(c.mh_faith)} / ${fmt.int(c.mh_castle)}`],
      ["Entrées dans les musées", fmt.big(c.museum_visits)],
      ["Chambres d'hôtel / places de camping", `${fmt.int(c.hotel_rooms)} / ${fmt.int(c.camp_places)}`],
    ]))
    + (wl ? sec("Merveilles & sites", `<div class="wlist">${wl}</div>`) : "")
    + (mwTxt ? sec("Énergie installée", `<div class="chips">${mwTxt}</div>`) : "")
    + communeList(W.communes.filter((x) => x.aav === c.id), "Communes de plus de 30 000 habitants")
    + sec("Risques", kv([["Arrêtés de catastrophe naturelle (depuis 1982)", fmt.int(c.cn_catnat)]]));
  openPanel(html);
}

const CRIME = [["crime_viol", "Violences aux personnes"], ["crime_vol", "Vols contre les personnes"], ["crime_cambr", "Cambriolages de logements"],
  ["crime_veh", "Vols liés aux véhicules"], ["crime_degr", "Destructions, dégradations"], ["crime_stup", "Stupéfiants (usage, trafic)"], ["crime_escr", "Escroqueries"]];

function extraSections(x, ref, refName, isCommune) {
  const X = W.xnat;
  const vs = (v, r, f = fmt.d1) => `${f(v)}${r != null ? ` <small>${esc(refName)} ${f(r)}</small>` : ""}`;
  const R = (k) => (ref ? ref[k] : X[k]);
  const rRef = (k) => (ref ? ref[k] : X[k]);
  const immo = kv([
    ["Prix médian au m² (DVF)", x.dvf_m2 != null ? `${fmt.int(x.dvf_m2)} €/m² ${ratioTxt(x.dvf_m2, X.dvf_m2)}` : "n.d. (Alsace-Moselle hors DVF)"],
    ["dont appartements / maisons", `${fmt.int(x.dvf_app)} / ${fmt.int(x.dvf_mai)} €/m²`],
    ["Ventes (10 semestres)", fmt.int(x.dvf_n)],
    isCommune ? ["Loyer d'annonce appartement / maison", `${fmt.d1(x.loyer_app)} / ${fmt.d1(x.loyer_mai)} €/m²`] : ["Loyer d'annonce appartement", `${fmt.d1(x.loyer_app)} €/m²`],
    ["Quartiers prioritaires (QPV)", fmt.int(x.qpv)],
  ]) + (isCommune && x.qpv_list?.length ? `<div class="chips" style="margin-top:6px">${x.qpv_list.map((q) => `<span class="chip">${esc(q)}</span>`).join("")}</div>` : "");
  const crime = kv(CRIME.map(([k, l]) => [l, vs(x[k], rRef(k))]))
    + `<div class="rank" style="margin-top:4px">Faits enregistrés en ${W.xnat.crime_year} pour 1 000 habitants, au lieu des faits : villes‑centres, gares et lieux touristiques ressortent mécaniquement.</div>`;
  const vie = kv([
    x.maire ? ["Maire", `${esc(x.maire.nom)} <small>${x.maire.age} ans · ${esc(x.maire.csp)}</small>`] : null,
    !isCommune && x.maire_f != null ? ["Maires femmes", `${fmt.pct(x.maire_f)} <small>France ${fmt.pct(X.maire_f)}</small>`] : null,
    !isCommune && x.maire_age != null ? ["Âge moyen des maires", `${fmt.d1(x.maire_age)} ans`] : null,
    ["Conseillères municipales", `${fmt.pct(x.cm_f)} <small>France ${fmt.pct(X.cm_f)}</small>`],
    [`IPS moyen des écoles (${X.ips_year})`, `${fmt.d1(x.ips)} <small>France ${fmt.d1(X.ips)}</small>${isCommune && x.ips_n ? ` <small>· ${fmt.int(x.ips_n)} écoles dont ${fmt.int(x.ips_priv)} privées</small>` : ""}`],
    ["Locaux raccordables à la fibre", `${fmt.pct(x.fibre)} <small>France ${fmt.pct(X.fibre)}</small>`],
    isCommune ? ["Accidents corporels / an (2023‑25)", `${fmt.d1(x.acc_n)} <small>${fmt.d1(x.acc_tues)} tués, ${fmt.d1(x.acc_hosp)} hospitalisés</small>`]
      : ["Tués sur la route /100 000 hab./an", `${fmt.d1(x.acc_tues)} <small>France ${fmt.d1(X.acc_tues)}</small>`],
    isCommune ? ["Potentiel radon (1 à 3)", fmt.int(x.radon)] : ["Communes à potentiel radon élevé", fmt.pct(x.radon3)],
    ["Festivals recensés", fmt.int(x.fest)],
  ]) + (isCommune && x.festivals?.length ? `<div class="chips" style="margin-top:6px">${x.festivals.slice(0, 18).map(([n, d]) => `<span class="chip" title="${esc(d)}">🎪 ${esc(n)}</span>`).join("")}${x.festivals.length > 18 ? `<span class="chip">+ ${x.fest - 18}</span>` : ""}</div>` : "");
  return sec("Immobilier & logement", immo) + sec("Délinquance enregistrée", crime) + sec("Vie locale & services", vie);
}

function catalogSections(vals, refVals, refName) {
  if (!W.cat || !vals) return "";
  const groups = [...new Set(W.cat.indicators.map((m) => m.g))];
  return groups.map((g) => {
    const rows = W.cat.indicators.filter((m) => m.g === g).map((m) => {
      const f = catFormat(m.fmt), v = vals[m.id], r = refVals ? refVals[m.id] : null;
      if (v == null && !m.sum) return null;
      const rr = !m.sum && r != null ? ` <small>${esc(refName)} ${f(r)}</small>` : "";
      return [`<span class="linkish" data-lens="${m.id}" title="${esc(m.desc)}">${m.ic} ${esc(m.name)}</span>`, `${v == null ? "—" : f(v)}${rr}`];
    });
    return sec(g, kv(rows));
  }).join("");
}

function prenomsSection(p) {
  if (!p) return "";
  const decs = Object.keys(p).sort();
  return sec("Prénoms les plus donnés", `<table class="rtable">${decs.map((d) => `<tr><td class="rank">années ${d}</td><td>♀ ${esc((p[d].F || []).join(", "))}</td><td>♂ ${esc((p[d].M || []).join(", "))}</td></tr>`).join("")}</table><div class="rank">Naissances dans le département (fichier des prénoms INSEE).</div>`);
}

function communeList(list, title) {
  if (!list.length) return "";
  return sec(title, `<div class="wlist">${list.map((c) => `<div class="witem" data-commune="${c.code}"><span class="wi">🏘</span><span>${esc(c.name)}</span><small>${fmt.int(c.pop)} hab.</small></div>`).join("")}</div>`);
}

// ---------------------------------------------------------------- commune panel
export function showCommune(code) {
  const c = W.communeByCode.get(code);
  if (!c) return;
  const N = nat();
  const aav = c.aav ? W.cityById.get(c.aav) : null;
  const g12 = c.pop2012 ? (c.pop / c.pop2012 - 1) * 100 : null, ng12 = (N.pop / N.pop2012 - 1) * 100;
  const unemp = pct(c.chomeurs, c.actifs), bac5 = pct(c.dip_bac5, c.pop_nonscol), cad = pct(c.pcs_cadre, c.jobs);
  const old = pct((c.pop_65_79 || 0) + (c.pop_80p || 0), c.pop);
  const tags = `<span class="tag">#${c.rank} des communes</span><span class="tag">Taille ${c.size}</span>` + (aav ? `<span class="tag blue linkish" data-city="${aav.id}">Aire de ${esc(shortName(aav.name))}</span>` : "");
  const html = header(esc(c.name), `Commune (${c.code}) · <span class="linkish" data-dept="${c.dep}">${esc(deptName(c.dep))}</span> · ${esc(regionName(c.reg))}`, tags)
    + sec("Population", kv([
      ["Habitants (2023)", fmt.int(c.pop)],
      ["Évolution depuis 2012", `<span class="${g12 > ng12 ? "up" : "down"}">${fmt.signed(g12)}</span> <small>Fr. ${fmt.signed(ng12)}</small>`],
      ["Évolution depuis 1968", fmt.signed(c.pop1968 ? (c.pop / c.pop1968 - 1) * 100 : null)],
      ["Densité", `${fmt.int(c.pop / c.area_km2)} hab/km²`],
      ["65 ans et plus", `${fmt.pct(old)} ${ratioTxt(old, pct(N.pop_65_79 + N.pop_80p, N.pop))}`],
      ["Moins de 15 ans", fmt.pct(pct(c.pop_lt15, c.pop))],
    ]))
    + sec("Économie & société", kv([
      ["Emplois sur place", `${fmt.int(c.jobs)} <small>${fmt.d1(c.jobs / c.actifs)} par actif résident</small>`],
      ["Niveau de vie médian", `${fmt.eur(c.med_income)} ${ratioTxt(c.med_income, N.med_income)}`],
      ["Taux de pauvreté", `${fmt.pct(c.poverty)} <small>Fr. ${fmt.pct(N.poverty)}</small>`],
      ["Chômage (recensement)", `${fmt.pct(unemp)} <small>Fr. ${fmt.pct(pct(N.chomeurs, N.actifs))}</small>`],
      ["Cadres (% des emplois)", `${fmt.pct(cad)} ${ratioTxt(cad, pct(N.pcs_cadre, N.jobs))}`],
      ["Diplômés bac+5", `${fmt.pct(bac5)} ${ratioTxt(bac5, pct(N.dip_bac5, N.pop_nonscol))}`],
      ["Salaire net moyen", c.salary ? `${fmt.eur(c.salary)}/mois` : "—"],
    ]))
    + sec("Logement", kv([
      ["Logements", fmt.int(c.dw)], ["Locataires HLM", fmt.pct(pct(c.dw_social, c.dw_main))], ["Propriétaires", fmt.pct(pct(c.dw_owner, c.dw_main))],
      ["Résidences secondaires", fmt.pct(pct(c.dw_second, c.dw))], ["Logements vacants", fmt.pct(pct(c.dw_vacant, c.dw))],
    ]))
    + extraSections(c, W.deptByCode.get(c.dep), deptName(c.dep), true)
    + (c.flags?.length ? `<div class="sec"><div class="chips">${c.flags.map((f) => `<span class="tag blue">${esc(f)}</span>`).join("")}</div></div>` : "")
    + catalogSections(c.cat, W.deptByCode.get(c.dep)?.cat, deptName(c.dep))
    + `<div class="sec"><span class="linkish" data-explore="commune">📊 Comparer les ${W.communes.length} communes de plus de 30 000 hab. dans l'explorateur</span></div>`
    + electionSection("C:" + code, "D:" + c.dep, deptName(c.dep));
  openPanel(html);
}

export function communeTooltip(code) {
  const c = W.communeByCode.get(code);
  const e = W.el.res["C:" + code]?.["2022_pres_t1"];
  const top = e ? e.t.slice(0, 3).map((x) => `${esc(x[0])} ${fmt.d1(x[2])} %`).join(" · ") : "";
  return `<b>${esc(c.name)}</b> <span class="tt-sub">${esc(deptName(c.dep))}</span><div class="tt-sub">${fmt.int(c.pop)} hab. · ${fmt.eur(c.med_income)} niveau de vie médian</div>${top ? `<div class="tt-sub">Présidentielle 2022 T1 : ${top}</div>` : ""}${unitLine(c.q, c.r)}`;
}

// ---------------------------------------------------------------- hex panel
export function showHex(i) {
  const t = W.c.terrain[i], f = W.c.feature[i];
  const L = W.lens;
  const owner = W.c.aav[i] ? W.cityById.get(W.c.aav[i]) : null;
  const yv = ["food", "prod", "gold", "sci", "cult", "faith"].map((k) => `<div class="ybox"><div class="ic">${YIELD[k].e}</div><b>${W.c["y_" + k][i]}</b><small>${YIELD[k].n}</small></div>`).join("");
  const res = W.c.res[i].map((r) => `<span class="chip">${RES[r].e} ${RES[r].n}</span>`).join("");
  const ws = W.wonders.filter((w) => w.hex === i).map((w) => `<div class="witem" data-wonder="${w.id}"><span class="wi">${WONDER[w.kind].e}</span><span>${esc(w.name)}</span><small>${WONDER[w.kind].n}</small></div>`).join("");
  const forest = L.forest[i] ?? 0, farm = L.farm[i] ?? 0, vine = L.vine[i] ?? 0;
  const other = Math.max(0, 100 - forest - farm - vine);
  const lc = `<div class="minibar"><i style="width:${forest}%;background:#3f7a35"></i><i style="width:${farm}%;background:#c9b45f"></i><i style="width:${vine}%;background:#8a4a8a"></i><i style="width:${other}%;background:#7a7a72"></i></div>
    <div class="legend-row"><span style="--c:#3f7a35">Forêt ${fmt.pct(forest, 0)}</span><span style="--c:#c9b45f">Agricole ${fmt.pct(farm, 0)}</span><span style="--c:#8a4a8a">Vigne ${fmt.pct(vine, 0)}</span><span style="--c:#7a7a72">Autre ${fmt.pct(other, 0)}</span></div>`;
  const lensRow = (id) => { const l = byId.get(id); return [`<span class="linkish" data-lens="${id}">${l.ic} ${l.name}</span>`, formatLens(l, L[id][i])]; };
  const html = header(esc(W.c.name[i] || "Hexagone"),
    `${esc(W.c.cover?.[i] || TERRAIN[t]?.name || t)}${W.c.relief?.[i] ? " · " + esc(W.c.relief[i]) : ""}${W.c.epci?.[i] >= 0 ? " · " + esc(W.epci[W.c.epci[i]]) : ""} · <span class="linkish" data-dept="${W.c.dep[i]}">${esc(deptName(W.c.dep[i]))}</span>`,
    owner ? `<span class="tag linkish" data-city="${owner.id}">Territoire de ${esc(shortName(owner.name))}</span>` : `<span class="tag">Hors aire d'attraction</span>`)
    + (ws ? sec("Sur cette case", `<div class="wlist">${ws}</div>`) : "")
    + sec("Terrain", kv([["Altitude moyenne", `${fmt.int(L.elev[i])} m`], ["Point culminant", `${fmt.int(W.c.elev_max[i])} m`],
        W.terrByCode.get(W.c.terr?.[i]) ? ["Taille réelle de la case", `${String(W.terrByCode.get(W.c.terr[i]).hex_km).replace(".", ",")} km (cartouche agrandi ×${String(W.terrByCode.get(W.c.terr[i]).mag).replace(".", ",")})`] : null]) + lc)
    + (res ? sec("Ressources", `<div class="chips">${res}</div>`) : "")
    + (!(L.pop[i] > 0) ? `<div class="sec"><div class="callout">🏔️ <b>Zone naturelle presque inhabitée</b> : aucune commune n'a son centre sur cette case, donc pas de chiffres de population, d'emploi ou de revenus. Le climat et le relief restent mesurés.</div></div>`
      + sec("Climat", kv(W.cat.indicators.filter((m) => m.g === "Climat").slice(0, 8).map((m) => lensRow(m.id))))
      + sec("Rendements de la case (jeu)", `<div class="yrow">${yv}</div><div class="rank">Note de 0 à 5 par rapport aux autres cases (voir Almanach › Rendements).</div>`)
      : sec("Rendements de la case (jeu)", `<div class="yrow">${yv}</div><div class="rank">Note de 0 à 5 par rapport aux autres cases (voir Almanach › Rendements).</div>`)
    + sec("Indicateurs", kv([
      lensRow("dens"), [`👥 Habitants`, fmt.int(L.pop[i])], lensRow("growth"), lensRow("income"), lensRow("poverty"), lensRow("unemp"),
      lensRow("cadres"), lensRow("bac5"), lensRow("old"), lensRow("second"), lensRow("jobs"), lensRow("gdp"), lensRow("mh"), lensRow("beds"), lensRow("catnat"), lensRow("mw"),
      lensRow("dvf"), lensRow("loyer"), lensRow("crime_all"), lensRow("ips"), lensRow("fibre"), lensRow("acc_tues"), lensRow("maire_f"), lensRow("fest"),
      ...W.cat.indicators.map((m) => lensRow(m.id)),
    ].filter(([, v]) => v !== "n.d." && v !== "—"))));
  openPanel(html);
}

// ---------------------------------------------------------------- dept panel
export function showDept(code) {
  const d = W.deptByCode.get(code);
  if (!d) return;
  const N = nat();
  const cities = W.cities.filter((c) => c.dep === code).slice(0, 8);
  const gdpHab = d.gdp && d.pop ? d.gdp * 1e6 / d.pop : null;
  const nGdpHab = N.gdp * 1e6 / N.pop;
  const html = header(`${esc(d.name)} <span style="color:var(--muted);font-size:15px">(${code})</span>`, `Département · ${esc(regionName(d.reg))}`,
    `<span class="tag linkish" data-explore="dept">📊 Comparer dans l'explorateur</span>`)
    + sec("Rendements", kv([
      ["🪙 PIB " + (N.gdp_year || ""), `${fmt.meur(d.gdp)} <small>${fmt.int(gdpHab)} €/hab</small> ${ratioTxt(gdpHab, nGdpHab)}`],
      ["🌾 Emplois agricoles", `${fmt.int(d.jobs_agri)} ${ratioTxt(pct(d.jobs_agri, d.jobs), pct(N.jobs_agri, N.jobs))}`],
      ["⚙️ Emplois industrie + BTP", fmt.int((d.jobs_industry || 0) + (d.jobs_construction || 0))],
      ["🔬 Cadres", `${fmt.int(d.pcs_cadre)} ${ratioTxt(pct(d.pcs_cadre, d.jobs), pct(N.pcs_cadre, N.jobs))}`],
      ["🎭 Monuments historiques", fmt.int(d.mh)],
      ["⛪ Édifices religieux protégés", fmt.int(d.mh_faith)],
      ["⚡ Puissance électrique", `${fmt.int(d.mw)} MW${d.mw_nuc ? ` <small>dont ${fmt.int(d.mw_nuc)} nucléaire</small>` : ""}`],
    ]))
    + sec("Population & société", kv([
      ["Population", fmt.int(d.pop)], ["Évolution depuis 2012", fmt.signed(d.pop2012 ? (d.pop / d.pop2012 - 1) * 100 : null)],
      ["Densité", `${fmt.int(d.pop / d.area_km2)} hab/km²`], ["Niveau de vie médian", `${fmt.eur(d.med_income)} ${ratioTxt(d.med_income, N.med_income)}`],
      ["Pauvreté", fmt.pct(d.poverty)], ["Chômage", fmt.pct(pct(d.chomeurs, d.actifs))], ["Bac+5", fmt.pct(pct(d.dip_bac5, d.pop_nonscol))],
      ["65 ans et plus", fmt.pct(pct((d.pop_65_79 || 0) + (d.pop_80p || 0), d.pop))],
    ]))
    + sec("Territoire", kv([
      ["Superficie", `${fmt.int(d.area_km2)} km²`], ["Forêts", fmt.pct(d.forest)], ["Vignes", fmt.pct(d.vine)],
      ["Altitude moyenne / max", `${fmt.int(d.elev)} m / ${fmt.int(d.elev_max)} m`], ["Résidences secondaires", fmt.pct(pct(d.dw_second, d.dw))],
      ["Arrêtés CatNat", fmt.int(d.cn_catnat)],
    ]))
    + extraSections(d, null, "France", false)
    + catalogSections(d.cat, W.cat.nat, "France")
    + prenomsSection(d.prenoms)
    + sec("Principales aires d'attraction", `<div class="wlist">${cities.map((c) => `<div class="witem" data-city="${c.id}"><span class="wi">🏙</span><span>${esc(shortName(c.name))}</span><small>${fmt.int(c.pop)} hab.</small></div>`).join("")}</div>`)
    + communeList(W.communes.filter((c) => c.dep === code), "Communes de plus de 30 000 habitants")
    + electionSection("D:" + code, "FR", "France");
  openPanel(html);
}

// ---------------------------------------------------------------- wonder panel
export function showWonder(id) {
  const w = W.wonders[id];
  const K = WONDER[w.kind];
  const owner = w.city ? W.cityById.get(w.city) : null;
  const rows = [];
  if (w.value) rows.push(["Mesure", `${fmt.int(w.value)} ${w.unit || ""}${w.year ? ` <small>(${w.year})</small>` : ""}`]);
  if (w.gwh) rows.push(["Énergie injectée (12 mois)", `${fmt.int(w.gwh)} GWh`]);
  if (w.units) rows.push(["Unités", fmt.int(w.units)]);
  if (w.area) rows.push(["Superficie", `${fmt.int(w.area)} km²`]);
  if (w.elev) rows.push(["Altitude", `${fmt.int(w.elev)} m`]);
  if (w.iata) rows.push(["Code IATA", esc(w.iata)]);
  if (w.year && !w.value) rows.push(["Inscription", w.year]);
  if (w.where) rows.push(["Commune", esc(w.where)]);
  const RULE = {
    museum: "Merveille si le musée dépasse 250 000 entrées annuelles (30 musées les plus fréquentés, données Musées de France).",
    unesco: "Bien inscrit au patrimoine mondial de l'UNESCO (Wikidata P1435).",
    npark: "Parc national de France (Wikidata).", rpark: "Parc naturel régional (Wikidata).",
    univ: "Parmi les 20 établissements publics d'enseignement supérieur comptant le plus d'inscrits (SISE 2024-25).",
    nuclear: "Toute centrale nucléaire en service (registre ODRE).", dam: "Aménagement hydraulique d'au moins 300 MW.", thermal: "Centrale thermique d'au moins 300 MW.",
    windfarm: "Parc éolien d'au moins 300 MW.", solarfarm: "Centrale solaire d'au moins 300 MW.",
    airport: "Aéroport avec service commercial régulier (OurAirports).", station: "Parmi les 15 gares les plus fréquentées (SNCF).",
    cathedral: "Cathédrale (Wikidata).", port: "Grand port maritime (Wikidata).", base: "Base militaire (Wikidata).", ski: "Station de sports d'hiver (Wikidata).",
  };
  const html = header(`${K.e} ${esc(w.name)}`, K.n, owner ? `<span class="tag linkish" data-city="${owner.id}">${esc(shortName(owner.name))}</span>` : "")
    + sec("Fiche", kv(rows) + `<div class="callout">${RULE[w.kind] || ""}</div>` + (/^Q\d+$/.test(w.qid || "") ? `<p><a href="https://www.wikidata.org/wiki/${w.qid}" target="_blank" rel="noopener">Wikidata ${w.qid} ↗</a></p>` : ""));
  openPanel(html);
}

// ---------------------------------------------------------------- tooltip
export function showTooltip(x, y, html) {
  const t = $("tooltip");
  t.innerHTML = html; t.hidden = false;
  const r = t.getBoundingClientRect();
  let tx = x + 16, ty = y + 16;
  if (tx + r.width > innerWidth - 8) tx = x - r.width - 12;
  if (ty + r.height > innerHeight - 8) ty = y - r.height - 12;
  t.style.left = tx + "px"; t.style.top = ty + "px";
}
export function hideTooltip() { $("tooltip").hidden = true; }

export function hexTooltip(i) {
  const t = W.c.terrain[i], f = W.c.feature[i];
  const owner = W.c.aav[i] ? W.cityById.get(W.c.aav[i]) : null;
  const tz = W.terrByCode.get(W.c.terr?.[i]);
  const cover = W.c.cover?.[i] || TERRAIN[t]?.name, relief = W.c.relief?.[i];
  const pop = W.lens.pop[i];
  // aggregated lens: the territory comes first, the hex under the cursor in a footer
  const V = S.lens ? prepareLens(S.lens) : null;
  if (V?.level) {
    const u = V.units.gi[i], U = V.units.list[u];
    if (U) {
      const rk = V.rank[u], m = maille(V.level);
      return `<div class="tt-head"><b>${esc(U.name)}</b><span>${esc(U.sub)}</span></div>
        <div class="tt-big"><span>${esc(V.name)}${V.unitNote ? ` <i>${esc(V.unitNote)}</i>` : ""}</span><b>${esc(V.perHab ? V.ftick(V.gval[u]) : formatLens(V, V.gval[u]))}</b>${rk ? `<small>${rk}<sup>${rk === 1 ? "er" : "e"}</sup> sur ${V.nRanked} ${esc(m.name.toLowerCase())}${V.perHab && V.totals ? ` · ${esc(V.base.f(V.totals[u]))} au total (${esc(fmt.big(U.pop))} hab.)` : ""}</small>` : ""}</div>
        <div class="tt-foot">Sous le curseur : case de ${esc(W.c.name[i] || "—")}${pop > 0 ? ` (${fmt.int(pop)} hab.)` : ""} · <b>${esc(formatLens(V.base, W.lens[V.id][i]))}</b>${V.kind === "sum" ? " au total" : ""}</div>`;
    }
  }
  let h = `<div class="tt-head"><b>${esc(W.c.name[i] || "Hexagone")}</b><span>${esc(deptName(W.c.dep[i]))}${tz ? " · " + esc(tz.name) : ""}</span></div>
    <div class="tt-badge">${esc(cover)}${relief && relief !== "Plaine" ? ` · ${esc(relief)}` : ""} · ${fmt.int(W.lens.elev[i])} m</div>`;
  let right = "";
  if (S.lens) {
    const L = byId.get(S.lens);
    if (L.id === "territory") right = `<span>Aire</span><b>${owner ? esc(shortName(owner.name)) : "—"}</b>`;
    else if (L.id === "regions") right = `<span>Région</span><b>${esc(regionName(W.c.reg[i]))}</b>`;
    else right = `<span>${esc(L.name)}</span><b>${esc(formatLens(L, W.lens[L.id][i]))}</b>`;
  } else if (owner) right = `<span>Aire d'attraction</span><b>${esc(shortName(owner.name))}</b>`;
  h += `<div class="tt-grid"><div><span>Habitants</span><b>${pop > 0 ? fmt.int(pop) : "—"}</b></div>${right ? `<div class="tt-val">${right}</div>` : ""}</div>`;
  return h;
}

// one line "territory: value" for the tooltips of cities and communes, when the lens is aggregated
export function unitLine(q, r) {
  const V = S.lens ? prepareLens(S.lens) : null;
  if (!V?.level) return "";
  const i = W.idx.get(hk(q, r));
  const u = i != null ? V.units.gi[i] : -1;
  if (u < 0) return "";
  const pre = { epci: "Interco.", arr: "Arrond. de", dep: "Départ.", reg: "Région" }[V.level] || "";
  return `<div class="tt-unitline">▦ ${pre} ${esc(V.units.list[u].name)} : <b>${esc(formatLens(V, V.gval[u]))}</b> <span>· ${esc(V.name)}</span></div>`;
}

export function cityTooltip(id) {
  const c = W.cityById.get(id);
  const y = cityYields(c);
  return `<b>${esc(shortName(c.name))}</b> <span class="tt-sub">taille ${c.size}</span><div class="tt-sub">${fmt.int(c.pop)} hab. · ${fmt.eur(c.med_income)} niveau de vie médian</div>
  <div>🌾 ${fmt.big(y.food)} ⚙️ ${fmt.big(y.prod)} 🪙 ${fmt.meur(y.gold)} 🔬 ${fmt.big(y.sci)} 🎭 ${fmt.int(y.cult)} ⛪ ${fmt.int(y.faith)}</div>
  ${(c.signatures || []).length ? `<div class="tt-sub">${c.signatures.map((s) => sigEmoji(s.title) + " " + esc(s.title)).join(" · ")}</div>` : ""}${unitLine(c.q, c.r)}`;
}

export function wonderTooltip(id) {
  const w = W.wonders[id];
  return `<b>${WONDER[w.kind].e} ${esc(w.name)}</b><div class="tt-sub">${WONDER[w.kind].n}${w.value ? " · " + fmt.big(w.value) + " " + (w.unit || "") : ""}</div>`;
}

// ---------------------------------------------------------------- lenses UI
export function buildLensDock() {
  const q = $("lens-quick");
  q.innerHTML = QUICK.map((id) => { const l = byId.get(id); return `<button class="lens-btn" data-l="${id}" title="${l.name}">${l.ic} <span>${l.name}</span></button>`; }).join("");
  q.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => app.setLens(S.lens === b.dataset.l ? null : b.dataset.l)));
  const groups = [...new Set(LENSES.map((l) => l.g))];
  const pk = $("lens-picker");
  pk.innerHTML = `<button class="${S.lens ? "" : "active"}" data-l="" style="margin-bottom:4px">🗺 Terrain (aucune lentille)</button>` + groups.map((g) => `<h4>${g}</h4><div class="grid">${LENSES.filter((l) => l.g === g).map((l) => `<button data-l="${l.id}">${l.ic} ${l.name}<small>${l.src}</small></button>`).join("")}</div>`).join("");
  pk.insertAdjacentHTML("afterbegin", `<input id="lens-filter" type="search" placeholder="Filtrer les ${LENSES.length} lentilles…" style="width:100%;height:32px;border-radius:8px;border:1px solid var(--line);background:#0c141d;color:var(--ink);padding:0 10px;margin-bottom:4px">`);
  pk.querySelector("#lens-filter").addEventListener("input", (e) => {
    const q = e.target.value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    pk.querySelectorAll("button[data-l]").forEach((b) => { b.hidden = q && !b.textContent.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(q); });
    pk.querySelectorAll(".grid").forEach((g) => { const any = [...g.children].some((b) => !b.hidden); g.hidden = !any; g.previousElementSibling.hidden = !any; });
  });
  pk.insertAdjacentHTML("beforeend", "");
  pk.querySelector("#lens-filter").insertAdjacentHTML("afterend", `<h4>🗳 Élections</h4><div class="el-lens">
    <select id="el-e">${NATIONAL_ELECTIONS().slice().reverse().map((e) => `<option value="${e.id}">${esc(e.label)}</option>`).join("")}</select>
    <select id="el-m"></select>
    <select id="el-g"><option value="hex">par hexagone</option><option value="dep">par département</option></select>
    <button id="el-go" class="lens-btn active">Afficher</button></div>`);
  const fillM = () => { $("el-m").innerHTML = measuresFor($("el-e").value).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join(""); };
  $("el-e").onchange = fillM; fillM();
  $("el-go").onclick = () => { app.setLens(`el:${$("el-e").value}:${$("el-m").value}:${$("el-g").value}`); pk.hidden = true; };
  pk.querySelectorAll("button[data-l]").forEach((b) => b.addEventListener("click", () => { app.setLens(b.dataset.l || null); pk.hidden = true; }));
  $("btn-lenses").addEventListener("click", () => { pk.hidden = !pk.hidden; });
}

export function updateLensUI() {
  document.querySelectorAll("#lens-quick button, #lens-picker button").forEach((b) => b.classList.toggle("active", (b.dataset.l || null) === S.lens));
  const pill = $("maille-pill"), sel = $("maille-sel");
  if (pill) {
    if (!sel.options.length) { sel.innerHTML = MAILLES.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join(""); sel.onchange = () => app.setMaille(sel.value); }
    pill.hidden = !S.lens || !!byId.get(S.lens)?.cat;
    sel.value = M.level;
  }
  const lg = $("legend");
  if (!S.lens) { lg.hidden = true; return; }
  const L = prepareLens(S.lens);
  let body;
  if (L.catLegend) {
    body = `<div class="cats">${L.catLegend.map(([n, c]) => `<span class="legend-row"><span style="--c:${c}">${esc(n)}</span></span>`).join("")}</div>`;
  } else if (L.cat) {
    if (L.id === "regions") body = `<div class="cats">${W.regions.filter((r) => REGION_COLORS[r.code]).map((r) => `<span class="legend-row"><span style="--c:${REGION_COLORS[r.code]}">${esc(r.name)}</span></span>`).join("")}</div>`;
    else body = `<div class="ld">Couleur = aire d'attraction dominante. Gris : communes hors attraction des villes.</div>`;
  } else {
    const natRef = L.level && L.kind === "sum" && !L.perHab ? null : L.natRef ?? natLensRef(L.id);
    const tf = L.ftick || L.f, tn0 = natRef != null && L.t ? L.t(natRef) : null, hasMark = tn0 != null && tn0 >= 0 && tn0 <= 1;
    // with the France marker above the ramp, only the two ends are labelled below (no competing middle tick)
    const tk = hasMark ? [L.ticks[0], L.ticks[4]] : L.ticks.filter((_, k) => k % 2 === 0);
    // the scale is clipped (percentiles): say so on its ends when the extremes go beyond
    const vals = L.gval || W.lens[L.id] || [];
    let vmin = Infinity, vmax = -Infinity; for (const v of vals) if (v != null && isFinite(v)) { if (v < vmin) vmin = v; if (v > vmax) vmax = v; }
    const lab = (v, k) => (k === 0 && vmin < v - 1e-9 ? "≤ " : k === tk.length - 1 && vmax > v + 1e-9 ? "≥ " : "") + tf(v);
    const pos = hasMark ? Math.min(88, Math.max(12, tn0 * 100)) : 0;
    const mark = hasMark ? `<div class="nat-lab" style="left:${pos.toFixed(1)}%" title="Référence France (métropole et outre-mer)">France : ${esc(tf(natRef))}</div><i class="nat-mark" style="left:${(tn0 * 100).toFixed(1)}%"></i>` : "";
    body = mailleBar(L) + `<div class="ramp-wrap${hasMark ? " has-mark" : ""}">${mark}<div class="ramp" style="background:${L.gradient}"></div></div><div class="ticks">${tk.map((v, k) => `<span>${esc(lab(v, k))}</span>`).join("")}</div>${L.unitNote ? `<div class="src">Valeurs ${esc(L.unitNote)}</div>` : ""}${natRef != null && !hasMark ? `<div class="src">Référence France (métropole et outre-mer) : <b>${L.f(natRef)}</b></div>` : ""}` + mailleInfo(L);
  }
  if (L.cat) body += `<div class="maille-na">▦ Découpage : sans objet pour une carte par catégories</div>`;
  lg.innerHTML = `<div class="lt"><span>${L.ic} ${L.name}</span><button class="icon-btn" id="lg-close" aria-label="Fermer la lentille">✕</button></div><div class="kid">💡 <b>En clair :</b> ${esc(kidText(L))}</div>${body}<details class="ld-more"><summary>Définition exacte et source</summary><div class="ld">${L.desc}</div><div class="src">Source : ${L.src}</div></details>`;
  lg.hidden = false;
  $("lg-close").onclick = () => app.setLens(null);
  lg.querySelectorAll(".maille button").forEach((b) => (b.onclick = () => app.setMaille(b.dataset.m)));
  lg.querySelectorAll(".mesure button").forEach((b) => (b.onclick = () => app.setMesure(b.dataset.p)));
  lg.querySelectorAll("[data-unit]").forEach((b) => (b.onclick = () => app.select({ type: "hex", id: +b.dataset.unit }, true)));
}

// level selector ("Découpage") shown in the legend of every numeric lens
function mailleBar(L) {
  const cur = L.level || "hex";
  let h = `<div class="maille" data-help="maille"><span class="mt">Découpage</span><div class="seg" role="radiogroup" aria-label="Découpage de la carte">${MAILLES.map((m) =>
    `<button role="radio" aria-checked="${m.id === cur}" class="${m.id === cur ? "on" : ""}" data-m="${m.id}" title="${esc(m.tip)} (touche T)">${esc(m.short || m.name)}</button>`).join("")}</div></div>`;
  // totals (monuments, MW, PIB…) by territory: per inhabitant by default, the raw total on demand
  if (L.level && aggKind(L.id) === "sum" && L.id !== "pop") {
    h += `<div class="maille mesure"><span class="mt">Mesure</span><div class="seg" role="radiogroup" aria-label="Mesure">${[["hab", L.id === "gdp" ? "Par habitant" : "Pour 100 000 hab."], ["tot", "Total"]].map(([p, n]) =>
      `<button role="radio" aria-checked="${M.per === p}" class="${M.per === p ? "on" : ""}" data-p="${p}" title="${p === "hab" ? "Rapporté à la population : compare des territoires de tailles différentes" : "Total brut : les grands territoires ressortent par leur seule taille"}">${n}</button>`).join("")}</div></div>`;
  }
  return h;
}
function mailleInfo(L) {
  if (!L.level) return "";
  const m = maille(L.level), U = L.units.list;
  const ex = (u, ic, lab) => u >= 0 ? `<button class="unit-x" data-unit="${U[u].rep}" title="${lab} : aller à ${esc(U[u].name)}">${ic} ${esc(U[u].name)} <b>${esc(L.f(L.gval[u]))}</b></button>` : "";
  const nd = U.length - L.nRanked;
  return `<div class="maille-x">${ex(L.gMax, "🥇", "Valeur la plus haute")}${ex(L.gMin, "🧊", "Valeur la plus basse")}</div>
    <div class="src">${L.nRanked} ${esc(m.name.toLowerCase())}${nd > 0 ? ` (${nd} sans donnée)` : ""} · ${esc(aggMethod(L.id, L.level))}.</div>`;
}

function natLensRef(id) {
  const N = nat(), X = W.xnat;
  const crimeAll = ["crime_viol", "crime_vol", "crime_cambr", "crime_veh", "crime_degr", "crime_stup", "crime_escr"].reduce((s, k) => s + (X[k] || 0), 0);
  const xm = { dvf: X.dvf_m2, loyer: X.loyer_app, crime_all: crimeAll, crime_viol: X.crime_viol, crime_cambr: X.crime_cambr, crime_vol: X.crime_vol,
    crime_stup: X.crime_stup, crime_escr: X.crime_escr, acc_tues: X.acc_tues, ips: X.ips, fibre: X.fibre, maire_f: X.maire_f, cm_f: X.cm_f };
  if (xm[id] != null) return xm[id];
  const m = {
    dens: N.pop / N.area_km2, growth: (N.pop / N.pop2012 - 1) * 100, growth68: (N.pop / N.pop1968 - 1) * 100,
    income: N.med_income, poverty: N.poverty, unemp: pct(N.chomeurs, N.actifs), bac5: pct(N.dip_bac5, N.pop_nonscol),
    nodip: pct(N.dip_none, N.pop_nonscol), cadres: pct(N.pcs_cadre, N.jobs), ouvriers: pct(N.pcs_ouvrier, N.jobs),
    old: pct(N.pop_65_79 + N.pop_80p, N.pop), young: pct(N.pop_lt15, N.pop), second: pct(N.dw_second, N.dw), vacant: pct(N.dw_vacant, N.dw),
    social: pct(N.dw_social, N.dw_main), industry: pct(N.jobs_industry, N.jobs), agri: pct(N.jobs_agri, N.jobs), public: pct(N.jobs_public, N.jobs),
    doctors: N.bpe_doctor / N.pop * 1e4, natbal: (N.births - N.deaths) / N.pop * 1000, jobratio: N.jobs / N.actifs,
  };
  return m[id] ?? null;
}

// ---------------------------------------------------------------- top bar & report
export function buildTopbar() {
  const N = nat();
  const items = [
    ["pop", "👥", fmt.big(N.pop), "habitants"],
    ["gold", "🪙", fmt.meur(N.gdp), `PIB ${N.gdp_year}`],
    ["food", "🌾", fmt.big(N.jobs_agri), "agriculteurs"],
    ["prod", "⚙️", fmt.big(N.jobs_industry + N.jobs_construction), "industrie+BTP"],
    ["sci", "🔬", fmt.big(N.pcs_cadre), "cadres"],
    ["cult", "🎭", fmt.big(N.mh), "monuments"],
    ["faith", "⛪", fmt.big(N.mh_faith), "lieux de foi"],
    ["power", "⚡", fmt.big(Object.values(N.mw || {}).reduce((a, b) => a + b, 0)) + " MW", "électricité"],
  ];
  $("yields").innerHTML = items.map(([k, ic, v, lab]) => `<button class="yield" data-y="${k}" title="Classement des villes : ${lab}"><span class="ic">${ic}</span><b>${v}</b><small>${lab}</small></button>`).join("");
  $("yields").querySelectorAll(".yield").forEach((b) => b.addEventListener("click", () => showReport(b.dataset.y)));
  $("turn").textContent = `Recensement 2023 · ${W.meta.counts.cities} cités · ${fmt.int(W.meta.counts.hexes)} cases`;
}

const REPORT = {
  pop: ["👥 Population", (c) => c.pop, fmt.int],
  gold: ["🪙 Or — PIB estimé", (c) => c.gdp, fmt.meur],
  food: ["🌾 Nourriture — emplois agricoles", (c) => c.jobs_agri, fmt.int],
  prod: ["⚙️ Production — emplois industrie + BTP", (c) => (c.jobs_industry || 0) + (c.jobs_construction || 0), fmt.int],
  sci: ["🔬 Science — cadres", (c) => c.pcs_cadre, fmt.int],
  cult: ["🎭 Culture — monuments historiques", (c) => c.mh, fmt.int],
  faith: ["⛪ Foi — édifices religieux protégés", (c) => c.mh_faith, fmt.int],
  power: ["⚡ Puissance électrique installée", (c) => Object.values(c.mw || {}).reduce((a, b) => a + b, 0), (v) => fmt.int(v) + " MW"],
};
export function showReport(k) {
  const [title, get, f] = REPORT[k];
  const rows = W.cities.map((c) => [c, get(c) || 0]).sort((a, b) => b[1] - a[1]).slice(0, 20);
  const max = rows[0][1] || 1;
  const totalAll = W.cities.reduce((s, c) => s + (get(c) || 0), 0);
  const r = $("report");
  r.innerHTML = `<button class="close icon-btn" aria-label="Fermer">✕</button><h3>${title}</h3><div class="rank">Les 20 premières aires d'attraction. Les 20 réunies : ${fmt.pct(100 * rows.reduce((s, x) => s + x[1], 0) / totalAll, 0)} du total des aires.</div>
  <table class="rtable">${rows.map(([c, v], j) => `<tr data-city="${c.id}"><td class="rank">${j + 1}</td><td>${esc(shortName(c.name))}</td><td style="width:35%"><div class="bar" style="width:${(100 * v) / max}%"></div></td><td>${f(v)}</td></tr>`).join("")}</table>`;
  r.hidden = false;
  r.querySelector(".close").onclick = () => (r.hidden = true);
  r.querySelectorAll("tr").forEach((tr) => tr.addEventListener("click", () => { r.hidden = true; app.select({ type: "city", id: tr.dataset.city }, true); }));
}

// ---------------------------------------------------------------- search
export function initSearch() {
  const inp = $("search-input"), box = $("search-results");
  const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const items = [
    ...W.cities.map((c) => ({ t: "city", id: c.id, label: shortName(c.name), sub: `${fmt.int(c.pop)} hab.`, ic: "🏙", w: c.pop })),
    ...W.communes.map((c) => ({ t: "commune", id: c.code, label: c.name, sub: `commune · ${fmt.int(c.pop)} hab.`, ic: "🏘", w: c.pop * 0.9 })),
    ...W.depts.map((d) => ({ t: "dept", id: d.code, label: d.name, sub: `département ${d.code}`, ic: "🗺", w: 5e6 })),
    ...W.wonders.filter((w) => w.kind !== "ski" && w.kind !== "base").map((w) => ({ t: "wonder", id: w.id, label: w.name, sub: WONDER[w.kind].n, ic: WONDER[w.kind].e, w: w.value || 1000 })),
  ].map((x) => ({ ...x, n: norm(x.label) }));
  let sel = 0, cur = [];
  const render = () => {
    box.innerHTML = cur.map((x, j) => `<div class="sr ${j === sel ? "sel" : ""}" data-j="${j}"><span class="si">${x.ic}</span><span>${esc(x.label)}</span><small>${esc(x.sub)}</small></div>`).join("");
    box.querySelectorAll(".sr").forEach((el) => el.addEventListener("mousedown", (e) => { e.preventDefault(); go(cur[+el.dataset.j]); }));
    const r = inp.getBoundingClientRect();
    box.style.left = Math.max(8, Math.min(r.left, innerWidth - 390)) + "px";
    box.hidden = !cur.length;
  };
  const go = (x) => { if (!x) return; box.hidden = true; inp.value = ""; inp.blur(); app.select({ type: x.t, id: x.id }, true); };
  inp.addEventListener("input", () => {
    const q = norm(inp.value.trim());
    if (!q) { cur = []; render(); return; }
    cur = items.filter((x) => x.n.includes(q)).sort((a, b) => (b.n.startsWith(q) - a.n.startsWith(q)) || b.w - a.w).slice(0, 12);
    sel = 0; render();
  });
  inp.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { sel = Math.min(cur.length - 1, sel + 1); render(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { sel = Math.max(0, sel - 1); render(); e.preventDefault(); }
    else if (e.key === "Enter") go(cur[sel]);
    else if (e.key === "Escape") { inp.value = ""; cur = []; render(); inp.blur(); }
  });
  inp.addEventListener("blur", () => setTimeout(() => (box.hidden = true), 150));
}
