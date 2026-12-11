// Help for everyone, starting with a 12-year-old: welcome screen, guided tour with a spotlight,
// "help mode" (click any control to learn what it does), rich hover tooltips, plain-language
// lens explanations, and one-click "missions" (personas) that configure the map.
import { W, esc, hashParams, USE_VIEW_CODE } from "./data.js";
import { S, shortName } from "./render.js";
import { byId } from "./lenses.js";

let app;
const $ = (id) => document.getElementById(id);
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

// ------------------------------------------------------------------ contextual help texts
const HELP = {
  "maille": ["▦ Agréger par", "Change l'échelle de la lentille : une valeur par case (86,6 km²), ou une seule valeur par intercommunalité, arrondissement, département ou région. Pour les chiffres de l'INSEE (population, chômage, revenus, diplômes…), c'est le chiffre officiel de chaque territoire ; pour les autres, la moyenne de ses cases pondérée par leur population, ou leur total. Survole un territoire pour voir sa valeur et son rang.", "T"],
  "fab-btn": ["🧭 Que veux-tu faire ?", "Le menu des missions toutes prêtes (où vivre, vacances, exposé, records…) et des outils pour découvrir la carte : guide, visite, surprise, duel.", ""],
  "btn-tour": ["▶ Visite express", "Six étapes pour découvrir les commandes de la carte, avec un projecteur.", ""],
  "btn-guide": ["🧭 Guide", "Le point de départ : ce qu'on trouve sur la carte, une visite guidée et des missions toutes prêtes.", "G"],
  "btn-personas": ["🎯 Missions", "Choisis ce que tu veux faire (trouver où vivre, préparer des vacances, comprendre les élections…) : la carte se règle toute seule et te propose les bonnes étapes.", "M"],
  "zoombar": ["🔍 Zoom", "+ et − pour zoomer ou dézoomer ; les crans France, Région, Département, Ville, Quartier sautent directement à une échelle ; ⌂ revient à toute la France ; ◎ centre sur ce que tu as sélectionné ; ⬚ puis dessine un rectangle pour zoomer dessus. Raccourcis : molette, double-clic (Maj + double-clic ou clic droit pour dézoomer), pincer sur mobile.", "+ − F Z X"],
  "btn-share": ["🔗 Partager", "Copie un lien qui rouvre exactement ce que tu vois : la carte, le zoom, la lentille, la ville ouverte, la mission, l'Explorateur…", ""],
  "btn-duel": ["⚔️ Duel de villes", "Compare deux villes comme des cartes à jouer : habitants, soleil, monuments, prix… Une couronne 👑 pour la gagnante de chaque ligne.", "D"],
  "btn-surprise": ["🎲 Surprends-moi", "Tire un record de France au hasard (le plus haut, le plus pluvieux, le plus de châteaux…) et y emmène la carte.", "S"],
  "btn-advisors": ["🎖 Conseillers", "Des personnages lisent les données et te racontent ce qu'il y a de remarquable : les villes qui grandissent, les records…", "A"],
  "btn-explorer": ["📊 Explorateur", "Un tableau et un graphique pour comparer les départements ou les grandes villes : choisis deux mesures et regarde si elles vont ensemble.", "E"],
  "btn-pedia": ["📖 Almanach", "Le dictionnaire de la carte : d'où vient chaque nombre et comment il est calculé.", "P"],
  "btn-help": ["🛟 Mode aide", "Active-le, puis clique sur n'importe quel bouton : au lieu d'agir, il t'explique ce qu'il fait. Re-clique pour sortir.", "?"],
  "search-input": ["🔎 Recherche", "Tape le nom d'une ville, d'un département ou d'un monument : la carte s'y rend et ouvre sa fiche.", "/"],
  "yields": ["🪙 Les trésors de la France", "Les grands chiffres du pays : habitants, richesse (PIB = « Or »), agriculteurs, usines, cadres, monuments… Clique sur l'un d'eux pour voir les villes championnes.", ""],
  "btn-lenses": ["⋯ Toutes les lentilles", "Plus de 80 « lunettes » pour colorier la carte : climat, prix des maisons, élections, santé… Tape un mot pour filtrer la liste.", "L"],
  "lens-quick": ["🔍 Lentilles rapides", "Les lunettes les plus utiles. Clique : la carte se colorie selon la mesure. Re-clique pour revenir au paysage.", "1 à 7"],
  "btn-citymode": ["🏙 Aires ou communes", "Deux façons de voir les villes : les grandes « aires urbaines » (la ville et ses alentours où les gens viennent travailler) ou les communes de plus de 30 000 habitants avec leurs résultats d'élections.", "C"],
  "btn-res": ["🍷 Ressources", "Affiche les ressources posées sur les cases : vignes, blé, vaches, bois, centrales, stations de ski…", "R"],
  "btn-yields": ["🌾 Rendements des cases", "Affiche sur chaque case des pastilles de 0 à 5 : nourriture, production, or, science, culture, foi. Zoome pour les voir.", "Y"],
  "btn-wonders": ["🏛 Merveilles", "Affiche les sites remarquables : musées, patrimoine mondial, parcs, centrales nucléaires, aéroports, grandes gares…", "W"],
  "btn-borders": ["▱ Frontières", "Affiche les limites des régions, des départements et des territoires de chaque ville.", "B"],
  "minimap-wrap": ["🗺 Mini-carte", "Toute la France en petit. Le cadre jaune montre ce que tu regardes. Clique pour t'y déplacer.", ""],
  "legend": ["🎨 Légende", "Explique les couleurs de la lentille : à gauche les petites valeurs, à droite les grandes. La ligne « En clair » le dit avec des mots simples.", ""],
};
const tip = () => $("help-tip");

