// Almanac (sources & rules), Explorer (table + scatter), Advisors, Help.
import { W, fmt, pct, esc, REGION_COLORS } from "./data.js";
import { LENSES, catFormat } from "./lenses.js";
import { RES, WONDER, TERRAIN, shortName } from "./render.js";
import { electionColumns } from "./elections.js";

let app;
export function initModals(a) { app = a; }
const $ = (id) => document.getElementById(id);

function openModal(html, onReady) {
  $("modal-body").innerHTML = html;
  $("modal").hidden = false;
  onReady?.($("modal-body"));
}
export function closeModal() { $("modal").hidden = true; app.setUrlState?.("ouvert", null); }
const urlState = (v) => app.setUrlState?.("ouvert", v);
document.addEventListener("click", (e) => { if (e.target.id === "modal" || e.target.closest("[data-close]")?.closest("#modal")) closeModal(); });

// ---------------------------------------------------------------- Almanac
export const SOURCES = [
  ["INSEE — Base du dossier complet", "Population, âges, emploi au lieu de travail, catégories sociales, diplômes, logement, niveau de vie, pauvreté, salaires, équipements, navettes domicile-travail, migrations résidentielles (RP 2023, Filosofi 2023, BTS 2024, FLORES 2024, BPE 2025, état civil 2025).", "https://www.insee.fr/fr/statistiques/5359146"],
  ["INSEE — Base du comparateur de territoires", "Contrôle des agrégats par commune (2023).", "https://www.insee.fr/fr/statistiques/2521169"],
  ["INSEE — Aires d'attraction des villes 2020", "Les 699 cités et leurs communes (composition au 01/01/2026).", "https://www.insee.fr/fr/information/4803954"],
  ["INSEE — Capacité d'hébergement touristique", "Chambres d'hôtel, campings, lentille Tourisme (2025).", "https://www.insee.fr/fr/statistiques/2021703"],
  ["INSEE — Fichier des prénoms (départements)", "Prénoms les plus donnés par département et décennie (1900-2022).", "https://www.insee.fr/fr/statistiques/7633685"],
  ["INSEE — Code officiel géographique", "Communes fusionnées ramenées aux codes actuels ; arrondissement de chaque commune pour le découpage des lentilles (2025).", "https://www.insee.fr/fr/information/8377162"],
  ["geo.api.gouv.fr — Découpage administratif", "Communes, centroïdes, surfaces, EPCI, communes déléguées (2026).", "https://geo.api.gouv.fr/decoupage-administratif"],
  ["URSSAF — Effectifs salariés commune × APE", "Quartiers spécialisés et spécialités emblématiques (2024).", "https://open.urssaf.fr/explore/dataset/etablissements-et-effectifs-salaries-au-niveau-commune-x-ape-last/"],
  ["Eurostat — PIB par région NUTS 3 (nama_10r_3gdp)", "Rendement Or (PIB par département, ventilé par emplois) (2024).", "https://ec.europa.eu/eurostat/databrowser/view/nama_10r_3gdp/default/table"],
  ["DGFiP — Comptes individuels des communes", "Dépenses, dette, investissement, personnel, taux de taxe foncière (2025).", "https://data.economie.gouv.fr/explore/dataset/comptes-individuels-des-communes-fichier-global-2025/"],
  ["IGN Géoplateforme — Corine Land Cover 2018 (métropole et DROM)", "Terrain, paysages, forêts, vignes, ressources (2018).", "https://geoservices.ign.fr/"],
  ["IGN — BD CARTO V5 (WFS Géoplateforme)", "Cours d'eau de 15 m de large ou plus, autoroutes et routes nationales (2026).", "https://geoservices.ign.fr/bdcarto"],
  ["AWS Terrain Tiles (Mapzen : SRTM, EU-DEM…)", "Altitude, relief, collines et montagnes (—).", "https://registry.opendata.aws/terrain-tiles/"],
  ["Natural Earth 1:10m", "Voies ferrées (v5.1).", "https://www.naturalearthdata.com/"],
  ["france-geojson (Grégoire David)", "Contours des départements et régions (métropole et outre-mer) (—).", "https://github.com/gregoiredavid/france-geojson"],
  ["Météo-France — Données climatologiques de base mensuelles", "Normales 1991-2020, amplitudes, variations sur 1 à 50 ans, réchauffement, pluies intenses (1950-2025).", "https://www.data.gouv.fr/fr/datasets/donnees-climatologiques-de-base-mensuelles/"],
  ["Géorisques — Base GASPAR", "Catastrophes naturelles, inondations, sécheresses, plans de prévention (PPRI), atlas des zones inondables (nov. 2026).", "https://www.georisques.gouv.fr/donnees/bases-de-donnees/base-gaspar"],
  ["ASN / IRSN — Potentiel radon des communes", "Lentille Potentiel radon (2019).", "https://www.data.gouv.fr/fr/datasets/connaitre-le-potentiel-radon-de-ma-commune/"],
  ["Ministère de l'Intérieur — Données des élections agrégées", "Présidentielles, législatives, européennes, municipales par bureau de vote (1999-2026).", "https://www.data.gouv.fr/fr/datasets/donnees-des-elections-agregees/"],
  ["Ministère de l'Intérieur — Référendums de 2000 et 2005 par bureau de vote", "Quinquennat et traité constitutionnel européen (2000, 2005).", "https://www.data.gouv.fr/fr/datasets/referendum-de-2005-resultats-par-bureaux-de-vote/"],
  ["Ministère de l'Intérieur — Répertoire national des élus", "Maires, conseillères municipales, âge des maires (nov. 2026).", "https://www.data.gouv.fr/fr/datasets/repertoire-national-des-elus-1/"],
  ["DVF — Statistiques des valeurs foncières (data.gouv.fr / DGFiP)", "Prix médians au m² (10 derniers semestres).", "https://www.data.gouv.fr/fr/datasets/statistiques-dvf/"],
  ["Ministère de la Transition écologique — Carte des loyers", "Loyers d'annonce au m² (appartements, maisons) (2025).", "https://www.data.gouv.fr/fr/datasets/carte-des-loyers-indicateurs-de-loyers-dannonce-par-commune-en-2025/"],
  ["ADEME — Diagnostics de performance énergétique, agrégats par commune", "Passoires thermiques (F, G) (2026).", "https://www.data.gouv.fr/fr/datasets/diagnostics-de-performance-energetique-dpe-des-logements-en-france-agregats-par-commune-departement-et-region-2026/"],
  ["Cadastre DGFiP — Piscines par commune (extraction C. Quest)", "Piscines privées (2022).", "https://www.data.gouv.fr/fr/datasets/nombre-de-piscines-par-communes-extrait-du-plan-cadastral/"],
  ["ANCT — Quartiers prioritaires de la politique de la ville", "Nombre et noms des QPV (2024).", "https://www.data.gouv.fr/fr/datasets/quartiers-prioritaires-de-la-politique-de-la-ville-qpv/"],
  ["DREES — Accessibilité potentielle localisée aux médecins généralistes", "Accès aux généralistes (déserts médicaux) (2024).", "https://www.data.gouv.fr/fr/datasets/accessibilite-potentielle-localisee-apl-aux-professionnels-de-sante/"],
  ["Ministère de la Santé — FINESS, établissements géolocalisés", "Hôpitaux et cliniques, EHPAD, pharmacies (mai 2026).", "https://www.data.gouv.fr/fr/datasets/finess-extraction-du-fichier-des-etablissements/"],
  ["SSMSI — Bases statistiques de la délinquance enregistrée", "Violences, vols, cambriolages, stupéfiants, escroqueries (2025).", "https://www.data.gouv.fr/fr/datasets/bases-statistiques-communale-departementale-et-regionale-de-la-delinquance-enregistree-par-la-police-et-la-gendarmerie-nationales/"],
  ["ONISR — Accidents corporels de la circulation (BAAC)", "Accidents, tués, hospitalisés (2023-2025).", "https://www.data.gouv.fr/fr/datasets/bases-de-donnees-annuelles-des-accidents-corporels-de-la-circulation-routiere-annees-de-2005-a-2025/"],
  ["Éducation nationale — Indices de position sociale des écoles", "IPS moyen, part du privé (2024-25).", "https://www.data.gouv.fr/fr/datasets/indices-de-position-sociale-des-ecoles-a-partir-de-2022/"],
  ["MESR — Effectifs d'étudiants inscrits (SISE)", "Étudiants, universités-merveilles (2024-25).", "https://data.enseignementsup-recherche.gouv.fr/explore/dataset/fr-esr-sise-effectifs-d-etudiants-inscrits-esr-public/"],
  ["Ministère de la Culture — Base Mérimée (monuments historiques)", "Rendements Culture et Foi, châteaux (2024).", "https://www.data.gouv.fr/fr/datasets/immeubles-proteges-au-titre-des-monuments-historiques-2/"],
  ["Ministère de la Culture — Fréquentation des Musées de France", "Musées-merveilles, lentille Musées (dernière année connue).", "https://www.data.gouv.fr/fr/datasets/frequentation-des-musees-de-france-1/"],
  ["Ministère de la Culture — Liste des festivals", "Festivals par commune (2025).", "https://www.data.gouv.fr/fr/datasets/liste-des-festivals-en-france/"],
  ["ODRE — Registre national des installations de production et de stockage d'électricité", "Production électrique, centrales, ressources (uranium, hydro, vent, soleil) (31/12/2024).", "https://odre.opendatasoft.com/explore/dataset/registre-national-installation-production-stockage-electricite-agrege-311224/"],
  ["Agence ORE — Consommation annuelle d'électricité et de gaz par commune", "Consommations résidentielles, chauffage électrique (2024).", "https://www.data.gouv.fr/fr/datasets/consommation-annuelle-delectricite-et-gaz-par-commune/"],
  ["SNCF — Fréquentation des gares et liste des gares de voyageurs", "Grandes gares, lentille Gares (2025).", "https://ressources.data.sncf.com/explore/dataset/frequentation-gares/"],
  ["Eurostat — Trafic de passagers des aéroports (avia_paoa)", "Passagers par aéroport (2022-2025).", "https://ec.europa.eu/eurostat/databrowser/view/avia_paoa/default/table"],
  ["OurAirports", "Position et type des aéroports (2026).", "https://ourairports.com/data/"],
  ["data.gouv.fr — Base nationale des IRVE", "Bornes de recharge électrique (nov. 2026).", "https://www.data.gouv.fr/fr/datasets/base-nationale-des-irve-infrastructures-de-recharge-pour-vehicules-electriques/"],
  ["Ecolab (MTE) — Aménagements cyclables sécurisés", "Kilomètres de pistes cyclables (2025).", "https://www.data.gouv.fr/fr/datasets/kilometrage-damenagements-cyclables-securises-pistes-cyclables-et-voies-vertes/"],
  ["ARCEP — Déploiement du très haut débit fixe", "Locaux raccordables à la fibre (T2 2026).", "https://www.data.gouv.fr/fr/datasets/le-marche-du-haut-et-tres-haut-debit-fixe-deploiements/"],
  ["Ministère des Sports — Data ES, équipements sportifs", "Équipements sportifs, piscines publiques (2026).", "https://www.data.gouv.fr/fr/datasets/data-es-recensement-des-equipements-sportifs-et-lieux-de-pratique-complet/"],
  ["Agence Bio / Ecolab — Part de la SAU en agriculture biologique", "Lentille Agriculture biologique (2024).", "https://www.data.gouv.fr/fr/datasets/part-de-la-surface-agricole-en-agriculture-biologique-dans-la-surface-agricole-utile/"],
  ["ANCT — Petites villes de demain", "Communes lauréates (2026).", "https://www.data.gouv.fr/fr/datasets/programme-petites-villes-de-demain/"],
  ["ANCT / Caisse des Dépôts — Action cœur de ville", "Villes du programme (2026).", "https://www.data.gouv.fr/fr/datasets/listes-des-villes-action-coeur-de-ville/"],
  ["ANCT — Structures labellisées France services", "Guichets France services (nov. 2026).", "https://www.data.gouv.fr/fr/datasets/liste-des-structures-labellisees-france-services/"],
  ["Wikidata", "Patrimoine mondial UNESCO, parcs nationaux et régionaux, cathédrales, ports, bases militaires, stations de ski (2026).", "https://query.wikidata.org/"],
];

