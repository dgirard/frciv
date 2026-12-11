// Aggregation of hex values by administrative level ("maille"): région, département, arrondissement, EPCI.
// Each hex is drawn in one unit of each level, but its values are split between the units of its communes,
// in proportion to their population (or area) (pipeline/mailles.py). A unit's value is computed from its hexes:
//   - totals (population, emplois, monuments, MW…): sum;
//   - shares of jobs (cadres, ouvriers, industrie…): mean weighted by the jobs of each hex;
//   - land and climate (altitude, forêts, températures…): plain mean over the hexes (each hex = same area);
//   - density: official population of the unit / its area (geo.api.gouv.fr);
//   - every other rate (chômage, revenus, prix…): mean weighted by the population of each hex.
import { W, fmt } from "./data.js";

export const MAILLES = [
  { id: "hex", name: "Cases", one: "case", tip: "Une valeur par case de 86,6 km² (le plus fin)" },
  { id: "epci", name: "Intercommunalités", short: "Interco.", one: "intercommunalité", tip: "Intercommunalités (EPCI) : métropoles, communautés urbaines, d'agglomération et de communes · 1 236 territoires" },
  { id: "arr", name: "Arrondissements", short: "Arrond.", one: "arrondissement", tip: "Arrondissements départementaux, autour des sous-préfectures · 332 territoires" },
  { id: "dep", name: "Départements", short: "Départ.", one: "département", tip: "Les 101 départements" },
  { id: "reg", name: "Régions", one: "région", tip: "Les 18 régions (13 en métropole, 5 outre-mer)" },
];
// level, and for totals (monuments, MW…) at a level other than the hex: "hab" = per 100 000 inhabitants, "tot" = total
export const M = { level: "hex", per: "hab" };
export const maille = (id) => MAILLES.find((m) => m.id === id) || MAILLES[0];

const AREA = new Set(["elev", "forest", "farm", "vine", "bio"]);
const JOBS = new Set(["cadres", "ouvriers", "industry", "agri", "public"]);
export function aggKind(id) {
  if (id === "dens") return "dens";
  if (W.COUNTS?.has(id)) return "sum";
  if (AREA.has(id) || id.startsWith("clim_")) return "area";
  if (JOBS.has(id)) return "jobs";
  return "pop";
}
// totals that may be shown per inhabitant at the level of territories (population itself stays a total)
export const perHab = (id, level) => level !== "hex" && aggKind(id) === "sum" && id !== "pop" && M.per === "hab";
export function perHabFormat(id) {
  if (id === "gdp") return { f: (v) => `${fmt.int(v)} €/hab.`, tick: (v) => `${fmt.int(v)} €`, unit: "PIB par habitant" };
  const n = (v) => (v == null ? "—" : Math.abs(v) >= 100 ? fmt.int(v) : fmt.d1(v));
  return { f: (v) => `${n(v)} pour 100 000 hab.`, tick: n, unit: "pour 100 000 habitants" };
}
export function isOfficial(id, level) { return !!W.mailles?.levels?.[level]?.insee?.[id]; }
export function aggMethod(id, level) {
  const m = maille(level);
  if (perHab(id, level)) return id === "gdp" ? `PIB de chaque ${m.one} (total de ses cases) divisé par sa population légale` : `total des cases de chaque ${m.one}, rapporté à sa population légale`;
  if (isOfficial(id, level)) return `chiffre officiel publié par l'INSEE pour chaque ${m.one} (dossier complet, mêmes définitions que les cases)`;
  return {
    sum: `total des cases de chaque ${m.one}`,
    dens: `population légale de chaque ${m.one} rapportée à sa surface`,
    area: `moyenne des cases de chaque ${m.one} (toutes ont la même surface)`,
    jobs: `moyenne des cases de chaque ${m.one}, pondérée par leurs emplois`,
    pop: `moyenne des cases de chaque ${m.one}, pondérée par leur population`,
  }[aggKind(id)];
}

// --- units of a level (data/mailles.json, pipeline/mailles.py): gi[i] = unit drawn for hex i;
// list[k] = {key, name, sub, pop, area, hexes, rep}; mix[i] = [[unit, popShare, areaShare], …] for the
// hexes astride several units (their values are split between them).
const cache = new Map();
export function units(level) {
  if (cache.has(level)) return cache.get(level);
  const D = W.mailles?.levels?.[level];
  if (!D) return null;
  const gi = Int32Array.from(D.hex);
  const list = D.units.map(([key, name, sub, pop, area]) => ({ key, name, sub, pop, area, hexes: [] }));
  for (let i = 0; i < W.n; i++) if (gi[i] >= 0) list[gi[i]].hexes.push(i);
  const mix = new Map(Object.entries(D.mix).map(([i, w]) => [+i, w]));
  // representative hex: the most populated one (where the pins go)
  const pop = W.lens.pop;
  for (const u of list) u.rep = u.hexes.reduce((b, i) => ((pop[i] || 0) > (pop[b] || 0) ? i : b), u.hexes[0] ?? -1);
  const res = { level, gi, list, mix };
  cache.set(level, res);
  return res;
}

// --- values of one indicator per unit
export function aggregate(id, level, vals = W.lens[id]) {
  const { gi, list, mix } = units(level);
  const kind = aggKind(id), pop = W.lens.pop, jobs = W.lens.jobs;
  const k = list.length;
  const sw = new Float64Array(k), swv = new Float64Array(k), sa = new Float64Array(k), sav = new Float64Array(k);
  const single = [[0, 1, 1]];
  for (let i = 0; i < W.n; i++) {
    if (gi[i] < 0) continue;
    let v = vals[i];
    if (kind === "sum") v = v == null || !isFinite(v) ? 0 : v;
    if (v == null || !isFinite(v)) continue;
    let parts = mix.get(i);
    if (!parts) { single[0][0] = gi[i]; parts = single; }
    const w0 = kind === "pop" ? pop[i] || 0 : kind === "jobs" ? jobs[i] || 0 : 1;
    for (const [u, wp, wa] of parts) {
      if (kind === "sum") { swv[u] += wp * v; continue; }
      const w = kind === "area" || kind === "dens" ? wa : wp * w0;
      sw[u] += w; swv[u] += w * v;
      sa[u] += wa; sav[u] += wa * v; // fallback when the unit has no population-weighted value
    }
  }
  const per = perHab(id, level);
  const out = new Array(k), off = per ? null : W.mailles.levels[level].insee?.[id];
  let nOff = 0;
  for (let u = 0; u < k; u++) {
    if (off?.[u] != null) { out[u] = off[u]; nOff++; continue; } // official INSEE figure of the unit
    if (kind === "sum") out[u] = !per ? swv[u] : list[u].pop > 0 ? swv[u] / list[u].pop * (id === "gdp" ? 1e6 : 1e5) : null;
    else if (kind === "dens") out[u] = list[u].area > 0 ? list[u].pop / list[u].area : null;
    else out[u] = sw[u] > 0 ? swv[u] / sw[u] : sa[u] > 0 ? sav[u] / sa[u] : null;
  }
  return { kind, values: out, totals: kind === "sum" ? Array.from(swv) : null, official: nOff ? (nOff === k ? "all" : "most") : null };
}