// Plain-language sentences for the most used lenses ("En clair").
const KID = {
  dens: "Plus c'est clair, plus il y a de monde qui habite sur la case. Les villes s'allument, la campagne reste sombre.",
  growth: "Bleu : la population baisse. Rouge : elle augmente. On voit où les gens partent et où ils arrivent.",
  income: "Plus c'est clair (jaune), plus les habitants gagnent d'argent en moyenne ; violet foncé = revenus modestes.",
  gdp: "L'« Or » du jeu : la richesse produite. Les grandes villes brillent.",
  cadres: "Les endroits où beaucoup de gens travaillent comme ingénieurs, chercheurs, chefs de projet…",
  mh: "Le nombre de châteaux, églises et vieux bâtiments protégés. Plus c'est clair, plus il y a d'histoire.",
  elev: "La hauteur du sol : vert en plaine, marron en collines, blanc tout en haut des montagnes.",
  dvf: "Le prix d'un mètre carré de maison ou d'appartement. Jaune = cher, violet foncé = pas cher.",
  loyer: "Combien coûte la location d'un appartement chaque mois, pour chaque mètre carré.",
  clim_temp: "Rouge : il fait chaud en moyenne. Bleu : il fait froid (souvent la montagne).",
  clim_warm: "De combien la température a monté depuis 1975. Plus c'est rouge, plus ça s'est réchauffé.",
  clim_hot: "Le nombre de jours par an où il fait plus de 30 °C.",
  clim_ampl: "La différence entre l'été et l'hiver. Faible au bord de la mer, forte loin de la mer et en montagne.",
  clim_rain: "La quantité de pluie qui tombe en un an. Bleu foncé = très pluvieux.",
  clim_dmax1: "Le plus grand saut de température moyenne entre deux années qui se suivent, depuis 1950. Rouge : une année beaucoup plus chaude que la précédente.",
  clim_dmax5: "Le plus grand changement de température en 5 ans depuis 1950. Rouge = ça s'est réchauffé vite, bleu = refroidi.",
  clim_dmax10: "Le plus grand changement de température en 10 ans depuis 1950. Partout ou presque, c'est un réchauffement (rouge).",
  clim_dmax20: "Le plus grand changement de température en 20 ans depuis 1950.",
  clim_dmax50: "En 50 ans, de combien la température moyenne a le plus changé. Rouge foncé = plus de 2 °C de plus : c'est énorme pour un climat.",
  clim_ampl_d: "Est-ce que l'écart entre l'été et l'hiver grandit ? Rouge : les étés chauffent plus vite que les hivers.",
  clim_extreme: "L'écart entre le jour le plus chaud et la nuit la plus froide d'une même année.",
  clim_frost: "Le nombre de jours par an où il gèle.",
  clim_sun: "Le nombre d'heures de soleil par an. Clair = très ensoleillé.",
  clim_rr50: "Combien de fois par an il tombe plus de 5 cm d'eau en une seule journée (orages, épisodes méditerranéens).",
  clim_rrab: "La plus grosse pluie jamais mesurée en une journée près d'ici.",
  clim_rain_d: "La pluie a-t-elle augmenté (rouge) ou diminué (bleu) depuis les années 1970 ?",
  flood_ppri: "La part des habitants dont la commune a un plan pour se protéger des inondations.",
  drought: "Combien de fois les communes ont été reconnues en catastrophe naturelle pour sécheresse.",
  flood_recent: "Combien de fois les communes ont été inondées depuis 2016.",
  crime_all: "Les délits signalés à la police. Attention : les villes et les gares en ont plus parce que beaucoup de monde y passe.",
  apl_mg: "Est-ce facile de voir un médecin ? Vert foncé = facile, clair = difficile (« désert médical »).",
  ips: "Le milieu social des familles des écoles : plus c'est haut, plus les parents ont des métiers favorisés.",
  fibre: "Est-ce qu'on peut avoir Internet très rapide (la fibre) ?",
  beds: "Le nombre de lits pour les touristes (hôtels, campings).",
  old: "La part des personnes de 65 ans et plus.",
  young: "La part des enfants de moins de 15 ans.",
  unemp: "La part des personnes qui cherchent un travail sans en trouver.",
  forest: "La part de la case couverte de forêt.",
  vine: "La part de vignes : les régions du vin apparaissent.",
  mw: "Où l'on produit de l'électricité (centrales nucléaires, barrages, éoliennes…).",
  territory: "Chaque couleur est le territoire d'une ville : les gens de ces cases vont y travailler.",
  regions: "Les 13 régions de France métropolitaine, comme 13 royaumes.",
};
export function kidText(L) {
  if (!L) return "";
  if (KID[L.id]) return KID[L.id];
  if (L.id.startsWith("el:")) {
    if (L.id.includes(":lead:")) return "Chaque case prend la couleur de la famille politique arrivée en tête à cette élection.";
    if (L.id.includes(":abst:")) return "La part des inscrits qui ne sont pas allés voter. Rouge = beaucoup d'abstention.";
    return "Plus la couleur est forte, plus cette famille politique a fait un score élevé.";
  }
  if (L.cat) return "Chaque couleur correspond à une catégorie, la légende dit laquelle.";
  if (L.div != null) return "Bleu : en dessous, rouge : au-dessus. Le blanc est au milieu.";
  return `Plus la couleur est claire, plus « ${L.name.toLowerCase()} » est élevé. 🥇 montre le record, 🧊 le minimum. Les cases grises n'ont pas de donnée.`;
}