function pediaPages() {
  const N = W.nat;
  return {
    "À propos": `<h3>La France comme une carte de 4X</h3>
      <p>Chaque hexagone mesure <b>10 km</b> d'un bord à l'autre (86,6 km²) dans la projection officielle Lambert‑93. Les cinq départements d'outre-mer (Guadeloupe, Martinique, Guyane, La Réunion, Mayotte) sont dessinés en <b>cartouches</b> à gauche de la métropole, chacun dans sa projection officielle (UTM) et à sa propre échelle : leurs cases sont plus petites dans la réalité (de 2,5 km à Mayotte à 15 km en Guyane), la taille est indiquée dans chaque cartouche et dans la fiche de chaque case. Comme une commune d'outre-mer couvre souvent plusieurs de ces petites cases, une case sans centre de commune y reprend, pour les taux (pas pour les totaux), la valeur de la commune la plus proche du même territoire. ${fmt.int(W.meta.counts.hexes)} cases couvrent la France métropolitaine, Corse comprise. ${fmt.int(W.meta.counts.communes)} communes y sont rattachées par leur centroïde.</p>
      <p>Les <b>cités</b> sont les ${W.meta.counts.cities} <b>aires d'attraction des villes</b> de l'INSEE : un pôle d'emploi et la couronne de communes dont au moins 15 % des actifs y travaillent. C'est la meilleure traduction française des « metros » : Paris compte ${fmt.int(W.cityById.get("001")?.pop)} habitants.</p>
      <p>Tout est tiré de données publiques ouvertes (voir <i>Sources</i>), retraitées par un pipeline Python reproductible (<code>pipeline/fetch.py</code>, <code>extract_insee.py</code>, <code>build.py</code>). Les choix de traduction en langage de jeu sont décrits page par page.</p>
      <p>Données assemblées le ${esc(W.meta.built)}.</p>`,
    "Sources": `<table><tr><th>Source</th><th>Usage</th></tr>${SOURCES.map(([n, d, u]) => `<tr><td><a href="${u}" target="_blank" rel="noopener">${esc(n)}</a></td><td>${esc(d)}</td></tr>`).join("")}</table>`,
    "Rendements": `<h3>Six rendements</h3><table>
      <tr><th></th><th>Rendement</th><th>Donnée réelle</th></tr>
      <tr><td>🌾</td><td>Nourriture</td><td>Emplois agricoles (RP 2023) + surfaces agricoles, prairies, vignes et vergers (Corine).</td></tr>
      <tr><td>⚙️</td><td>Production</td><td>Emplois industrie + 0,6 × BTP + 2 × MW électriques installés.</td></tr>
      <tr><td>🪙</td><td>Or</td><td>PIB départemental ${N.gdp_year} (Eurostat NUTS 3) réparti au prorata des emplois de chaque commune. France métropolitaine : ${fmt.meur(N.gdp)}.</td></tr>
      <tr><td>🔬</td><td>Science</td><td>Emplois de cadres et professions intellectuelles supérieures + 0,5 × étudiants inscrits.</td></tr>
      <tr><td>🎭</td><td>Culture</td><td>40 × monuments historiques + entrées de musées / 500 + lits touristiques / 2.</td></tr>
      <tr><td>⛪</td><td>Foi</td><td>Édifices religieux protégés (églises, chapelles, abbayes, cathédrales…) de la base Mérimée.</td></tr></table>
      <p>Sur chaque case, la valeur brute devient un score de 0 à 5 par quantiles (35e, 65e, 85e, 95e et 99e centiles des cases non nulles), comme les pastilles d'un jeu de stratégie. Les fiches de villes affichent les valeurs réelles et un indice par habitant rapporté à la France (×1,0 = moyenne nationale).</p>`,
    "Terrain": `<h3>Du Corine Land Cover au terrain de jeu</h3>
      <table><tr><th>Terrain</th><th>Règle</th></tr>
      <tr><td>${TERRAIN.snow.name}</td><td>glaciers et neiges éternelles > 8 % de la case, ou sommet > 3 300 m</td></tr>
      <tr><td>${TERRAIN.mountain.name}</td><td>altitude moyenne > 1 250 m, ou dénivelé > 1 200 m au‑dessus de 900 m</td></tr>
      <tr><td>${TERRAIN.hills.name}</td><td>altitude moyenne > 520 m ou dénivelé > 450 m</td></tr>
      <tr><td>${TERRAIN.marsh.name}</td><td>zones humides (Corine 41x, 42x) > 25 %</td></tr>
      <tr><td>${TERRAIN.grassland.name}</td><td>prairies + mosaïques agricoles > terres arables</td></tr>
      <tr><td>${TERRAIN.plains.name}</td><td>le reste : grandes cultures</td></tr>
      <tr><td>Forêt</td><td>forêts > 42 % (conifères si dominants)</td></tr>
      <tr><td>Zone urbaine</td><td>tissu urbain et zones d'activités > 30 %</td></tr></table>
      <h3>Paysages et relief</h3><p>Chaque case reçoit aussi un <b>paysage</b> d'après les classes détaillées de Corine : « Ville » dès que le bâti couvre 30 % des terres ; sinon la famille dominante : forêt (feuillus 311, conifères 312, mélangée 313), landes et maquis (322-324, 334), pelouses et alpages (321, 333, 141-142), prairies et bocage (231, 242-244), cultures (211-223, 241, détaillées en grandes cultures, vignobles, vergers et oliveraies), zones humides (411-423), roche et sable (131, 331-332), glaciers (335), lacs (511-512). Le <b>relief</b> vient de l'écart-type des altitudes de la case : plaine (< 45 m), collines (≥ 45 m), montagnes (≥ 170 m ou altitude moyenne ≥ 1 500 m), sommets (altitude moyenne ≥ 2 100 m). Ces règles reprennent celles de <a href="https://mathieuastruc.com/franceciv/" target="_blank" rel="noopener">franceciv</a>.</p>
      <h3>Fleuves, routes et voies ferrées</h3><p>Cours d'eau de 15 m de large ou plus et autoroutes et routes nationales de la BD CARTO de l'IGN (service WFS de la Géoplateforme), voies ferrées de Natural Earth 1:10m. L'intercommunalité affichée au survol est celle de la commune la plus peuplée de la case (geo.api.gouv.fr).</p>
      <h3>Ressources</h3><table>${Object.entries({
        wine: "vignes > 12 %", olives: "oliveraies > 10 % au sud de 44,5°N", fruit: "vergers > 8 %", wheat: "terres arables > 70 %", cattle: "prairies > 45 %",
        stone: "carrières > 6 %", salt: "marais maritimes > 15 % sur la côte", timber: "conifères > 45 %", uranium: "centrale nucléaire", hydro: "> 150 MW hydrauliques",
        wind: "> 60 MW éoliens", sun: "> 60 MW solaires", oil: "> 300 MW thermiques fossiles", ski: "station de ski (Wikidata)", fish: "port sur une case côtière",
      }).map(([k, v]) => `<tr><td>${RES[k].e} ${RES[k].n}</td><td>${v}</td></tr>`).join("")}</table>
      <p class="rank">Corine est lu à travers le service WMS de l'IGN (image stylée) puis reclassé couleur par couleur : les bords des polygones sont légèrement lissés, d'où des seuils prudents.</p>`,
    "Quartiers": `<h3>Les quartiers sont les spécialisations réelles</h3>
      <p>Pour chaque cité, on calcule le <b>quotient de localisation</b> de chaque secteur (NA38) dans l'emploi salarié privé URSSAF 2024 : la part du secteur dans la cité divisée par sa part en France. Un secteur devient un quartier si le quotient dépasse <b>1,35</b> et qu'il pèse au moins 300 salariés et 2 % de l'emploi local.</p>
      <p>Les <b>spécialités emblématiques</b> (« Cité de l'automobile », « Capitale du vin »…) viennent du code APE détaillé : une activité d'au moins 600 salariés (et 0,4 % de l'emploi local) concentrée au moins 3 fois plus qu'en moyenne, reconnue par une table de correspondance APE → titre.</p>
      <p>Exemples : Toulouse ressort en aéronautique, Grenoble en recherche et semi‑conducteurs, Montbéliard en automobile, Cognac en spiritueux, Clermont‑Ferrand en pneumatique.</p>`,
    "Citoyens": `<h3>Les citoyens sont la main-d'œuvre réelle</h3><p>Les emplois au lieu de travail sont ventilés par catégorie socioprofessionnelle (RP 2023). La barre montre la part locale, le trait blanc la part nationale. La phrase « 1 emploi sur N » met en avant la catégorie la plus surreprésentée.</p>`,
    "Merveilles": `<h3>Merveilles et sites, par règles publiées</h3><table>${[
        ["museum", "Musées de France de plus de 250 000 entrées (top 30)"], ["unesco", "Biens du patrimoine mondial (Wikidata P1435 = Q9259)"],
        ["npark", "Parcs nationaux"], ["rpark", "Parcs naturels régionaux"], ["univ", "Top 20 des établissements par nombre d'inscrits"],
        ["nuclear", "Toutes les centrales nucléaires (registre ODRE)"], ["dam", "Aménagements hydrauliques ≥ 300 MW"], ["thermal", "Centrales thermiques ≥ 300 MW"],
        ["airport", "Aéroports avec service régulier"], ["station", "15 gares les plus fréquentées"], ["port", "Grands ports maritimes"],
        ["cathedral", "Cathédrales"], ["base", "Bases militaires"], ["ski", "Stations de sports d'hiver"],
      ].map(([k, v]) => `<tr><td>${WONDER[k].e} ${WONDER[k].n}</td><td>${v}</td><td>${W.wonders.filter((w) => w.kind === k).length}</td></tr>`).join("")}</table>`,
    "Lentilles": `<table><tr><th>Lentille</th><th>Définition</th><th>Source</th></tr>${LENSES.map((l) => `<tr><td>${l.ic} ${l.name}</td><td>${l.desc}</td><td>${l.src}</td></tr>`).join("")}</table>`,
    "Élections": `<h3>Résultats électoraux 1999‑2026</h3>
      <p>Source : <a href="https://www.data.gouv.fr/fr/datasets/donnees-des-elections-agregees/" target="_blank" rel="noopener">Données des élections agrégées</a> (ministère de l'Intérieur, via data.gouv.fr), résultats par bureau de vote : présidentielles (2002‑2022, deux tours), législatives (1ᵉʳ tour, 2002‑2024), européennes (1999‑2024), municipales (1ᵉʳ tour, 2008‑2026), et fichiers par bureau des référendums de 2000 (quinquennat) et 2005 (traité constitutionnel européen).</p>
      <p>Les bureaux sont agrégés par commune (codes anciens ramenés aux communes actuelles grâce à l'historique du Code officiel géographique de l'INSEE), puis par hexagone, département et France métropolitaine. Les municipales ne sont montrées qu'à l'échelle des communes de plus de 30 000 habitants.</p>
      <h3>Familles politiques</h3>
      <p>Les nuances attribuées par le ministère changent à chaque scrutin. Elles sont regroupées en sept familles, en suivant la grille des blocs de la circulaire du ministère, avec une exception : la gauche radicale (Front de gauche, La France insoumise) est isolée de l'extrême gauche (LO, NPA…) lorsqu'elle se présente sous sa propre étiquette. Les unions de la gauche (NUPES 2022, Nouveau Front populaire 2024, listes d'union) sont classées « Gauche & écologistes ». Les candidats à la présidentielle et les listes européennes de 2019, sans nuance dans la source, sont classés nominativement.</p>
      <table><tr><th>Famille</th><th>Exemples de nuances</th></tr>
      ${[["EXG", "LO, LCR/NPA, EXG, DXG"], ["GRA", "FG, FI, LFI"], ["GAU", "SOC, COM, VEC, PRG/RDG, DVG, NUP, UG, LUG"], ["CEN", "UDF, MoDem, REM/ENS, UDI, Horizons, DVC"], ["DRO", "RPR/UMP/LR, DVD, MPF, DLF, CPNT exclu"], ["EXD", "FN/RN, MNR, Reconquête, UXD"], ["DIV", "Régionalistes, écologistes hors EELV, animalistes, CPNT, divers"]].map(([f, ex]) => `<tr><td><span style="color:${W.famById.get(f).color}">■</span> ${esc(W.famById.get(f).name)}</td><td>${ex}</td></tr>`).join("")}</table>
      <p class="rank">Lacunes de la source : l'Orne et le Tarn‑et‑Garonne manquent dans le fichier du référendum de 2005, la Saône‑et‑Loire dans les législatives de 2002 ; ces cases apparaissent « n.d. ». Pour les municipales, beaucoup de petites communes n'ont pas de nuance.</p>`,
    "Indicateurs": `<h3>Catalogue d'indicateurs complémentaires</h3><p>Chaque indicateur est calculé à partir de numérateurs et dénominateurs communaux, puis agrégé par hexagone, département et France. Il devient une lentille, une ligne des fiches et une colonne de l'explorateur.</p>
      <table><tr><th>Indicateur</th><th>Définition</th><th>Source</th></tr>${W.cat.indicators.map((m) => `<tr><td>${m.ic} ${esc(m.name)}<br><span class="rank">${esc(m.g)}</span></td><td>${esc(m.desc)}</td><td>${esc(m.src)}</td></tr>`).join("")}</table>`,
    "Découpage": `<h3>Une lentille, cinq échelles</h3><p>Le menu <b>Découpage</b> de la légende (ou ▦ dans la barre des lentilles, touche T) donne une seule valeur à chaque intercommunalité (1 236), arrondissement (332), département (101) ou région (18).</p>
      <table><tr><th>Indicateur</th><th>Valeur d'un territoire</th></tr>
      <tr><td>INSEE : population, densité, croissance, âges, chômage, emplois, catégories sociales, diplômes, logement, niveau de vie, pauvreté, médecins, naissances</td><td>Chiffre officiel publié par l'INSEE pour ce territoire (dossier complet), mêmes définitions que les cases</td></tr>
      <tr><td>Autres taux (prix, délinquance, finances locales, santé, mobilité…)</td><td>Moyenne des cases pondérée par leur population (parts d'emplois : par leurs emplois)</td></tr>
      <tr><td>Relief, occupation du sol, climat</td><td>Moyenne simple des cases, qui ont toutes la même surface</td></tr>
      <tr><td>Comptages (monuments, MW, lits, PIB…)</td><td>Pour 100 000 habitants par défaut (PIB : par habitant) ; total brut au choix</td></tr></table>
      <p>Une case est dessinée dans le territoire qui couvre le plus de surface de ses communes, mais ses valeurs sont réparties entre les territoires de ses communes au prorata de leur population. Arrondissement de chaque commune : Code officiel géographique 2025 (INSEE) ; intercommunalités : geo.api.gouv.fr. Mayotte n'a pas d'arrondissement : son département en tient lieu.</p>`,
    "Limites": `<h3>Ce qu'il faut savoir</h3><ul>
      <li>Les cinq DROM sont en cartouches à des échelles différentes : comparez des taux (par habitant, en %), pas des totaux par case. Les collectivités d'outre-mer (Saint-Pierre-et-Miquelon, Saint-Martin, Saint-Barthélemy, Polynésie, Nouvelle-Calédonie, Wallis-et-Futuna) ne sont pas cartographiées : la plupart des sources INSEE ne les couvrent pas.</li>
      <li>Corine Land Cover ne couvre que la bande côtière de la Guyane : l'intérieur est classé en forêt tropicale d'après le contour du département. Météo-France ne publie pas de série mensuelle pour Mayotte : son climat reste « n.d. ».</li>
      <li>Une commune est rattachée à une seule case, celle de son centroïde : les grandes communes (Arles, Paris) ne sont pas réparties sur plusieurs cases.</li>
      <li>Le niveau de vie et la pauvreté d'une case sont des moyennes pondérées de médianes communales (Filosofi ne publie pas toutes les petites communes).</li>
      <li>Le PIB n'existe officiellement qu'au niveau départemental ; sa ventilation par commune au prorata des emplois est une estimation.</li>
      <li>Les emplois par secteur (URSSAF) ne couvrent que le salariat privé.</li>
      <li>Wikidata est collaboratif : listes de ports, bases et stations parfois incomplètes.</li></ul>`,
  };
}

