// Lens catalogue: each lens recolours the hexes by one real indicator.
import { W, fmt } from "./data.js";
import { M, units, aggregate, perHab, perHabFormat } from "./maille.js";

const SEQ = ["#1b1036", "#4a1c6e", "#86246d", "#c13d55", "#ec6a2c", "#f9b02a", "#f7ef8a"]; // inferno-like, perceptual
const DIV = ["#2b5fa8", "#6fa2d6", "#c4dcef", "#f2eee2", "#f3c39a", "#e0794b", "#b8322a"];
const GREEN = ["#2a2a1e", "#3f4a24", "#4f6f2c", "#5f9437", "#7bb84a", "#a9d86a"];
const BLUE = ["#1d2433", "#24405e", "#2c5e8c", "#3f82b8", "#6eaee0", "#b4dcf7"];
const PURPLE = ["#21192e", "#3a2856", "#573a82", "#7a4fad", "#a571d0", "#d6a8f0"];
const FIRE = ["#231a17", "#4a2618", "#7c3416", "#b4471b", "#e0702a", "#f9b04a"];
const ELEV = ["#3d6b3a", "#7f9b4f", "#c8c07a", "#b8955a", "#8a6a4a", "#a89e98", "#f2f2f2"];

const P = (v) => fmt.pct(v);
const I = (v) => fmt.int(v);