// ------------------------------------------------------------------ missions (personas)
// Each mission: one click sets lens, city mode and view, then a step bar walks through lenses.
export const MISSIONS = [
  { id: "vivre", ic: "🏡", t: "Où est-ce qu'on vit le mieux ?", who: "Logement, médecins, écoles, sécurité, internet",
    why: "La carte ne liste pas les annonces, mais aide à choisir un coin. Ouvre la fiche d'une commune pour le détail.",
    cityMode: "com", steps: [["dvf", "Combien coûte un logement ?"], ["loyer", "Et pour louer ?"], ["apl_mg", "Un médecin près de chez soi ?"], ["ips", "Le profil des écoles"], ["fibre", "Avoir la fibre"], ["crime_all", "Les délits signalés"], ["clim_hot", "Les fortes chaleurs"]] },
  { id: "vacances", ic: "🧳", t: "Je pars en vacances ou en week-end", who: "Soleil, mer et montagne, châteaux, festivals",
    why: "Les merveilles sont affichées : repère les icônes rondes, clique pour leur fiche.",
    cityMode: "aav", wonders: true, res: true, steps: [["clim_sun", "Où fait-il beau ?"], ["elev", "Mer ou montagne ?"], ["mh", "Châteaux et monuments"], ["forest", "Grandes forêts"], ["museum", "Les grands musées"], ["fest", "Les festivals"]] },
  { id: "expose", ic: "🎒", t: "La France en 5 minutes", who: "Spécial exposé : relief, climat, habitants, richesse",
    why: "L'essentiel de la géographie de la France, du collège au lycée. Note les records (🥇 🧊) de chaque carte.",
    cityMode: "aav", steps: [["dens", "Où habitent les Français ?"], ["elev", "Plaines et montagnes"], ["clim_temp", "Le climat"], ["income", "Régions riches et moins riches"], ["rail", "Se déplacer en train"], ["growth", "Où la population augmente"]] },
  { id: "records", ic: "🏆", t: "Les records de France", who: "Le plus haut, le plus peuplé, le plus ensoleillé…",
    why: "À chaque étape, la carte file vers le record. Les épingles 🥇 et 🧊 montrent le maximum et le minimum.",
    cityMode: "aav", record: true, steps: [["elev", "Le toit de la France"], ["dens", "Serrés comme des sardines"], ["clim_sun", "Le champion du soleil"], ["clim_rain", "Le coin le plus pluvieux"], ["mh", "Le plus de monuments"], ["clim_frost", "Le plus de jours de gel"]] },
  { id: "climat", ic: "🌍", t: "La France face au réchauffement", who: "Canicules, inondations, sécheresses, énergie",
    why: "Les mesures de Météo‑France depuis 1950 et les catastrophes reconnues par l'État, commune par commune.",
    cityMode: "aav", steps: [["clim_warm", "De combien ça a chauffé ?"], ["clim_hot", "Où souffre-t-on des canicules ?"], ["flood_recent", "Les inondations récentes"], ["drought", "Les sécheresses"], ["forest", "Les forêts"], ["renew", "Les énergies renouvelables"]] },
  { id: "elections", ic: "🗳", t: "Qui vote quoi en France ?", who: "Abstention, familles politiques, évolution depuis 1999",
    why: "La carte ne dit pas comment voter : elle montre comment chaque territoire a voté et où l'on s'abstient.",
    cityMode: "com", steps: [["el:2022_pres_t1:abst:hex", "Qui boude les urnes ?"], ["el:2022_pres_t1:lead:hex", "Présidentielle 2022 : qui arrive en tête ?"], ["el:2024_legi_t1:lead:dep", "Législatives 2024 par département"], ["el:2005_refe_t1:OUI:hex", "Le référendum européen de 2005"], ["income", "À comparer avec le niveau de vie"]],
    after: "Astuce : dans l'Explorateur, compare « Niveau de vie » et « Abstention » pour les communes." },
  { id: "travail", ic: "💼", t: "Trouver du travail", who: "Emplois, chômage, métiers, trains, internet",
    why: "Les villes affichent leurs spécialités (aéronautique, chimie, numérique…) : ouvre une fiche de ville.",
    cityMode: "aav", steps: [["jobs", "Les bassins d'emploi"], ["unemp", "Où le chômage est bas"], ["cadres", "Les métiers qualifiés"], ["industry", "L'industrie"], ["rail", "Les gares"], ["fibre", "Internet rapide"]] },
  { id: "maville", ic: "🏘", t: "Explorer ma ville et ses alentours", who: "Tape le nom de ta ville, compare-la à ses voisines",
    why: "Commence par chercher ta ville en haut : sa fiche la compare à son département.",
    cityMode: "com", focusSearch: true, steps: [["dens", "Du monde autour de chez moi ?"], ["fin_dette", "Les finances de la mairie"], ["ips", "Les écoles"], ["apl_mg", "Les médecins"], ["mh", "Les trésors historiques"]] },
];