export function openPedia(page = "À propos") {
  const pages = pediaPages();
  openModal(`<div class="mh"><h2>📖 Almanach</h2><p>Ce que signifie chaque nombre et d'où il vient.</p></div>
    <div class="pedia"><nav>${Object.keys(pages).map((p) => `<button data-p="${esc(p)}">${esc(p)}</button>`).join("")}</nav><article id="pedia-art"></article></div>`, (root) => {
    const show = (p) => {
      urlState(`almanach:${p}`);
      root.querySelector("#pedia-art").innerHTML = pages[p];
      root.querySelectorAll("nav button").forEach((b) => b.classList.toggle("active", b.dataset.p === p));
    };
    root.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => show(b.dataset.p)));
    show(page);
  });
}

// ---------------------------------------------------------------- Explorer
const DCOLS = [
  ["pop", "Population", (d) => d.pop, fmt.int],
  ["dens", "Densité (hab/km²)", (d) => d.pop / d.area_km2, fmt.int],
  ["growth", "Croissance 2012-23 (%)", (d) => d.pop2012 ? (d.pop / d.pop2012 - 1) * 100 : null, fmt.d1],
  ["gdp", "PIB (M€)", (d) => d.gdp, fmt.int],
  ["gdphab", "PIB par habitant (€)", (d) => d.gdp && d.pop ? d.gdp * 1e6 / d.pop : null, fmt.int],
  ["income", "Niveau de vie médian (€)", (d) => d.med_income, fmt.int],
  ["poverty", "Pauvreté (%)", (d) => d.poverty, fmt.d1],
  ["unemp", "Chômage (%)", (d) => pct(d.chomeurs, d.actifs), fmt.d1],
  ["bac5", "Bac+5 (%)", (d) => pct(d.dip_bac5, d.pop_nonscol), fmt.d1],
  ["nodip", "Sans diplôme (%)", (d) => pct(d.dip_none, d.pop_nonscol), fmt.d1],
  ["cadres", "Cadres (% emplois)", (d) => pct(d.pcs_cadre, d.jobs), fmt.d1],
  ["ouvriers", "Ouvriers (% emplois)", (d) => pct(d.pcs_ouvrier, d.jobs), fmt.d1],
  ["industry", "Industrie (% emplois)", (d) => pct(d.jobs_industry, d.jobs), fmt.d1],
  ["agri", "Agriculture (% emplois)", (d) => pct(d.jobs_agri, d.jobs), fmt.d1],
  ["public", "Public (% emplois)", (d) => pct(d.jobs_public, d.jobs), fmt.d1],
  ["old", "65 ans et + (%)", (d) => pct((d.pop_65_79 || 0) + (d.pop_80p || 0), d.pop), fmt.d1],
  ["young", "Moins de 15 ans (%)", (d) => pct(d.pop_lt15, d.pop), fmt.d1],
  ["second", "Résidences secondaires (%)", (d) => pct(d.dw_second, d.dw), fmt.d1],
  ["vacant", "Logements vacants (%)", (d) => pct(d.dw_vacant, d.dw), fmt.d1],
  ["social", "HLM (% rés. principales)", (d) => pct(d.dw_social, d.dw_main), fmt.d1],
  ["owner", "Propriétaires (%)", (d) => pct(d.dw_owner, d.dw_main), fmt.d1],
  ["car", "Ménages motorisés (%)", (d) => pct(d.dw_car, d.dw_main), fmt.d1],
  ["salary", "Salaire net moyen (€/mois)", (d) => d.salary, fmt.int],
  ["doctors", "Médecins /10 000 hab", (d) => d.bpe_doctor / d.pop * 1e4, fmt.d1],
  ["bakery", "Boulangeries /10 000 hab", (d) => d.bpe_bakery / d.pop * 1e4, fmt.d1],
  ["ev", "Bornes de recharge /10 000 hab", (d) => d.bpe_ev / d.pop * 1e4, fmt.d1],
  ["natbal", "Solde naturel (‰)", (d) => (d.births - d.deaths) / d.pop * 1000, fmt.d1],
  ["mh", "Monuments historiques", (d) => d.mh, fmt.int],
  ["mhdens", "Monuments /100 km²", (d) => d.mh / d.area_km2 * 100, fmt.d1],
  ["faith", "Édifices religieux protégés", (d) => d.mh_faith, fmt.int],
  ["museum", "Entrées de musées", (d) => d.museum_visits, fmt.int],
  ["beds", "Lits touristiques /hab", (d) => ((d.hotel_rooms || 0) * 2 + (d.camp_places || 0) * 3) / d.pop, fmt.d1],
  ["students", "Étudiants", (d) => d.students, fmt.int],
  ["mw", "Puissance électrique (MW)", (d) => d.mw, fmt.int],
  ["renew", "Renouvelables (MW)", (d) => d.mw_renew, fmt.int],
  ["forest", "Forêts (% surface)", (d) => d.forest, fmt.d1],
  ["vine", "Vignes (% surface)", (d) => d.vine, fmt.d1],
  ["elev", "Altitude moyenne (m)", (d) => d.elev, fmt.int],
  ["catnat", "Arrêtés CatNat", (d) => d.cn_catnat, fmt.int],
  ["drought", "Arrêtés sécheresse", (d) => d.cn_drought, fmt.int],
  ["flood", "Arrêtés inondation", (d) => d.cn_flood, fmt.int],
];
const CCOLS = [
  ["pop", "Population", (c) => c.pop, fmt.int],
  ["growth", "Croissance 2012-23 (%)", (c) => c.pop2012 ? (c.pop / c.pop2012 - 1) * 100 : null, fmt.d1],
  ["growth68", "Croissance depuis 1968 (%)", (c) => c.pop1968 ? (c.pop / c.pop1968 - 1) * 100 : null, fmt.d1],
  ["gdphab", "PIB estimé par hab (€)", (c) => c.gdp * 1e6 / c.pop, fmt.int],
  ["income", "Niveau de vie médian (€)", (c) => c.med_income, fmt.int],
  ["poverty", "Pauvreté (%)", (c) => c.poverty, fmt.d1],
  ["unemp", "Chômage (%)", (c) => pct(c.chomeurs, c.actifs), fmt.d1],
  ["bac5", "Bac+5 (%)", (c) => pct(c.dip_bac5, c.pop_nonscol), fmt.d1],
  ["cadres", "Cadres (% emplois)", (c) => pct(c.pcs_cadre, c.jobs), fmt.d1],
  ["ouvriers", "Ouvriers (% emplois)", (c) => pct(c.pcs_ouvrier, c.jobs), fmt.d1],
  ["industry", "Industrie (% emplois)", (c) => pct(c.jobs_industry, c.jobs), fmt.d1],
  ["agri", "Agriculture (% emplois)", (c) => pct(c.jobs_agri, c.jobs), fmt.d1],
  ["old", "65 ans et + (%)", (c) => pct((c.pop_65_79 || 0) + (c.pop_80p || 0), c.pop), fmt.d1],
  ["second", "Résidences secondaires (%)", (c) => pct(c.dw_second, c.dw), fmt.d1],
  ["vacant", "Logements vacants (%)", (c) => pct(c.dw_vacant, c.dw), fmt.d1],
  ["social", "HLM (%)", (c) => pct(c.dw_social, c.dw_main), fmt.d1],
  ["salary", "Salaire net moyen (€/mois)", (c) => c.salary, fmt.int],
  ["mh", "Monuments historiques", (c) => c.mh, fmt.int],
  ["beds", "Lits touristiques /hab", (c) => ((c.hotel_rooms || 0) * 2 + (c.camp_places || 0) * 3) / c.pop, fmt.d1],
  ["students", "Étudiants", (c) => c.students, fmt.int],
  ["catnat", "Arrêtés CatNat", (c) => c.cn_catnat, fmt.int],
];