// group, id, name, desc, unit formatter, palette, options
export const LENSES = [
  { id: "dens", g: "Population", name: "Densité", ic: "👥", desc: "Habitants par km² (recensement 2023, population municipale rapportée à la surface d'un hexagone de 86,6 km²).", f: (v) => `${I(v)} hab/km²`, pal: SEQ, log: true, src: "INSEE RP 2023" },
  { id: "growth", g: "Population", name: "Croissance 2012‑2023", ic: "📈", desc: "Évolution de la population entre les recensements 2012 et 2023.", f: (v) => fmt.signed(v), pal: DIV, div: 0, clip: 25, src: "INSEE RP 2012, 2023" },
  { id: "growth68", g: "Population", name: "Croissance depuis 1968", ic: "🕰", desc: "Évolution de la population depuis le recensement de 1968 : exode rural et périurbanisation.", f: (v) => fmt.signed(v), pal: DIV, div: 0, clip: 150, src: "INSEE séries historiques" },
  { id: "old", g: "Population", name: "65 ans et plus", ic: "👴", desc: "Part des habitants âgés de 65 ans ou plus.", f: P, pal: PURPLE, src: "INSEE RP 2023" },
  { id: "young", g: "Population", name: "Moins de 15 ans", ic: "🧒", desc: "Part des habitants de moins de 15 ans.", f: P, pal: GREEN, src: "INSEE RP 2023" },
  { id: "natbal", g: "Population", name: "Solde naturel", ic: "🍼", desc: "Naissances moins décès, pour 1 000 habitants (état civil, dernière année).", f: (v) => fmt.signed(v, " ‰"), pal: DIV, div: 0, clip: 12, src: "INSEE état civil" },

  { id: "gdp", g: "Économie", name: "Or (PIB)", ic: "🪙", desc: "PIB du département (Eurostat, NUTS 3) réparti au prorata des emplois de chaque commune. C'est le rendement Or.", f: (v) => fmt.meur(v), pal: FIRE, log: true, src: "Eurostat nama_10r_3gdp + INSEE emplois" },
  { id: "jobs", g: "Économie", name: "Emplois", ic: "💼", desc: "Nombre d'emplois au lieu de travail.", f: I, pal: SEQ, log: true, src: "INSEE RP 2023" },
  { id: "jobratio", g: "Économie", name: "Pôles d'emploi", ic: "🧲", desc: "Emplois sur place rapportés aux actifs résidents : > 1 attire des navetteurs, < 1 est résidentiel.", f: (v) => fmt.d1(v), pal: DIV, div: 1, clip: 1.2, src: "INSEE RP 2023" },
  { id: "unemp", g: "Économie", name: "Chômage", ic: "📉", desc: "Chômeurs parmi les actifs de 15 à 64 ans (au sens du recensement).", f: P, pal: SEQ, src: "INSEE RP 2023" },
  { id: "cadres", g: "Économie", name: "Cadres", ic: "🔬", desc: "Part des emplois occupés par des cadres et professions intellectuelles supérieures. Base du rendement Science.", f: P, pal: BLUE, src: "INSEE RP 2023" },
  { id: "ouvriers", g: "Économie", name: "Ouvriers", ic: "🔧", desc: "Part des emplois occupés par des ouvriers.", f: P, pal: FIRE, src: "INSEE RP 2023" },
  { id: "industry", g: "Économie", name: "Industrie", ic: "🏭", desc: "Part des emplois dans l'industrie (manufacturière, extractive, énergie).", f: P, pal: FIRE, src: "INSEE RP 2023" },
  { id: "agri", g: "Économie", name: "Agriculture", ic: "🚜", desc: "Part des emplois dans l'agriculture, la sylviculture et la pêche.", f: P, pal: GREEN, src: "INSEE RP 2023" },
  { id: "public", g: "Économie", name: "Secteur public", ic: "🏛", desc: "Part des emplois dans l'administration, l'enseignement, la santé et l'action sociale.", f: P, pal: BLUE, src: "INSEE RP 2023" },

  { id: "income", g: "Société", name: "Niveau de vie", ic: "💶", desc: "Niveau de vie médian (revenu disponible par unité de consommation), moyenne des médianes communales pondérée par la population.", f: (v) => fmt.eur(v), pal: SEQ, src: "INSEE Filosofi 2023" },
  { id: "poverty", g: "Société", name: "Pauvreté", ic: "🥖", desc: "Taux de pauvreté au seuil de 60 % du niveau de vie médian (communes où il est publié).", f: P, pal: FIRE, src: "INSEE Filosofi 2023" },
  { id: "bac5", g: "Société", name: "Diplômés bac+5", ic: "🎓", desc: "Part des 15 ans et plus non scolarisés titulaires d'un diplôme de niveau bac+5 ou plus.", f: P, pal: BLUE, src: "INSEE RP 2023" },
  { id: "nodip", g: "Société", name: "Sans diplôme", ic: "📕", desc: "Part des 15 ans et plus non scolarisés sans diplôme ou avec le seul certificat d'études.", f: P, pal: FIRE, src: "INSEE RP 2023" },
  { id: "social", g: "Société", name: "Logement social", ic: "🏢", desc: "Part des résidences principales louées vides dans le parc HLM.", f: P, pal: PURPLE, src: "INSEE RP 2023" },
  { id: "doctors", g: "Société", name: "Médecins", ic: "🩺", desc: "Médecins généralistes pour 10 000 habitants (base permanente des équipements).", f: (v) => fmt.d1(v), pal: GREEN, clip: 25, src: "INSEE BPE 2025" },

  { id: "elev", g: "Territoire", name: "Altitude", ic: "⛰", desc: "Altitude moyenne de l'hexagone (modèle numérique de terrain).", f: (v) => `${I(v)} m`, pal: ELEV, src: "AWS Terrain Tiles (SRTM/EU-DEM)" },
  { id: "forest", g: "Territoire", name: "Forêts", ic: "🌲", desc: "Part de la surface en forêts (Corine Land Cover 311-313).", f: P, pal: GREEN, src: "Corine Land Cover 2018 (IGN)" },
  { id: "farm", g: "Territoire", name: "Terres agricoles", ic: "🌾", desc: "Part de la surface en terres arables, prairies et mosaïques agricoles.", f: P, pal: GREEN, src: "Corine Land Cover 2018 (IGN)" },
  { id: "vine", g: "Territoire", name: "Vignobles", ic: "🍷", desc: "Part de la surface en vignes (Corine 221).", f: P, pal: PURPLE, log: true, src: "Corine Land Cover 2018 (IGN)" },
  { id: "second", g: "Territoire", name: "Résidences secondaires", ic: "🏖", desc: "Part des logements qui sont des résidences secondaires ou occasionnelles.", f: P, pal: SEQ, src: "INSEE RP 2023" },
  { id: "vacant", g: "Territoire", name: "Logements vacants", ic: "🏚", desc: "Part des logements vacants.", f: P, pal: FIRE, src: "INSEE RP 2023" },

  { id: "beds", g: "Culture", name: "Tourisme", ic: "🧳", desc: "Lits touristiques marchands : chambres d'hôtel ×2 + emplacements de camping ×3.", f: I, pal: SEQ, log: true, src: "INSEE capacité d'hébergement 2025" },
  { id: "mh", g: "Culture", name: "Monuments historiques", ic: "🏰", desc: "Nombre d'immeubles protégés au titre des monuments historiques. Base du rendement Culture.", f: I, pal: PURPLE, log: true, src: "Base Mérimée" },
  { id: "faith", g: "Culture", name: "Foi", ic: "⛪", desc: "Édifices religieux protégés (églises, chapelles, abbayes, cathédrales…). C'est le rendement Foi.", f: I, pal: PURPLE, log: true, src: "Base Mérimée" },
  { id: "castle", g: "Culture", name: "Châteaux & forts", ic: "🏯", desc: "Châteaux, forts, citadelles et enceintes protégés.", f: I, pal: FIRE, log: true, src: "Base Mérimée" },
  { id: "museum", g: "Culture", name: "Musées", ic: "🖼", desc: "Entrées annuelles dans les Musées de France (dernière année connue).", f: fmt.big, pal: PURPLE, log: true, src: "Ministère de la Culture" },
  { id: "students", g: "Culture", name: "Étudiants", ic: "🎓", desc: "Étudiants inscrits dans les établissements publics (au siège de l'établissement).", f: I, pal: BLUE, log: true, src: "MESR SISE 2024-25" },
  { id: "rail", g: "Culture", name: "Gares", ic: "🚉", desc: "Voyageurs annuels des gares SNCF de l'hexagone.", f: fmt.big, pal: BLUE, log: true, src: "SNCF fréquentation des gares" },

  { id: "catnat", g: "Risques & énergie", name: "Catastrophes naturelles", ic: "🌪", desc: "Arrêtés de catastrophe naturelle par commune depuis 1982 (moyenne des communes de l'hexagone).", f: (v) => fmt.d1(v), pal: FIRE, src: "GASPAR / Géorisques" },
  { id: "flood", g: "Risques & énergie", name: "Inondations", ic: "🌊", desc: "Arrêtés CatNat inondation, coulée de boue ou submersion, par commune.", f: (v) => fmt.d1(v), pal: BLUE, src: "GASPAR / Géorisques" },
  { id: "drought", g: "Risques & énergie", name: "Sécheresse", ic: "🏜", desc: "Arrêtés CatNat sécheresse (retrait-gonflement des argiles), par commune.", f: (v) => fmt.d1(v), pal: FIRE, src: "GASPAR / Géorisques" },
  { id: "mw", g: "Risques & énergie", name: "Production électrique", ic: "⚡", desc: "Puissance électrique installée (MW), toutes filières.", f: (v) => `${I(v)} MW`, pal: FIRE, log: true, src: "ODRE registre national 2024" },
  { id: "renew", g: "Risques & énergie", name: "Renouvelables", ic: "🌬", desc: "Puissance installée hydraulique, éolienne, solaire et bioénergies (MW).", f: (v) => `${I(v)} MW`, pal: GREEN, log: true, src: "ODRE registre national 2024" },

  { id: "dvf", g: "Immobilier", name: "Prix au m²", ic: "🏠", desc: "Prix médian de vente au m² des appartements et maisons (moyenne des médianes communales pondérée par le nombre de ventes), sur les 10 derniers semestres. Alsace-Moselle absente de DVF.", f: (v) => `${I(v)} €/m²`, pal: SEQ, log: true, src: "DVF (DGFiP) via data.gouv.fr" },
  { id: "loyer", g: "Immobilier", name: "Loyer appartement", ic: "🔑", desc: "Loyer d'annonce prédit au m², charges comprises, pour un appartement type (2025).", f: (v) => `${fmt.d1(v)} €/m²`, pal: SEQ, src: "Carte des loyers 2025 (MTE)" },
  { id: "loyer_mai", g: "Immobilier", name: "Loyer maison", ic: "🏡", desc: "Loyer d'annonce prédit au m², charges comprises, pour une maison type (2025).", f: (v) => `${fmt.d1(v)} €/m²`, pal: SEQ, src: "Carte des loyers 2025 (MTE)" },
  { id: "qpv", g: "Immobilier", name: "Quartiers prioritaires", ic: "🏘", desc: "Nombre de quartiers prioritaires de la politique de la ville (2024) dans les communes de l'hexagone.", f: I, pal: PURPLE, clip: 8, src: "ANCT, QPV 2024" },

  { id: "crime_all", g: "Sécurité", name: "Délinquance enregistrée", ic: "🚨", desc: "Faits enregistrés par la police et la gendarmerie en 2025 (violences, vols, cambriolages, véhicules, dégradations, stupéfiants, escroqueries) pour 1 000 habitants. Mesure l'activité des services sur le lieu des faits, pas le lieu de résidence : les villes-centres, gares et lieux touristiques ressortent mécaniquement. Petites communes non diffusées (secret statistique).", f: (v) => `${fmt.d1(v)} ‰`, pal: FIRE, log: true, src: "SSMSI, base communale 2025" },
  { id: "crime_viol", g: "Sécurité", name: "Violences aux personnes", ic: "✊", desc: "Violences physiques (intrafamiliales et hors cadre familial) et violences sexuelles enregistrées, pour 1 000 habitants (2025).", f: (v) => `${fmt.d1(v)} ‰`, pal: FIRE, src: "SSMSI, base communale 2025" },
  { id: "crime_cambr", g: "Sécurité", name: "Cambriolages", ic: "🔓", desc: "Cambriolages de logements enregistrés, pour 1 000 habitants (2025).", f: (v) => `${fmt.d1(v)} ‰`, pal: FIRE, src: "SSMSI, base communale 2025" },
  { id: "crime_vol", g: "Sécurité", name: "Vols", ic: "👜", desc: "Vols avec ou sans violence contre des personnes, pour 1 000 habitants (2025).", f: (v) => `${fmt.d1(v)} ‰`, pal: FIRE, log: true, src: "SSMSI, base communale 2025" },
  { id: "crime_stup", g: "Sécurité", name: "Stupéfiants", ic: "💊", desc: "Infractions d'usage et de trafic de stupéfiants enregistrées, pour 1 000 habitants (2025). Reflète largement l'activité des forces de l'ordre.", f: (v) => `${fmt.d1(v)} ‰`, pal: FIRE, log: true, src: "SSMSI, base communale 2025" },
  { id: "crime_escr", g: "Sécurité", name: "Escroqueries", ic: "💳", desc: "Escroqueries et fraudes aux moyens de paiement, pour 1 000 habitants (2025, lieu d'enregistrement).", f: (v) => `${fmt.d1(v)} ‰`, pal: FIRE, src: "SSMSI, base communale 2025" },
  { id: "acc_tues", g: "Sécurité", name: "Tués sur la route", ic: "🚗", desc: "Personnes tuées dans un accident corporel de la circulation survenu dans la commune, par an (moyenne 2023‑2025), pour 100 000 habitants.", f: (v) => fmt.d1(v), pal: FIRE, clip: 40, src: "ONISR, fichiers BAAC 2023-2025" },

  { id: "ips", g: "Services", name: "IPS des écoles", ic: "🏫", desc: "Indice de position sociale moyen des écoles (2024-25) : 50 à 160 environ, construit à partir des professions des parents. Plus il est haut, plus le milieu social est favorisé.", f: (v) => fmt.d1(v), pal: BLUE, src: "Éducation nationale, IPS des écoles" },
  { id: "fibre", g: "Services", name: "Fibre optique", ic: "🌐", desc: "Part des locaux (logements et entreprises) raccordables à la fibre jusqu'à l'abonné (FttH), 2ᵉ trimestre 2026.", f: P, pal: BLUE, src: "ARCEP, observatoire du très haut débit" },
  { id: "maire_f", g: "Services", name: "Maires femmes", ic: "👩‍⚖️", desc: "Part des communes de l'hexagone dirigées par une maire (mandature 2026).", f: (v) => fmt.pct(v, 0), pal: PURPLE, src: "Répertoire national des élus" },
  { id: "cm_f", g: "Services", name: "Conseillères municipales", ic: "🗳", desc: "Part des femmes parmi les conseillers municipaux (2026). La parité est obligatoire dans les communes de 1 000 habitants et plus.", f: P, pal: PURPLE, src: "Répertoire national des élus" },
  { id: "maire_age", g: "Services", name: "Âge des maires", ic: "🎂", desc: "Âge moyen des maires (pondéré par la population des communes), novembre 2026.", f: (v) => `${fmt.d1(v)} ans`, pal: SEQ, src: "Répertoire national des élus" },
  { id: "fest", g: "Services", name: "Festivals", ic: "🎪", desc: "Nombre de festivals recensés par le ministère de la Culture dans les communes de l'hexagone.", f: I, pal: PURPLE, log: true, src: "Ministère de la Culture, liste des festivals" },
  { id: "radon", g: "Services", name: "Potentiel radon", ic: "☢️", desc: "Potentiel radon des sols, de 1 (faible) à 3 (significatif), moyenne pondérée par la population.", f: (v) => fmt.d1(v), pal: FIRE, src: "ASN / IRSN" },

  { id: "territory", g: "Carte", name: "Aires urbaines", ic: "🏙", desc: "Chaque hexagone colorié selon l'aire d'attraction de ville (INSEE 2020) qui y domine : le territoire de chaque cité.", cat: true, src: "INSEE AAV 2020" },
  { id: "regions", g: "Carte", name: "Régions", ic: "🗺", desc: "Les 13 régions métropolitaines, comme autant de civilisations.", cat: true, src: "INSEE COG" },
];