let mission = null, step = 0, missionStartedOnce = false;
export function startMission(id, atStep = 0) {
  const m = MISSIONS.find((x) => x.id === id);
  if (!m) return;
  closeOverlay();
  mission = m; step = 0;
  S.cityMode = m.cityMode || "aav";
  const cm = $("btn-citymode");
  cm.textContent = S.cityMode === "com" ? "🏘 Communes ≥ 30 000" : "🏙 Aires urbaines"; cm.classList.toggle("active", S.cityMode === "com");
  if (m.wonders != null) { S.showWonders = m.wonders; $("btn-wonders").classList.toggle("on", S.showWonders); }
  if (m.res != null) { S.showRes = m.res; $("btn-res").classList.toggle("on", S.showRes); }
  const fromLink = hashParams().has("v") && !missionStartedOnce;
  missionStartedOnce = true;
  if (!fromLink) { app.select(null); app.fit(); }   // a shared link keeps its own view and selection
  document.body.classList.add("mission-on");
  goStep(atStep);
  if (m.focusSearch) setTimeout(() => $("search-input").focus(), 300);
  store.set("frciv-mission", id);
}
async function goStep(k) {
  step = Math.max(0, Math.min(mission.steps.length - 1, k));
  app.setUrlState?.("mission", `${mission.id}:${step + 1}`);
  await app.setLens(mission.steps[step][0]);
  renderMissionBar();
  if (mission.record) { const L = byId.get(mission.steps[step][0]); if (L?.iMax >= 0) app.select({ type: "hex", id: L.iMax }, true); }
}
function renderMissionBar() {
  syncFab();
  const b = $("mission-bar");
  if (!mission) { b.hidden = true; return; }
  const m = mission;
  b.innerHTML = `<div class="mb-head"><span class="mb-ic">${m.ic}</span><div><b>${esc(m.t)}</b><small>${esc(m.why)}</small></div>
      <button class="icon-btn" id="mb-close" aria-label="Quitter la mission">✕</button></div>
    <div class="mb-steps">${m.steps.map(([l, t], j) => `<button class="mb-step ${j === step ? "on" : ""} ${j < step ? "done" : ""}" data-j="${j}"><span class="mb-n">${j + 1}</span>${esc(t)}</button>`).join("")}</div>
    <div class="mb-foot"><button class="btn" id="mb-prev" ${step === 0 ? "disabled" : ""}>← Précédent</button>
      <span class="mb-hint">${step === m.steps.length - 1 && m.after ? esc(m.after) : "Survole la carte pour voir les valeurs, clique sur une ville pour sa fiche."}</span>
      <button class="btn btn-gold" id="mb-next">${step === m.steps.length - 1 ? "Terminer ✓" : "Étape suivante →"}</button></div>`;
  b.hidden = false;
  b.querySelectorAll(".mb-step").forEach((x) => x.addEventListener("click", () => goStep(+x.dataset.j)));
  $("mb-prev").onclick = () => goStep(step - 1);
  $("mb-next").onclick = () => { if (step === mission.steps.length - 1) endMission(); else goStep(step + 1); };
  $("mb-close").onclick = endMission;
}
function endMission() { mission = null; app.setUrlState?.("mission", null); document.body.classList.remove("mission-on"); renderMissionBar(); }
export function missionActive() { return !!mission; }