const COMCOLS = [
  ["pop", "Population", (c) => c.pop, fmt.int],
  ["growth", "Croissance 2012-23 (%)", (c) => c.pop2012 ? (c.pop / c.pop2012 - 1) * 100 : null, fmt.d1],
  ["growth68", "Croissance depuis 1968 (%)", (c) => c.pop1968 ? (c.pop / c.pop1968 - 1) * 100 : null, fmt.d1],
  ["dens", "Densité (hab/km²)", (c) => c.pop / c.area_km2, fmt.int],
  ["income", "Niveau de vie médian (€)", (c) => c.med_income, fmt.int],
  ["poverty", "Pauvreté (%)", (c) => c.poverty, fmt.d1],
  ["unemp", "Chômage (%)", (c) => pct(c.chomeurs, c.actifs), fmt.d1],
  ["bac5", "Bac+5 (%)", (c) => pct(c.dip_bac5, c.pop_nonscol), fmt.d1],
  ["nodip", "Sans diplôme (%)", (c) => pct(c.dip_none, c.pop_nonscol), fmt.d1],
  ["cadres", "Cadres (% emplois)", (c) => pct(c.pcs_cadre, c.jobs), fmt.d1],
  ["ouvriers", "Ouvriers (% emplois)", (c) => pct(c.pcs_ouvrier, c.jobs), fmt.d1],
  ["jobratio", "Emplois par actif résident", (c) => c.jobs / c.actifs, fmt.d1],
  ["old", "65 ans et + (%)", (c) => pct((c.pop_65_79 || 0) + (c.pop_80p || 0), c.pop), fmt.d1],
  ["young", "Moins de 15 ans (%)", (c) => pct(c.pop_lt15, c.pop), fmt.d1],
  ["social", "HLM (%)", (c) => pct(c.dw_social, c.dw_main), fmt.d1],
  ["owner", "Propriétaires (%)", (c) => pct(c.dw_owner, c.dw_main), fmt.d1],
  ["second", "Résidences secondaires (%)", (c) => pct(c.dw_second, c.dw), fmt.d1],
  ["vacant", "Logements vacants (%)", (c) => pct(c.dw_vacant, c.dw), fmt.d1],
  ["salary", "Salaire net moyen (€/mois)", (c) => c.salary, fmt.int],
  ["doctors", "Médecins /10 000 hab", (c) => c.bpe_doctor / c.pop * 1e4, fmt.d1],
];