const PALS = { seq: SEQ, fire: FIRE, blue: BLUE, green: GREEN, purple: PURPLE };
export function catFormat(fmtKind) {
  return {
    int: (v) => I(v), d1: (v) => fmt.d1(v), pct: (v) => fmt.pct(v), eur: (v) => `${I(v)} €/hab`, temp: (v) => `${fmt.d1(v)} °C`,
    mm: (v) => `${I(v)} mm`, h: (v) => `${I(v)} h`, d0: (v) => `${I(v)} j`,
    dtemp: (v) => `${v > 0 ? "+" : ""}${fmt.d1(v)} °C`, dpct: (v) => fmt.signed(v),
  }[fmtKind] || ((v) => fmt.d1(v));
}
export function registerCatalog(cat) {
  for (const m of cat.indicators) {
    const L = { id: m.id, g: m.g, name: m.name, ic: m.ic, desc: m.desc, src: m.src, f: catFormat(m.fmt), pal: PALS[m.pal] || SEQ, log: !!m.log, natRef: m.sum ? null : cat.nat[m.id] };
    if (m.clip != null) L.clip = m.clip;
    if (m.pal === "div") { L.pal = DIV; L.div = 0; }
    if (m.id === "clim_temp" || m.id === "clim_rain" || m.id === "clim_sun") L.pal = m.id === "clim_rain" ? BLUE : ["#2b4a9a", "#3f86c9", "#7cc3c7", "#e9e2a0", "#f3b04f", "#e2622f", "#b02a2a"];
    if (!byId.has(m.id)) { LENSES.push(L); byId.set(m.id, L); }
  }
}
// Categorical lenses built from per-hex labels (landscape, relief)
export const COVER_COLORS = {
  "Grandes cultures": "#d9c36a", "Prairies et bocage": "#8fbf5a", "Forêt de feuillus": "#3f8a3a", "Forêt de conifères": "#2a5e3c",
  "Forêt mélangée": "#56803e", "Forêt tropicale": "#1f6b4a", "Landes et maquis": "#a48a5a", "Vignobles": "#8a3f7a",
  "Vergers et oliveraies": "#c99a3a", "Ville": "#9a9aa0", "Pelouses et alpages": "#b7d38a", "Zones humides": "#5ab0a8",
  "Roche et sable": "#cfc3a8", "Glaciers et neiges": "#eef3f6", "Lacs et étangs": "#4a8fd0",
};
export const RELIEF_COLORS = { "Plaine": "#a8c37a", "Collines": "#c9a45c", "Montagnes": "#8a6a4a", "Sommets": "#f2f2f2" };
export function registerCategories() {
  const mk = (id, g, name, ic, desc, src, vals, cmap) => {
    W.lens[id] = vals;
    const present = new Set(vals.filter(Boolean));
    const L = { id, g, name, ic, desc, src, cat: true, precolored: true, colors: vals.map((v) => (v ? cmap[v] || "#777" : null)),
      catLegend: Object.entries(cmap).filter(([k]) => present.has(k)), fmtVal: (v) => v || "n.d.", f: (v) => v || "n.d." };
    if (!byId.has(id)) { LENSES.push(L); byId.set(id, L); }
  };
  if (W.c.cover) mk("cover", "Territoire", "Paysages", "🏞", "Le paysage dominant de chaque case, d'après Corine Land Cover : forêts (feuillus, conifères, mélangée), prairies et bocage, grandes cultures, vignobles, vergers et oliveraies, landes et maquis, pelouses et alpages, zones humides, roche, glaciers, lacs ; « Ville » dès que le bâti couvre 30 % des terres.",
    "Corine Land Cover 2018 (IGN / Copernicus)", W.c.cover, COVER_COLORS);
  if (W.c.relief) mk("relief", "Territoire", "Relief", "🏔", "Plaine (écart-type des altitudes de la case < 45 m), collines (≥ 45 m), montagnes (≥ 170 m ou altitude moyenne ≥ 1 500 m), sommets (altitude moyenne ≥ 2 100 m).",
    "AWS Terrain Tiles (SRTM / EU-DEM)", W.c.relief, RELIEF_COLORS);
}