// ------------------------------------------------------------------ floating menu
const small = () => innerWidth <= 820;
function setFab(open, remember = true) {
  $("fab-menu").hidden = !open;
  $("fab-btn").setAttribute("aria-expanded", String(open));
  document.body.classList.toggle("fab-open", open);
  if (remember && !small()) store.set("frciv-fab", open ? "open" : "closed");
}
// on phones the menu still folds away after a choice; on larger screens it stays open
function closeFab() { if (small()) setFab(false, false); }
function syncFab() {
  $("fab-ic").textContent = mission ? mission.ic : "🧭";
  $("fab-lab").textContent = mission ? mission.t : "Que veux-tu faire ?";
  $("fab").classList.toggle("in-mission", !!mission);
  document.querySelectorAll("#fab-missions .fab-item").forEach((b) => b.classList.toggle("on", mission?.id === b.dataset.m));
}
function initFab() {
  $("fab-missions").innerHTML = MISSIONS.map((m) => `<button class="fab-item" data-m="${m.id}"><span>${m.ic}</span>${esc(m.t)}</button>`).join("");
  $("fab-missions").querySelectorAll("[data-m]").forEach((b) => b.addEventListener("click", () => { closeFab(); startMission(b.dataset.m); }));
  $("fab-btn").addEventListener("click", () => setFab($("fab-menu").hidden));
  $("fab-menu").addEventListener("click", (e) => { if (e.target.closest(".fab-item")) closeFab(); });
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest("#fab")) closeFab(); });
  setFab(!small() && store.get("frciv-fab") !== "closed", false);
  addEventListener("keydown", (e) => { if (e.key === "Escape") closeFab(); });
}

// ------------------------------------------------------------------ overlay (welcome / missions)
function openOverlay(html) {
  const o = $("help-overlay");
  o.innerHTML = `<div class="ho-card panel"><button class="close icon-btn" id="ho-close" aria-label="Fermer">✕</button>${html}</div>`;
  o.hidden = false;
  $("ho-close").onclick = closeOverlay;
  o.onclick = (e) => { if (e.target === o) closeOverlay(); };
  return o;
}
export function closeOverlay() { $("help-overlay").hidden = true; }

const DISCOVER = [
  ["🗺", "Une carte-jeu", "La vraie France découpée en cases de 10 km, comme un plateau de jeu : plaines, forêts, montagnes.", () => { app.setLens(null); app.fit(); }],
  ["🏙", "Des villes", "Chaque bannière est une ville, le chiffre est sa taille. Clique pour ouvrir son dossier.", () => app.select({ type: "city", id: "005" }, true)],
  ["🔍", "Des lunettes magiques", "Les « lentilles » recolorient la carte : chaleur, prix des maisons, médecins, vin…", () => app.setLens("clim_temp")],
  ["🏛", "Des merveilles", "Musées, patrimoine mondial, parcs, centrales, aéroports : les icônes rondes.", () => app.select({ type: "wonder", id: W.wonders.findIndex((w) => w.kind === "museum") }, true)],
  ["🗳", "Les élections", "Comment chaque coin de France a voté depuis 1999.", async () => { await app.setLens("el:2022_pres_t1:lead:hex"); }],
  ["🎲", "Le savais-tu ?", "Un record de France tiré au hasard : la carte t'y emmène.", () => surprise()],
];