const XCOLS = [
  ["dvf", "Prix immobilier médian (€/m²)", (d) => d.dvf_m2, fmt.int],
  ["dvf_app", "Prix appartements (€/m²)", (d) => d.dvf_app, fmt.int],
  ["dvf_mai", "Prix maisons (€/m²)", (d) => d.dvf_mai, fmt.int],
  ["loyer", "Loyer appartement (€/m²)", (d) => d.loyer_app, fmt.d1],
  ["qpv_n", "Quartiers prioritaires (QPV)", (d) => d.qpv, fmt.int],
  ["crime_viol", "Violences aux personnes (‰)", (d) => d.crime_viol, fmt.d1],
  ["crime_vol", "Vols contre les personnes (‰)", (d) => d.crime_vol, fmt.d1],
  ["crime_cambr", "Cambriolages (‰)", (d) => d.crime_cambr, fmt.d1],
  ["crime_stup", "Stupéfiants (‰)", (d) => d.crime_stup, fmt.d1],
  ["crime_escr", "Escroqueries (‰)", (d) => d.crime_escr, fmt.d1],
  ["ips", "IPS moyen des écoles", (d) => d.ips, fmt.d1],
  ["fibre", "Locaux raccordables fibre (%)", (d) => d.fibre, fmt.d1],
  ["cm_f", "Conseillères municipales (%)", (d) => d.cm_f, fmt.d1],
  ["fest", "Festivals", (d) => d.fest, fmt.int],
];
const XCOLS_D = [...XCOLS,
  ["acc_tues", "Tués sur la route /100k hab/an", (d) => d.acc_tues, fmt.d1],
  ["maire_f", "Maires femmes (%)", (d) => d.maire_f, fmt.d1],
  ["maire_age", "Âge moyen des maires", (d) => d.maire_age, fmt.d1],
  ["radon3", "Communes à radon élevé (%)", (d) => d.radon3, fmt.d1],
  ["ips_priv", "Écoles privées (%)", (d) => d.ips_priv_share, fmt.d1],
];
const XCOLS_C = [...XCOLS,
  ["acc_tues_c", "Tués sur la route /100k hab/an", (c) => c.acc_tues != null ? c.acc_tues / c.pop * 1e5 : null, fmt.d1],
  ["maire_age", "Âge du maire", (c) => c.maire?.age ?? null, fmt.int],
];