export const QUICK = ["dens", "income", "gdp", "cadres", "growth", "mh", "elev"];
export const byId = new Map(LENSES.map((l) => [l.id, l]));

function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function rampFn(pal) {
  const c = pal.map(hexToRgb);
  return (t) => {
    t = Math.max(0, Math.min(1, t));
    const x = t * (c.length - 1), i = Math.min(c.length - 2, Math.floor(x)), f = x - i;
    const a = c[i], b = c[i + 1];
    return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)},${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)})`;
  };
}

function quantile(sorted, p) {
  if (!sorted.length) return 0;
  const i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

// Colour scale of a lens over a set of values: sets t, ramp, lo, hi, ticks, gradient on `L`.
function setScale(L, vals, clip) {
  const ok = vals.filter((v) => v != null && isFinite(v) && (!L.log || v > 0)).sort((a, b) => a - b);
  let lo, hi;
  if (L.div != null) {
    const span = clip ?? Math.max(Math.abs(quantile(ok, 0.03) - L.div), Math.abs(quantile(ok, 0.97) - L.div));
    lo = L.div - span; hi = L.div + span;
  } else if (L.log) {
    lo = Math.log10(quantile(ok, 0.02)); hi = Math.log10(quantile(ok, 0.995));
  } else {
    lo = quantile(ok, 0.02); hi = clip ?? quantile(ok, 0.98);
  }
  if (!(hi > lo)) hi = lo + 1;
  const ramp = rampFn(L.pal);
  const t = (v) => {
    if (v == null || !isFinite(v)) return null;
    if (L.log) { if (v <= 0) return 0; return (Math.log10(v) - lo) / (hi - lo); }
    return (v - lo) / (hi - lo);
  };
  Object.assign(L, { t, ramp, lo, hi });
  L.ticks = [0, 0.25, 0.5, 0.75, 1].map((p) => { const raw = lo + (hi - lo) * p; return L.log ? 10 ** raw : raw; });
  L.gradient = `linear-gradient(90deg, ${L.pal.join(",")})`;
}
function argMinMax(vals) {
  let iMax = -1, iMin = -1;
  vals.forEach((v, i) => { if (v == null || !isFinite(v)) return; if (iMax < 0 || v > vals[iMax]) iMax = i; if (iMin < 0 || v < vals[iMin]) iMin = i; });
  return [iMin, iMax];
}

// Prepare a lens: returns {colors: string[], domain, ramp, ticks}. At a level other than the hex
// (M.level), returns a view of the lens whose values are those of each unit (maille.js).
export function prepareLens(id) {
  const L = byId.get(id);
  if (!L || L.cat) return L;
  if (!L._prep) {
    const vals = W.lens[id];
    setScale(L, vals, L.clip);
    L._prep = true;
    L.colors = vals.map((v) => { const x = L.t(v); return x == null ? null : L.ramp(x); });
    [L.iMin, L.iMax] = argMinMax(vals);
  }
  if (M.level === "hex" || !units(M.level)) return L;
  return aggView(L, M.level);
}

function aggView(L, level) {
  L._agg ||= {};
  const ph = perHab(L.id, level), ck = level + (ph ? ":hab" : "");
  if (L._agg[ck]) return L._agg[ck];
  const U = units(level), A = aggregate(L.id, level, W.lens[L.id]);
  const V = Object.create(L);
  V.level = level; V.base = L; V.units = U; V.gval = A.values; V.kind = A.kind; V.official = A.official;
  // totals summed over large units no longer fit the hex scale's clip; rates keep it
  if (A.kind === "sum") { V.clip = undefined; V.natRef = null; }
  V.totals = A.totals;
  if (ph) {
    const F = perHabFormat(L.id); V.f = F.f; V.ftick = F.tick; V.unitNote = F.unit; V.perHab = true;
    // France reference: national total / national population
    let tot = 0; for (const v of W.lens[L.id]) if (v != null && isFinite(v)) tot += v;
    const P = W.nat?.pop; V.natRef = P > 0 ? tot / P * (L.id === "gdp" ? 1e6 : 1e5) : null;
  }
  setScale(V, A.values, V.clip);
  const gcol = A.values.map((v) => { const x = V.t(v); return x == null ? null : V.ramp(x); });
  V.colors = Array.from(U.gi, (u) => (u < 0 ? null : gcol[u]));
  V.vals = Array.from(U.gi, (u) => (u < 0 ? null : A.values[u]));
  const order = A.values.map((v, u) => [v, u]).filter(([v]) => v != null && isFinite(v)).sort((a, b) => b[0] - a[0]);
  V.rank = new Int32Array(A.values.length).fill(0);
  order.forEach(([, u], r) => (V.rank[u] = r + 1));
  V.nRanked = order.length;
  const [gMin, gMax] = argMinMax(A.values);
  V.gMin = gMin; V.gMax = gMax;
  V.iMax = gMax >= 0 ? U.list[gMax].rep : -1; V.iMin = gMin >= 0 ? U.list[gMin].rep : -1;
  L._agg[ck] = V;
  return V;
}

// value shown for hex i under lens L (the unit's value when L is an aggregated view)
export function hexValue(L, i) { return L.vals ? L.vals[i] : W.lens[L.id]?.[i]; }

export function lensValue(id, i) {
  const v = W.lens[id]?.[i];
  return v;
}

export function formatLens(L, v) {
  if (L.fmtVal) return L.fmtVal(v);
  if (v == null || !isFinite(v)) return "n.d.";
  return L.f(v);
}