export function openWelcome() {
  const o = openOverlay(`<div class="ho-hero"><div class="ho-emblem">⬢</div><div><h2>Bienvenue sur la carte de France version jeu !</h2>
      <p>Tout ce que tu vois vient de vraies données publiques : l'INSEE, Météo‑France, les ministères… Voici ce que tu peux découvrir.</p></div></div>
    <div class="ho-grid">${DISCOVER.map(([ic, t, d], j) => `<button class="ho-tile" data-j="${j}"><span class="ho-ic">${ic}</span><b>${t}</b><small>${d}</small><span class="ho-go">Essayer sur la carte →</span></button>`).join("")}</div>
    <div class="ho-actions"><button class="btn btn-gold btn-big" id="ho-missions">🎯 Choisir une mission</button>
      <button class="btn btn-big" id="ho-tour">▶ Visite express <small>6 étapes</small></button>
      <button class="btn btn-big btn-ghost" id="ho-free">Explorer librement</button></div>
    <p class="ho-small">Bloqué ? Le bouton <b>🛟</b> en haut active le mode aide : chaque bouton t'explique alors ce qu'il fait.</p>
    ${USE_VIEW_CODE ? `<p class="ho-small">On t'a envoyé un <b>code de vue</b> (frciv-…) ? <button class="btn" id="ho-code">📥 Ouvrir une vue</button></p>` : ""}`);
  o.querySelectorAll(".ho-tile").forEach((b) => b.addEventListener("click", () => { closeOverlay(); DISCOVER[+b.dataset.j][3](); }));
  $("ho-tour").onclick = () => { closeOverlay(); startTour(); };
  $("ho-missions").onclick = openMissions;
  $("ho-free").onclick = closeOverlay;
  if ($("ho-code")) $("ho-code").onclick = () => { closeOverlay(); app.openShareCode?.(); };
  store.set("frciv-welcomed", "1");
}

export function openMissions() {
  const o = openOverlay(`<div class="ho-hero"><div class="ho-emblem">🎯</div><div><h2>Qu'est-ce que tu veux faire ?</h2>
      <p>Choisis une mission : la carte se règle toute seule, puis une barre te guide étape par étape.</p></div></div>
    <div class="ho-grid missions">${MISSIONS.map((m) => `<button class="ho-tile" data-m="${m.id}"><span class="ho-ic">${m.ic}</span><b>${esc(m.t)}</b><small>${esc(m.who)}</small><span class="ho-go">${m.steps.length} étapes →</span></button>`).join("")}</div>`);
  o.querySelectorAll("[data-m]").forEach((b) => b.addEventListener("click", () => startMission(b.dataset.m)));
}

// ------------------------------------------------------------------ guided tour (spotlight)
const TOUR = [
  { t: "Le plateau de jeu", d: "Chaque case fait 10 km de large et montre le vrai paysage : forêts, montagnes, champs. Survole une case pour voir ce qu'il y a dedans.", target: () => hexBlockRect(), before: () => { app.select(null); app.setLens(null); app.fit(); } },
  { t: "Les villes", d: "Le chiffre indique la taille de la ville. Clique sur une bannière pour ouvrir son dossier : métiers, monuments, élections…", target: () => bannerRect("001") },
  { t: "Les lunettes magiques", d: "Un clic recolorie toute la carte : ici l'altitude. 🥇 marque le record, 🧊 le minimum. Plus de 80 cartes se cachent dans « ⋯ Lentilles ».", target: "#lens-dock", before: () => app.setLens("elev") },
  { t: "Chercher un lieu", d: "Tape le nom de ta ville ou d'un monument : la carte y va directement.", target: ".search", before: () => app.setLens(null) },
  { t: "Que veux-tu faire ?", d: "Ce menu flottant propose des missions : un exposé, des vacances, les records… Un clic et la carte te guide étape par étape. Il cache aussi 🎲 Surprise et ⚔️ Duel.", target: "#fab-btn" },
  { t: "Ton bouton SOS", d: "🛟 Aide : clique ensuite sur n'importe quel bouton pour savoir ce qu'il fait. Les Conseillers racontent les faits marquants, l'Explorateur compare. À toi de jouer !", target: "#btn-help" },
];
function hexBlockRect() { return { left: innerWidth / 2 - 90, top: innerHeight / 2 - 70, width: 180, height: 140 }; }

let tourStep = -1;
function bannerRect(id) {
  const b = S.banners.find((x) => x.id === id);
  return b ? { left: b.x - 6, top: b.y - 6, width: b.w + 12, height: b.h + 12 } : null;
}
export function startTour() { tourStep = 0; showTour(); }
function endTour() { tourStep = -1; $("tour-spot").hidden = true; $("tour-bubble").hidden = true; }
async function showTour() {
  const st = TOUR[tourStep];
  if (st.before) { await st.before(); await new Promise((r) => setTimeout(r, 750)); }
  let rect = null;
  if (typeof st.target === "function") rect = st.target();
  else if (st.target) { const el = document.querySelector(st.target); if (el && !el.hidden) { const r = el.getBoundingClientRect(); rect = { left: r.left - 6, top: r.top - 6, width: r.width + 12, height: r.height + 12 }; } }
  const spot = $("tour-spot"), bub = $("tour-bubble");
  if (rect) { Object.assign(spot.style, { left: rect.left + "px", top: rect.top + "px", width: rect.width + "px", height: rect.height + "px" }); spot.classList.remove("full"); }
  else { Object.assign(spot.style, { left: "50%", top: "50%", width: "0px", height: "0px" }); spot.classList.add("full"); }
  spot.hidden = false;
  bub.innerHTML = `<div class="tb-count">${tourStep + 1} / ${TOUR.length}</div><h3>${esc(st.t)}</h3><p>${esc(st.d)}</p>
    <div class="tb-actions"><button class="btn" id="tb-skip">Passer</button><span class="spacer"></span>
    ${tourStep > 0 ? '<button class="btn" id="tb-prev">←</button>' : ""}<button class="btn btn-gold" id="tb-next">${tourStep === TOUR.length - 1 ? "C'est parti !" : "Suivant →"}</button></div>`;
  const bw = Math.min(360, innerWidth - 24);
  bub.style.width = bw + "px"; bub.style.left = "-9999px"; bub.hidden = false;
  const bh = bub.offsetHeight || 220;
  let x = innerWidth / 2 - bw / 2, y = innerHeight / 2 - bh / 2;
  if (rect) {
    const below = rect.top + rect.height + 14, above = rect.top - bh - 14;
    if (below + bh < innerHeight - 8) y = below; else if (above > 8) y = above; else y = Math.max(8, Math.min(innerHeight - bh - 8, rect.top));
    x = rect.left + rect.width / 2 - bw / 2;
    if (rect.width > innerWidth * 0.5 || rect.height > innerHeight * 0.5) { x = rect.left - bw - 16; y = Math.max(60, rect.top + 40); if (x < 8) x = 8; }
  }
  const fx = Math.max(8, Math.min(innerWidth - bw - 8, x));
  y = Math.max(8, Math.min(innerHeight - bh - 8, y));
  Object.assign(bub.style, { left: fx + "px", top: y + "px", width: bw + "px" });
  bub.classList.toggle("no-arrow", !rect || x !== rect.left + rect.width / 2 - bw / 2);
  bub.classList.toggle("arrow-down", !!rect && y < rect.top);
  $("tb-skip").onclick = endTour;
  $("tb-next").onclick = () => { if (tourStep === TOUR.length - 1) endTour(); else { tourStep++; showTour(); } };
  if ($("tb-prev")) $("tb-prev").onclick = () => { tourStep--; showTour(); };
  $("tb-next").focus();
}

// ------------------------------------------------------------------ "Le savais-tu ?" (random record)
const SURPRISES = [
  ["elev", "le point le plus haut"], ["dens", "la densité record"], ["clim_sun", "le plus ensoleillé"], ["clim_rain", "le plus pluvieux"],
  ["clim_frost", "le plus de jours de gel"], ["clim_hot", "le plus de jours de canicule"], ["clim_warm", "le plus fort réchauffement depuis 1975"],
  ["mh", "le plus de monuments historiques"], ["dvf", "le mètre carré le plus cher"], ["museum", "le plus de visiteurs de musées"],
  ["mw", "la plus grosse production d'électricité"], ["forest", "le plus boisé"], ["vine", "le plus de vignes"], ["beds", "le plus de lits touristiques"],
  ["clim_rrab", "la plus grosse pluie en un jour"], ["flood_recent", "le plus d'inondations récentes"], ["fest", "le plus de festivals"],
  ["old", "la population la plus âgée"], ["young", "le plus d'enfants"], ["piscines", "le plus de piscines privées"],
];
let lastSurprise = -1;
export async function surprise() {
  closeOverlay();
  let k; do { k = Math.floor(Math.random() * SURPRISES.length); } while (k === lastSurprise && SURPRISES.length > 1);
  lastSurprise = k;
  const [id, what] = SURPRISES[k];
  await app.setLens(id);
  const L = byId.get(id);
  if (!L || L.iMax < 0) return;
  const i = L.iMax, v = W.lens[id][i];
  app.select({ type: "hex", id: i }, true);
  const where = W.c.name[i] ? `près de <b>${esc(W.c.name[i])}</b>` : "ici";
  const dep = W.deptByCode.get(W.c.dep[i])?.name || "";
  const bub = $("tour-bubble");
  bub.innerHTML = `<div class="tb-count">🎲 Le savais-tu ?</div><h3>${esc(L.ic + " " + what[0].toUpperCase() + what.slice(1))}</h3>
    <p>C'est ${where} (${esc(dep)}) : <b>${esc(L.f(v))}</b>, record de France métropolitaine pour « ${esc(L.name)} ».</p>
    <div class="tb-actions"><button class="btn" id="sp-close">Fermer</button><span class="spacer"></span><button class="btn btn-gold" id="sp-again">🎲 Encore !</button></div>`;
  Object.assign(bub.style, { left: "16px", top: "64px", width: Math.min(360, innerWidth - 32) + "px" });
  bub.classList.add("no-arrow");
  bub.hidden = false;
  $("sp-close").onclick = () => (bub.hidden = true);
  $("sp-again").onclick = surprise;
}

// ------------------------------------------------------------------ help mode & rich tooltips
let helpMode = false, hoverT = 0;
function helpFor(el) {
  if (!el) return null;
  const host = el.closest("[data-help], #yields, #lens-quick, #legend, #minimap-wrap, .search");
  if (!host) return null;
  if (host.dataset.help && HELP[host.dataset.help]) return HELP[host.dataset.help];
  if (host.id === "yields") return HELP.yields;
  if (host.classList.contains("search")) return HELP["search-input"];
  if (host.id === "lens-quick") {
    const b = el.closest("button[data-l]");
    const L = b && byId.get(b.dataset.l);
    return L ? [`${L.ic} Lentille « ${L.name} »`, kidText(L), ""] : HELP["lens-quick"];
  }
  return HELP[host.id] || null;
}
let pendingEl = null;
function showHelpTip(el, h, sticky) {
  const t = tip();
  t.innerHTML = `<b>${esc(h[0])}</b><p>${esc(h[1])}</p>${h[2] ? `<div class="ht-key">Raccourci clavier : <kbd>${esc(h[2])}</kbd></div>` : ""}${sticky ? '<div class="ht-actions"><button class="btn btn-gold" id="ht-use">Utiliser ce bouton →</button><button class="btn" id="ht-quit">Quitter l\'aide</button></div>' : ""}`;
  t.hidden = false;
  t.classList.toggle("sticky", !!sticky);
  if (sticky) {
    pendingEl = el;
    $("ht-use").onclick = () => { const e_ = pendingEl; toggleHelpMode(false); if (e_?.tagName === "INPUT") e_.focus(); else e_?.click?.(); };
    $("ht-quit").onclick = () => toggleHelpMode(false);
  }
  const r = el.getBoundingClientRect(), tw = Math.min(320, innerWidth - 16);
  t.style.width = tw + "px";
  let x = r.left + r.width / 2 - tw / 2, y = r.bottom + 10;
  if (y + t.offsetHeight > innerHeight - 8) y = r.top - t.offsetHeight - 10;
  if (helpMode) { const bb = $("help-banner").getBoundingClientRect(); if (y < bb.bottom + 8 && y + t.offsetHeight > bb.top) y = bb.bottom + 10; }
  t.style.left = Math.max(8, Math.min(innerWidth - tw - 8, x)) + "px"; t.style.top = Math.max(8, y) + "px";
}
function hideHelpTip() { tip().hidden = true; }
export function toggleHelpMode(on = !helpMode) {
  helpMode = on;
  document.body.classList.toggle("help-mode", on);
  $("btn-help").classList.toggle("active", on);
  $("help-banner").hidden = !on;
  if (!on) hideHelpTip();
}

export function initHelp(a) {
  app = a;
  // tag controls with their help key and remove native titles (rich tooltip replaces them)
  for (const id of Object.keys(HELP)) { const el = $(id); if (el) { el.dataset.help = id; el.removeAttribute("title"); } }
  document.querySelectorAll("#lens-dock button, #yields .yield").forEach((b) => b.removeAttribute("title"));
  // hover tooltips
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch") return;
    const h = helpFor(e.target);
    clearTimeout(hoverT);
    if (!h) { if (!helpMode) hideHelpTip(); return; }
    const el = e.target.closest("button, input, .yield, #legend, #minimap-wrap") || e.target;
    if (helpMode && tip().classList.contains("sticky") && !tip().hidden) return;
    hoverT = setTimeout(() => showHelpTip(el, h, false), helpMode ? 150 : 550);
  });
  document.addEventListener("pointerout", (e) => { if (!helpMode && !e.relatedTarget?.closest?.("#help-tip")) { clearTimeout(hoverT); hideHelpTip(); } });
  // help mode intercepts clicks
  document.addEventListener("click", (e) => {
    if (!helpMode) return;
    if (e.target.closest("#btn-help, #help-banner, #help-tip")) return;
    const h = helpFor(e.target);
    if (h) { e.preventDefault(); e.stopPropagation(); showHelpTip(e.target.closest("button, input, .yield, #legend, #minimap-wrap") || e.target, h, true); }
  }, true);
  $("btn-help").onclick = () => toggleHelpMode();
  $("help-banner-close").onclick = () => toggleHelpMode(false);
  initFab();
  $("btn-guide").onclick = openWelcome;
  $("btn-tour").onclick = () => { closeFab(); startTour(); };
  $("btn-personas").onclick = openMissions;
  $("btn-surprise").onclick = surprise;
  $("btn-duel").onclick = () => app.openDuel(S.sel?.type === "city" ? S.sel.id : "001");
  addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.ctrlKey || e.metaKey || e.altKey) return;
    if (tourStep >= 0) {
      if (e.key === "Escape") endTour(); else if (e.key === "ArrowRight" || e.key === "Enter") $("tb-next")?.click(); else if (e.key === "ArrowLeft") $("tb-prev")?.click();
      e.stopImmediatePropagation(); return;
    }
    if (!$("help-overlay").hidden && e.key === "Escape") { closeOverlay(); e.stopImmediatePropagation(); return; }
    if (helpMode && e.key === "Escape") { toggleHelpMode(false); e.stopImmediatePropagation(); return; }
    const k = e.key.toLowerCase();
    if (k === "g") { openWelcome(); e.stopImmediatePropagation(); }
    else if (k === "m") { openMissions(); e.stopImmediatePropagation(); }
    else if (k === "s") { surprise(); e.stopImmediatePropagation(); }
    else if (k === "d") { app.openDuel(S.sel?.type === "city" ? S.sel.id : "001"); e.stopImmediatePropagation(); }
    else if (e.key === "?") { toggleHelpMode(); e.stopImmediatePropagation(); }
  }, true);
  const p = hashParams();
  if (p.get("mission")) { const [mid, st] = p.get("mission").split(":"); startMission(mid, Math.max(0, (+st || 1) - 1)); }
  else if (!store.get("frciv-welcomed") && !location.hash) setTimeout(openWelcome, 400);
}