export function openExplorer(kind = "dept", init = {}) {
  let level = ["city", "commune"].includes(kind) ? kind : "dept";
  let xcol = init.x || "bac5", ycol = init.y || "income", sort = "pop", desc = true, hl = null, logx = !!init.log;
  const getRows = () => level === "dept" ? W.depts.filter((d) => d.pop) : level === "commune" ? W.communes.slice() : W.cities.filter((c) => c.pop >= 50000);
  const elD = electionColumns((d) => "D:" + d.code), elC = electionColumns((c) => "C:" + c.code);
  const catCols = W.cat.indicators.map((m) => [`cat_${m.id}`, `${m.name}`, (r) => r.cat?.[m.id] ?? null, catFormat(m.fmt), `${m.g}`]);
  const cols = () => (level === "dept" ? [...DCOLS, ...XCOLS_D, ...catCols, ...elD] : level === "commune" ? [...COMCOLS, ...XCOLS_C, ...catCols, ...elC] : CCOLS);
  const label = (r) => level === "dept" ? `${r.name} (${r.code})` : level === "commune" ? `${r.name} (${r.dep})` : shortName(r.name);
  const rid = (r) => (level === "dept" ? r.code : level === "commune" ? r.code : r.id);
  const color = (r) => REGION_COLORS[r.reg] || "#999";
  const opts = (sel) => {
    const C = cols(), base = C.filter((c) => !c[4]), groups = [...new Set(C.filter((c) => c[4]).map((c) => c[4]))];
    const o = ([k, l]) => `<option value="${k}" ${k === sel ? "selected" : ""}>${esc(l)}</option>`;
    return `<optgroup label="Indicateurs">${base.map(o).join("")}</optgroup>` + groups.map((g) => `<optgroup label="${/Présidentielle|Législatives|Européennes|Référendum/.test(g) ? "🗳 " : ""}${esc(g)}">${C.filter((c) => c[4] === g).map(o).join("")}</optgroup>`).join("");
  };

  openModal(`<div class="mh"><h2>📊 Explorateur</h2><p>Choisissez deux colonnes : tableau et nuage de points liés à la carte (cliquer une ligne ou un point pour y aller).</p></div>
    <div class="ex-controls">
      <label>Niveau <select id="ex-level"><option value="dept">96 départements</option><option value="commune">Communes ≥ 30 000 hab.</option><option value="city">Aires d'attraction ≥ 50 000 hab.</option></select></label>
      <label>X <select id="ex-x"></select></label><label>Y <select id="ex-y"></select></label>
      <label><input type="checkbox" id="ex-logx"> X log</label>
    </div>
    <div class="explorer"><div class="ex-table" id="ex-table"></div><div class="ex-plot"><svg id="ex-svg"></svg><div class="corr" id="ex-corr"></div></div></div>`, (root) => {
    const lv = root.querySelector("#ex-level"), sx = root.querySelector("#ex-x"), sy = root.querySelector("#ex-y");
    lv.value = level;
    if (!cols().some((c) => c[0] === xcol)) xcol = "bac5";
    if (!cols().some((c) => c[0] === ycol)) ycol = "income";
    root.querySelector("#ex-logx").checked = logx;
    const fill = () => { sx.innerHTML = opts(xcol); sy.innerHTML = opts(ycol); };
    fill();
    lv.onchange = () => { level = lv.value; if (!cols().some((c) => c[0] === xcol)) xcol = "bac5"; if (!cols().some((c) => c[0] === ycol)) ycol = "income"; fill(); renderAll(); };
    sx.onchange = () => { xcol = sx.value; renderAll(); };
    sy.onchange = () => { ycol = sy.value; renderAll(); };
    root.querySelector("#ex-logx").onchange = (e) => { logx = e.target.checked; renderAll(); };

    const pick = (r) => {
      hl = rid(r);
      if (level === "dept") app.highlightDept(r.code); else if (level === "commune") app.highlightCommune(r.code); else app.highlightCity(r.id);
      renderAll();
    };
    function renderAll() {
      urlState(["explorateur", level, xcol, ycol, logx ? "log" : ""].filter(Boolean).join(":"));
      const C = cols();
      const X = C.find((c) => c[0] === xcol), Y = C.find((c) => c[0] === ycol);
      const shown = [C[0], X, Y, ...C.filter((c) => c !== C[0] && c !== X && c !== Y).slice(0, 5)];
      const rows = getRows();
      const S_ = C.find((c) => c[0] === sort) || C[0];
      rows.sort((a, b) => { const va = S_[2](a) ?? -Infinity, vb = S_[2](b) ?? -Infinity; return desc ? vb - va : va - vb; });
      const tb = root.querySelector("#ex-table");
      tb.innerHTML = `<table><thead><tr><th data-s="">${level === "dept" ? "Département" : level === "commune" ? "Commune" : "Aire d'attraction"}</th>${shown.map(([k, l]) => `<th data-s="${k}">${esc(l)}${sort === k ? (desc ? " ▾" : " ▴") : ""}</th>`).join("")}</tr></thead>
        <tbody>${rows.map((r) => `<tr data-id="${rid(r)}" class="${rid(r) === hl ? "hl" : ""}"><td><span style="color:${color(r)}">●</span> ${esc(label(r))}</td>${shown.map(([, , g, f]) => `<td>${f(g(r))}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
      tb.querySelectorAll("th[data-s]").forEach((th) => th.addEventListener("click", () => { const k = th.dataset.s; if (!k) return; if (sort === k) desc = !desc; else { sort = k; desc = true; } renderAll(); }));
      tb.querySelectorAll("tbody tr").forEach((tr) => tr.addEventListener("click", () => pick(rows.find((r) => rid(r) === tr.dataset.id))));
      // scatter
      const svg = root.querySelector("#ex-svg");
      const W_ = svg.clientWidth || 480, H_ = svg.clientHeight || 420, m = { l: 58, r: 14, t: 14, b: 42 };
      const pts = rows.map((r) => ({ r, x: X[2](r), y: Y[2](r) })).filter((p) => p.x != null && p.y != null && isFinite(p.x) && isFinite(p.y) && (!logx || p.x > 0));
      const tx = (v) => (logx ? Math.log10(v) : v);
      const xs = pts.map((p) => tx(p.x)), ys = pts.map((p) => p.y);
      const [x0, x1] = pad(Math.min(...xs), Math.max(...xs)), [y0, y1] = pad(Math.min(...ys), Math.max(...ys));
      const px = (v) => m.l + (tx(v) - x0) / (x1 - x0) * (W_ - m.l - m.r), py = (v) => H_ - m.b - (v - y0) / (y1 - y0) * (H_ - m.t - m.b);
      const ticks = (a, b) => { const out = []; for (let k = 0; k <= 4; k++) out.push(a + (b - a) * k / 4); return out; };
      const n = pts.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
      let sxy = 0, sxx = 0, syy = 0; pts.forEach((p, k) => { const dx = xs[k] - mx, dy = ys[k] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; });
      const corr = sxy / Math.sqrt(sxx * syy), slope = sxy / sxx, icpt = my - slope * mx;
      svg.setAttribute("viewBox", `0 0 ${W_} ${H_}`);
      const fx = (v) => (logx ? fmt.big(10 ** v) : X[3](v));
      svg.innerHTML = `
        ${ticks(x0, x1).map((v) => `<line x1="${m.l + (v - x0) / (x1 - x0) * (W_ - m.l - m.r)}" x2="${m.l + (v - x0) / (x1 - x0) * (W_ - m.l - m.r)}" y1="${m.t}" y2="${H_ - m.b}" stroke="rgba(255,255,255,.07)"/><text x="${m.l + (v - x0) / (x1 - x0) * (W_ - m.l - m.r)}" y="${H_ - m.b + 16}" fill="#8494a6" font-size="11" text-anchor="middle">${fx(v)}</text>`).join("")}
        ${ticks(y0, y1).map((v) => `<line x1="${m.l}" x2="${W_ - m.r}" y1="${py(v)}" y2="${py(v)}" stroke="rgba(255,255,255,.07)"/><text x="${m.l - 6}" y="${py(v) + 4}" fill="#8494a6" font-size="11" text-anchor="end">${Y[3](v)}</text>`).join("")}
        <text x="${(W_ + m.l) / 2}" y="${H_ - 6}" fill="#d6b46a" font-size="12" text-anchor="middle">${esc(X[1])}</text>
        <text transform="translate(14 ${(H_ - m.b) / 2}) rotate(-90)" fill="#d6b46a" font-size="12" text-anchor="middle">${esc(Y[1])}</text>
        <clipPath id="ex-clip"><rect x="${m.l}" y="${m.t}" width="${W_ - m.l - m.r}" height="${H_ - m.t - m.b}"/></clipPath>
        <line clip-path="url(#ex-clip)" x1="${m.l}" x2="${W_ - m.r}" y1="${py(icpt + slope * x0)}" y2="${py(icpt + slope * x1)}" stroke="rgba(214,180,106,.5)" stroke-dasharray="5 4"/>
        ${pts.map((p) => `<circle class="dot ${rid(p.r) === hl ? "hl" : ""}" data-id="${rid(p.r)}" cx="${m.l + (tx(p.x) - x0) / (x1 - x0) * (W_ - m.l - m.r)}" cy="${py(p.y)}" r="${rid(p.r) === hl ? 7 : level !== "dept" ? Math.max(3, Math.min(10, Math.sqrt(p.r.pop) / 120)) : 5}" fill="${color(p.r)}" fill-opacity=".85"><title>${esc(label(p.r))}\n${esc(X[1])} : ${X[3](p.x)}\n${esc(Y[1])} : ${Y[3](p.y)}</title></circle>`).join("")}
        ${pts.filter((p) => rid(p.r) === hl).map((p) => `<text x="${m.l + (tx(p.x) - x0) / (x1 - x0) * (W_ - m.l - m.r) + 9}" y="${py(p.y) - 8}" fill="#fff" font-size="12">${esc(label(p.r))}</text>`).join("")}`;
      svg.querySelectorAll(".dot").forEach((d) => d.addEventListener("click", () => pick(rows.find((r) => rid(r) === d.dataset.id))));
      root.querySelector("#ex-corr").textContent = `${n} points · corrélation r = ${isFinite(corr) ? corr.toFixed(2).replace(".", ",") : "—"} · couleur = région`;
    }
    requestAnimationFrame(renderAll);
  });
}
function pad(a, b) { const d = (b - a) || 1; return [a - d * 0.05, b + d * 0.05]; }

// ---------------------------------------------------------------- Advisors
export function openAdvisors() {
  setTimeout(() => urlState("conseillers"), 0);
  const C = W.cities, D = W.depts.filter((d) => d.pop), N = W.nat;
  const big = C.filter((c) => c.pop >= 100000);
  const top = (arr, f, n = 3, asc = false) => [...arr].filter((x) => f(x) != null && isFinite(f(x))).sort((a, b) => asc ? f(a) - f(b) : f(b) - f(a)).slice(0, n);
  const nm = (c) => `<span class="linkish" data-city="${c.id}">${esc(shortName(c.name))}</span>`;
  const dn = (d) => `<span class="linkish" data-dept="${d.code}">${esc(d.name)}</span>`;
  const paris = W.cityById.get("001");
  const gshare = paris.gdp / N.gdp * 100, pshare = paris.pop / N.pop * 100;
  const gdph = (d) => d.gdp * 1e6 / d.pop;
  const cadreSh = (c) => pct(c.pcs_cadre, c.jobs), ouvSh = (c) => pct(c.pcs_ouvrier, c.jobs);
  const g12 = (c) => c.pop2012 ? (c.pop / c.pop2012 - 1) * 100 : null;
  const old = (x) => pct((x.pop_65_79 || 0) + (x.pop_80p || 0), x.pop);
  const nucMW = N.mw?.nuc || 0, totMW = Object.values(N.mw || {}).reduce((a, b) => a + b, 0);
  const sumDistricts = {};
  C.forEach((c) => (c.signatures || []).forEach((s) => (sumDistricts[s.title] = (sumDistricts[s.title] || 0) + 1)));
  const advisors = [
    ["💰", "Conseillère économique", "Or & production", [
      `L'aire de ${nm(paris)} produit environ <b>${fmt.pct(gshare, 0)}</b> du PIB métropolitain avec ${fmt.pct(pshare, 0)} de la population.`,
      `PIB par habitant le plus élevé : ${top(D, gdph, 3).map((d) => `${dn(d)} (${fmt.int(gdph(d))} €)`).join(", ")}.`,
      `Les plus faibles : ${top(D, gdph, 3, true).map((d) => `${dn(d)} (${fmt.int(gdph(d))} €)`).join(", ")}.`,
      `Grandes villes les plus ouvrières : ${top(big, ouvSh, 3).map((c) => `${nm(c)} (${fmt.pct(ouvSh(c), 0)} d'ouvriers)`).join(", ")}.`,
    ]],
    ["🔬", "Conseiller scientifique", "Science & savoir", [
      `Part de cadres la plus forte (aires de plus de 100 000 hab.) : ${top(big, cadreSh, 3).map((c) => `${nm(c)} (${fmt.pct(cadreSh(c), 0)})`).join(", ")}. France : ${fmt.pct(pct(N.pcs_cadre, N.jobs), 0)}.`,
      `Plus d'étudiants : ${top(C, (c) => c.students, 3).map((c) => `${nm(c)} (${fmt.int(c.students)})`).join(", ")}.`,
      `Diplômés bac+5 : ${fmt.pct(pct(N.dip_bac5, N.pop_nonscol))} en France, mais ${fmt.pct(pct(paris.dip_bac5, paris.pop_nonscol))} dans l'aire parisienne.`,
    ]],
    ["🎭", "Conseiller culturel", "Culture & foi", [
      `La France protège <b>${fmt.int(N.mh)}</b> monuments historiques, dont ${fmt.int(N.mh_faith)} édifices religieux.`,
      `Départements les plus riches en monuments : ${top(D, (d) => d.mh, 3).map((d) => `${dn(d)} (${fmt.int(d.mh)})`).join(", ")}.`,
      `Musées les plus visités : ${W.wonders.filter((w) => w.kind === "museum").slice(0, 3).map((w) => `<span class="linkish" data-wonder="${w.id}">${esc(w.name)}</span> (${fmt.big(w.value)})`).join(", ")}.`,
      `Capitales du tourisme (lits par habitant, aires de plus de 20 000 hab.) : ${top(C.filter((c) => c.pop > 20000), (c) => ((c.hotel_rooms || 0) * 2 + (c.camp_places || 0) * 3) / c.pop, 3).map(nm).join(", ")}.`,
    ]],
    ["👥", "Conseillère démographique", "Population", [
      `Croissance 2012‑2023 la plus rapide (aires > 100 000 hab.) : ${top(big, g12, 3).map((c) => `${nm(c)} (${fmt.signed(g12(c))})`).join(", ")}.`,
      `Déclin le plus marqué : ${top(big, g12, 3, true).map((c) => `${nm(c)} (${fmt.signed(g12(c))})`).join(", ")}.`,
      `Départements les plus âgés : ${top(D, old, 3).map((d) => `${dn(d)} (${fmt.pct(old(d), 0)} de 65 ans et +)`).join(", ")}.`,
    ]],
    ["⚖️", "Conseiller social", "Bonheur & cohésion", [
      `Niveau de vie médian national : ${fmt.eur(N.med_income)}. Les aires les plus aisées (> 50 000 hab.) : ${top(C.filter((c) => c.pop > 50000), (c) => c.med_income, 3).map((c) => `${nm(c)} (${fmt.eur(c.med_income)})`).join(", ")}.`,
      `Pauvreté la plus forte : ${top(D, (d) => d.poverty, 3).map((d) => `${dn(d)} (${fmt.pct(d.poverty)})`).join(", ")}.`,
      `Logements vacants : ${top(D, (d) => pct(d.dw_vacant, d.dw), 3).map((d) => `${dn(d)} (${fmt.pct(pct(d.dw_vacant, d.dw), 0)})`).join(", ")} : l'envers de la métropolisation.`,
    ]],
    ["⚡", "Conseillère énergie & environnement", "Ressources", [
      `Le nucléaire représente <b>${fmt.pct(100 * nucMW / totMW, 0)}</b> des ${fmt.int(totMW)} MW installés, répartis en ${W.wonders.filter((w) => w.kind === "nuclear").length} centrales.`,
      `Départements les plus boisés : ${top(D, (d) => d.forest, 3).map((d) => `${dn(d)} (${fmt.pct(d.forest, 0)})`).join(", ")}.`,
      `Plus d'arrêtés de catastrophe naturelle : ${top(D, (d) => d.cn_catnat, 3).map((d) => `${dn(d)} (${fmt.int(d.cn_catnat)})`).join(", ")}.`,
      `Plus forte puissance renouvelable : ${top(D, (d) => d.mw_renew, 3).map((d) => `${dn(d)} (${fmt.int(d.mw_renew)} MW)`).join(", ")}.`,
    ]],
    ["🏭", "Conseiller industriel", "Quartiers & spécialités", [
      `Spécialités emblématiques les plus fréquentes : ${Object.entries(sumDistricts).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, n]) => `${esc(t)} (${n})`).join(", ")}.`,
      `Aires les plus industrielles (> 50 000 hab.) : ${top(C.filter((c) => c.pop > 50000), (c) => pct(c.jobs_industry, c.jobs), 3).map((c) => `${nm(c)} (${fmt.pct(pct(c.jobs_industry, c.jobs), 0)})`).join(", ")}.`,
      `Plus forts quotients de localisation : ${C.flatMap((c) => (c.districts || []).map((d) => ({ c, d }))).filter((x) => x.d.jobs > 2000).sort((a, b) => b.d.lq - a.d.lq).slice(0, 3).map((x) => `${nm(x.c)} — ${esc(x.d.label)} ×${fmt.d1(x.d.lq)}`).join(" ; ")}.`,
    ]],
    ["🗳", "Conseiller électoral", "Participation", (() => {
      const fr = W.el.res.FR, ab = (id) => 100 * (1 - fr[id].v / fr[id].i);
      const D_ = W.depts.filter((d) => W.el.res["D:" + d.code]?.["2022_pres_t1"]);
      const dab = (d, id) => { const r = W.el.res["D:" + d.code]?.[id]; return r ? 100 * (1 - r.v / r.i) : null; };
      const non = (d) => W.el.res["D:" + d.code]?.["2005_refe_t1"]?.t.find((x) => x[0] === "Non")?.[2] ?? null;
      return [
        `Abstention au 1ᵉʳ tour de la présidentielle : ${["2002_pres_t1", "2007_pres_t1", "2012_pres_t1", "2017_pres_t1", "2022_pres_t1"].map((id) => `${id.slice(0, 4)} ${fmt.pct(ab(id), 0)}`).join(" → ")}.`,
        `Européennes : ${fmt.pct(ab("1999_euro_t1"), 0)} d'abstention en 1999, ${fmt.pct(ab("2024_euro_t1"), 0)} en 2024.`,
        `Départements les plus abstentionnistes en 2022 (T1) : ${top(D_, (d) => dab(d, "2022_pres_t1"), 3).map((d) => `${dn(d)} (${fmt.pct(dab(d, "2022_pres_t1"), 0)})`).join(", ")}.`,
        `Référendum 2005 : Non à ${fmt.pct(fr["2005_refe_t1"].t.find((x) => x[0] === "Non")[2], 0)} en métropole ; le plus fort dans ${top(D_.filter((d) => non(d) != null), non, 2).map((d) => `${dn(d)} (${fmt.pct(non(d), 0)})`).join(", ")}, le plus faible à ${top(D_.filter((d) => non(d) != null), non, 2, true).map((d) => `${dn(d)} (${fmt.pct(non(d), 0)})`).join(", ")}.`,
        `Lentilles → 🗳 Élections pour cartographier n'importe quel scrutin par hexagone ou par département.`,
      ];
    })()],
    ["🗺", "Explorateur", "Curiosités", [
      `Case la plus haute : ${fmt.int(Math.max(...W.c.elev_max.filter((v) => v != null)))} m (Mont-Blanc).`,
      `Aires d'attraction de Paris, Lyon et Marseille réunies : ${fmt.pct(100 * (paris.pop + W.cities[1].pop + W.cities[2].pop) / N.pop, 0)} des habitants.`,
      `Résidences secondaires record : ${top(D, (d) => pct(d.dw_second, d.dw), 3).map((d) => `${dn(d)} (${fmt.pct(pct(d.dw_second, d.dw), 0)})`).join(", ")}.`,
      `<span class="linkish" data-explore="dept">Ouvrir l'explorateur</span> pour croiser n'importe quelles colonnes.`,
    ]],
  ];
  openModal(`<div class="mh"><h2>🎖 Conseillers</h2><p>Chaque conseiller lit les données et vous fait son rapport.</p></div>
    <div class="advisors">${advisors.map(([ic, n, sub, items]) => `<div class="adv"><header><div class="av">${ic}</div><div><h4>${n}</h4><small>${sub}</small></div></header><ul>${items.map((t) => `<li>${t}</li>`).join("")}</ul></div>`).join("")}</div>`, (root) => {
    root.querySelectorAll("[data-city]").forEach((el) => el.addEventListener("click", () => { closeModal(); app.select({ type: "city", id: el.dataset.city }, true); }));
    root.querySelectorAll("[data-dept]").forEach((el) => el.addEventListener("click", () => { closeModal(); app.select({ type: "dept", id: el.dataset.dept }, true); }));
    root.querySelectorAll("[data-wonder]").forEach((el) => el.addEventListener("click", () => { closeModal(); app.select({ type: "wonder", id: +el.dataset.wonder }, true); }));
    root.querySelectorAll("[data-explore]").forEach((el) => el.addEventListener("click", () => openExplorer("dept")));
  });
}

// ---------------------------------------------------------------- Duel of cities (Top-Trumps style)
export function openDuel(idA, idB) {
  const cities = W.cities.filter((c) => c.pop >= 15000);
  const hexOf = (c) => W.idx.get(c.q * 10000 + c.r);
  const hv = (c, id) => { const i = hexOf(c); return i == null ? null : W.lens[id]?.[i] ?? null; };
  const ROWS = [
    ["👥", "Habitants", (c) => c.pop, fmt.int, 1],
    ["📈", "Croissance depuis 2012", (c) => c.pop2012 ? (c.pop / c.pop2012 - 1) * 100 : null, (v) => fmt.signed(v), 1],
    ["💶", "Niveau de vie médian", (c) => c.med_income, fmt.eur, 1],
    ["🪙", "Richesse produite par habitant", (c) => c.gdp * 1e6 / c.pop, (v) => fmt.int(v) + " €", 1],
    ["🎓", "Diplômés bac+5", (c) => pct(c.dip_bac5, c.pop_nonscol), (v) => fmt.pct(v), 1],
    ["📉", "Chômage", (c) => pct(c.chomeurs, c.actifs), (v) => fmt.pct(v), -1],
    ["🏰", "Monuments historiques", (c) => c.mh, fmt.int, 1],
    ["🧳", "Lits touristiques pour 100 hab.", (c) => ((c.hotel_rooms || 0) * 2 + (c.camp_places || 0) * 3) / c.pop * 100, fmt.d1, 1],
    ["☀️", "Soleil (heures par an)", (c) => hv(c, "clim_sun"), fmt.int, 1],
    ["🌡", "Température moyenne", (c) => hv(c, "clim_temp"), (v) => fmt.d1(v) + " °C", 0],
    ["🥵", "Jours à plus de 30 °C", (c) => hv(c, "clim_hot"), fmt.int, -1],
    ["🏠", "Prix au m² (centre)", (c) => hv(c, "dvf"), (v) => fmt.int(v) + " €", -1],
    ["⛰", "Altitude du centre", (c) => hv(c, "elev"), (v) => fmt.int(v) + " m", 0],
  ];
  const A = W.cityById.get(idA || "001");
  let B = idB ? W.cityById.get(idB) : cities.find((c) => c.id !== idA && c.reg === A.reg) || cities.find((c) => c.id !== idA);
  const opts = (sel) => cities.map((c) => `<option value="${c.id}" ${c.id === sel ? "selected" : ""}>${esc(shortName(c.name))}</option>`).join("");
  const render = () => {
    let sa = 0, sb = 0;
    const rows = ROWS.map(([ic, lab, get, f, dir]) => {
      const va = get(A), vb = get(B);
      const ok = dir !== 0 && va != null && vb != null && isFinite(va) && isFinite(vb) && va !== vb;
      const wa = ok && (dir > 0 ? va > vb : va < vb), wb = ok && !wa;
      if (wa) sa++; if (wb) sb++;
      const max = Math.max(Math.abs(va || 0), Math.abs(vb || 0)) || 1;
      return `<div class="duel-row"><div class="dv ${wa ? "win" : ""}">${wa ? "👑 " : ""}${va == null ? "—" : f(va)}<i style="width:${Math.abs(va || 0) / max * 100}%"></i></div>
        <div class="dl">${ic}<br>${esc(lab)}${dir < 0 ? '<small>moins = mieux</small>' : dir === 0 ? '<small>pour info, pas de point</small>' : ""}</div>
        <div class="dv right ${wb ? "win" : ""}"><i style="width:${Math.abs(vb || 0) / max * 100}%"></i>${vb == null ? "—" : f(vb)}${wb ? " 👑" : ""}</div></div>`;
    }).join("");
    $("duel-body").innerHTML = `<div class="duel-score"><b>${esc(shortName(A.name))}</b> <span>${sa} – ${sb}</span> <b>${esc(shortName(B.name))}</b></div>${rows}
      <p class="rank" style="text-align:center">Pas de « meilleure ville » : chaque ligne gagne selon un critère. Un 👑 pour la plus grande valeur, ou la plus petite quand c'est marqué « moins = mieux ».</p>`;
  };
  openModal(`<div class="mh"><h2>⚔️ Duel de villes</h2><p>Compare deux aires urbaines comme des cartes à jouer.</p></div>
    <div class="ex-controls"><select id="duel-a">${opts(A.id)}</select><span>contre</span><select id="duel-b">${opts(B.id)}</select></div>
    <div id="duel-body" class="duel"></div>`, (root) => {
    root.querySelector("#duel-a").onchange = (e) => { const c = W.cityById.get(e.target.value); if (c) { Object.assign(A, {}); render2(c, null); } };
    root.querySelector("#duel-b").onchange = (e) => { B = W.cityById.get(e.target.value); urlState(`duel:${A.id}:${B.id}`); render(); };
    urlState(`duel:${A.id}:${B.id}`);
    render();
  });
  function render2(c) { openDuel(c.id, B.id); }
}

export function openHelp() {
  openModal(`<div class="mh"><h2>Aide</h2></div><div class="pedia" style="grid-template-columns:1fr"><article>
    <table>
      <tr><td>Glisser · molette · pincer</td><td>Déplacer et zoomer</td></tr>
      <tr><td>Barre de zoom (à droite)</td><td>+ / − ; crans France, Région, Département, Ville, Quartier ; ⌂ toute la France ; ◎ centrer sur la sélection ; ⬚ zoom sur un rectangle</td></tr>
      <tr><td>Double-clic · Maj + double-clic · clic droit</td><td>Zoomer · dézoomer · dézoomer</td></tr>
      <tr><td>Maj + glisser</td><td>Zoomer sur le rectangle dessiné</td></tr>
      <tr><td>Survoler un chiffre 3 secondes</td><td>« D'où vient ce chiffre ? » : source, définition, lien et référence à copier. Sur la carte, l'infobulle ajoute la source de la lentille.</td></tr>
      <tr><td><code>+</code> <code>−</code> <code>F</code> <code>Z</code> <code>X</code></td><td>Zoomer · dézoomer · toute la France · centrer sur la sélection · zoom rectangle</td></tr>
      <tr><td>Clic sur une bannière</td><td>Fiche de la cité (rendements, citoyens, quartiers, merveilles)</td></tr>
      <tr><td>Clic sur une case</td><td>Fiche de la case ; double-clic pour zoomer</td></tr>
      <tr><td><code>/</code> ou <code>Ctrl K</code></td><td>Recherche</td></tr>
      <tr><td><code>L</code></td><td>Toutes les lentilles · <code>1</code>–<code>7</code> lentilles rapides · <code>0</code> terrain</td></tr>
      <tr><td><code>R</code> <code>Y</code> <code>W</code> <code>B</code></td><td>Ressources · rendements des cases · merveilles · frontières</td></tr>
      <tr><td><code>E</code> <code>A</code> <code>P</code></td><td>Explorateur · conseillers · almanach</td></tr>
      <tr><td><code>Échap</code></td><td>Fermer</td></tr>
    </table>
    <p>Le lien de la page conserve la vue, la lentille et la sélection : copiez-le pour partager.</p></article></div>`);
}
