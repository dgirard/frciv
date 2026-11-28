# frciv — la France comme une carte de jeu de stratégie

> La France dessinée comme une partie de *4X* : la métropole en 6 600 hexagones de 10 km, les cinq départements d'outre-mer
> en cartouches, 699 cités, des merveilles,
> des ressources, plus de 80 « lentilles »… et derrière chaque pixel, une donnée publique réelle.

```bash
python3 serve.py        # puis http://localhost:8765
```

---

## What — de quoi s'agit-il ?

### L'origine : un tweet d'Andrej Karpathy

[Andrej Karpathy publie](https://x.com/karpathy/status/2125779541952246039) **usaciv**
([karpathy.ai/usaciv](https://karpathy.ai/usaciv/)) : il a demandé à Claude de peupler une carte façon *Civilization* avec
des données réelles sur les États-Unis. Résultat après 7 heures et 45 000 lignes de code : 31 sources (Census, BEA, BLS,
NOAA, USGS…), une grille hexagonale de 25 km, le PIB devenu « Or », les spécialités industrielles devenues « quartiers »,
la main-d'œuvre devenue « citoyens », 19 lentilles, des conseillers et un explorateur. Et cette phrase :
*« I don't exactly know where I was going with this but it's really fun to browse and play with. »*

**frciv est la même idée appliquée à la France**, construite en une journée, entièrement en conversation avec un agent de
code (Claude Code, modèle Opus 5.5), à partir d'une poignée de demandes en langage naturel.

### Les prompts, tels qu'ils ont été tapés

Toute l'application est sortie de cette suite de demandes (orthographe d'origine) :

1. *« faire la meme chose que https://karpathy.ai/usaciv/ met pour la France »* (avec le texte du tweet)
2. *« il y a de la data ici : https://www.data.gouv.fr/ — j'aimerais une vue sur les villes de plus de 30000 habitants et sur
   les departements. Avoir une evolution des votes aux elections presidentiels/muncipal/legislative/europeenne/referendum
   serait intéressant. »*
3. *« regarde aussi dans data.gouv.fr si il n'y a pas d'autres data intéressantes »*, puis *« Tous types de données qui peuvent etre utile »*
4. *« peux-tu rajouter une maniere d'expliquer a un enfant de 12 ans ce qu'il peut trouver dans cette map et comment le
   trouver […] Proposer aussi des persona […] je te laisse remettre en cause ce que j'ai dit […] Tu peux utiliser gemini
   carbon pour valider l'UX […] Ajouter les données meteo (plus grand gradiant de temperature dans l'année, plus grosse
   modification de gradian en un an / 5 ans / 10 ans / 20 ans / 50 ans), la pluviométrie, les inondations »*
5. Quelques retouches d'interface : *« plutot en menu flottant »*, *« garder le menu ouvert »*.

L'agent a fait le reste : trouver les jeux de données, les télécharger, les comprendre, les réconcilier sur une même grille,
écrire le pipeline Python et le client web, se relire sur captures d'écran, et faire relire l'UX par un autre modèle
(**Gemini 4 Carbon**, deux passes de revue sur captures d'écran, dont les recommandations ont été appliquées).

### Ce que contient la carte

| Dans le jeu | Dans la réalité |
|---|---|
| Terrain (plaines, prairies, collines, montagnes, neiges, marais, forêts) | Corine Land Cover 2018 (IGN) + modèle numérique de terrain |
| Paysage et relief de chaque case (« Prairies et bocage · Collines ») | classes détaillées de Corine, écart-type des altitudes (règles reprises de [franceciv](https://mathieuastruc.com/franceciv/)) |
| Fleuves, autoroutes, routes nationales, voies ferrées | IGN BD CARTO V5 (WFS Géoplateforme), Natural Earth |
| 699 cités | les aires d'attraction des villes de l'INSEE (pôle d'emploi + couronne) ; ou, au choix, les 287 communes de plus de 30 000 hab. |
| Outre-mer | Guadeloupe, Martinique, Guyane, La Réunion et Mayotte en cartouches, chacun dans sa projection officielle (UTM) et à sa propre échelle |
| 🌾 Nourriture · ⚙️ Production · 🪙 Or · 🔬 Science · 🎭 Culture · ⛪ Foi | emplois agricoles et surfaces · industrie, BTP et MW installés · PIB (Eurostat) ventilé par emplois · cadres et étudiants · monuments, musées, tourisme · édifices religieux protégés |
| Citoyens | les emplois par catégorie sociale (« ici, 1 emploi sur 3 est occupé par un cadre, contre 1 sur 5 en France ») |
| Quartiers et spécialités | les secteurs surreprésentés (URSSAF) : Toulouse aéronautique, Grenoble semi-conducteurs, Montbéliard automobile, Cognac spiritueux, Clermont pneumatique, Oyonnax plasturgie… |
| Merveilles | musées les plus visités, patrimoine mondial UNESCO, parcs, grandes universités, centrales nucléaires, grandes gares, aéroports, ports |
| Ressources | vignes, oliviers, blé, bétail, bois, sel, uranium, hydroélectricité, ski… |
| Lentilles (80+) | population, économie, société, immobilier, sécurité, santé, finances locales, énergie, mobilité, climat 1950‑2025, risques, élections 1999‑2026 |

Et autour : fiches de villes, de communes, de départements et de cases ; un **Explorateur** (tableau + nuage de points sur
96 départements, 268 communes ou les grandes aires, avec toutes les colonnes électorales) ; des **Conseillers** qui
racontent les faits marquants ; un **Almanach** qui documente chaque règle et chaque source ; et, pour les débutants,
un menu flottant de **missions** en un clic, une visite guidée, un mode aide, des explications « 💡 En clair », 🎲 un
record au hasard, 🥇/🧊 les records de chaque lentille et ⚔️ des duels de villes.

### D'où viennent les données

Une soixantaine de jeux de données publics, presque tous ouverts sous Licence Ouverte Etalab :

| Domaine | Sources |
|---|---|
| Population, emploi, revenus, logement, diplômes, équipements | INSEE : dossier complet (recensement 2023, Filosofi, BTS, FLORES, BPE, état civil), aires d'attraction des villes, capacité touristique, séries historiques, fichier des prénoms, historique du Code officiel géographique |
| Économie | URSSAF (emploi salarié par commune × APE), Eurostat (PIB par département), DGFiP (comptes individuels des communes 2025) |
| Territoire | IGN Géoplateforme (Corine Land Cover, BD CARTO : cours d'eau, routes), AWS Terrain Tiles, Natural Earth (voies ferrées), geo.api.gouv.fr (communes, EPCI), france-geojson |
| Climat et risques | Météo‑France (séries mensuelles 1950‑2025, ~4 400 stations), Géorisques GASPAR (catastrophes naturelles, PPRI, atlas des zones inondables), ASN/IRSN (radon) |
| Élections | ministère de l'Intérieur via data.gouv.fr : « Données des élections agrégées » (bureau de vote, 1999‑2026), référendums 2000 et 2005 |
| Logement | DVF (prix au m²), carte des loyers 2025, DPE (ADEME), cadastre (piscines), quartiers prioritaires (ANCT) |
| Santé | DREES (accessibilité aux généralistes), FINESS (hôpitaux, EHPAD, pharmacies) |
| Sécurité | SSMSI (délinquance enregistrée 2025), ONISR (accidents de la route 2023‑2025) |
| Éducation, culture | Éducation nationale (IPS des écoles), MESR (étudiants), base Mérimée, fréquentation des musées, festivals |
| Énergie, mobilité | ODRE (registre des installations électriques), Agence ORE (consommations), ARCEP (fibre), base IRVE, aménagements cyclables, SNCF, OurAirports + Eurostat (passagers des aéroports), INSEE (modes de transport domicile-travail, nouveaux arrivants), Data ES (équipements sportifs) |
| Divers | Wikidata (UNESCO, parcs, cathédrales, ports, stations de ski), Agence Bio, Répertoire national des élus, programmes ANCT |

La liste complète, avec un lien par source et la définition de chaque indicateur, est dans l'Almanach de l'application.

---

## So What — pourquoi c'est intéressant

**Parce que la donnée publique française est immense et presque invisible.** data.gouv.fr recense des dizaines de milliers
de jeux de données ; chacun est publié dans son format, à sa maille, avec ses codes. Les croiser demande d'habitude des
semaines : retrouver une commune fusionnée en 2016 dans un fichier électoral de 2002, ramener un registre électrique, un
fichier Excel de la DREES et un shapefile de l'ARCEP à la même géographie, savoir qu'un département n'existe pas dans le
fichier du référendum de 2005. Ici, tout tombe sur la même grille, et chaque nombre dit d'où il vient.

**Parce que la métaphore du jeu fait lire des statistiques à des gens qui n'en lisent pas.** Personne n'ouvre un tableau
INSEE pour le plaisir ; tout le monde clique sur la bannière de sa ville pour voir sa « taille », ses « quartiers » et ses
« merveilles ». Les rendements, les records, le duel de villes, les missions (« Où est-ce qu'on vit le mieux ? », « La
France en 5 minutes », « Qui vote quoi en France ? ») sont des portes d'entrée vers des données sérieuses.

**Parce que les croisements racontent des choses.** Quelques exemples trouvés en se promenant :

- dans les communes de plus de 30 000 habitants, le niveau de vie et l'abstention à la présidentielle 2022 sont
  fortement liés (r = −0,79) ;
- la température moyenne a pris environ **+2,3 °C** entre 1971‑1975 et 2021‑2025 (moyenne des cases, Météo‑France) ;
- l'aire de Paris produit environ 31 % du PIB métropolitain avec 20 % de la population ;
- Toulouse ressort en aéronautique et en numérique, Grenoble en recherche et semi‑conducteurs, Montbéliard en automobile,
  sans qu'aucune de ces étiquettes n'ait été écrite à la main : elles sortent des quotients de localisation.

**Parce que c'est vérifiable et reproductible.** Le pipeline (`pipeline/`) retélécharge et recalcule tout ; l'Almanach
expose les règles, y compris les choix discutables (regroupement des nuances politiques en familles, ventilation du PIB,
interpolation du climat). Une carte qui documente ses propres limites vaut mieux qu'une jolie carte qui les cache.

---

## Now What — la BI est désormais l'affaire de tous

Pendant vingt ans, la *business intelligence* a été un métier : un entrepôt de données, une couche sémantique, un outil
de tableaux de bord, une équipe qui reçoit des demandes et livre des rapports quelques semaines plus tard. Le citoyen,
l'élu d'une petite commune, l'enseignant ou le journaliste local étaient au mieux des *consommateurs* de tableaux de bord
conçus pour d'autres.

frciv montre que ce modèle bascule. **Une personne a décrit ce qu'elle voulait voir, en quelques phrases ; un agent a
trouvé les données, les a nettoyées, modélisées, croisées, visualisées et documentées, et en a fait une application
interactive.** Ce n'est pas un tableau de bord : c'est un *artifact*, une petite application jetable ou durable, taillée
pour une question, générée à la demande, partageable par un lien.

### Ce qui change avec la BI « en mode artifacts »

- **La question précède l'outil.** On ne choisit plus parmi les graphiques que l'outil sait faire ; on demande la vue dont
  on a besoin (« une vue sur les villes de plus de 30 000 habitants », « l'évolution des votes », « expliquer à un enfant
  de 12 ans »), et l'interface est écrite pour elle.
- **Le coût d'une vue tombe presque à zéro.** Un explorateur, une carte, un duel de villes, un parcours guidé : chacun
  aurait été un projet. Ici, ce sont des itérations de conversation. On peut donc se permettre des vues pour un public
  de dix personnes, ou pour une seule réunion.
- **L'interface s'adapte au lecteur, pas l'inverse.** Les missions, les explications « En clair », la visite guidée ont
  été ajoutées parce qu'on a demandé que la carte soit compréhensible par un enfant. Écrire une BI pour un enfant de
  12 ans, c'est écrire une BI pour tout le monde.
- **La relecture devient elle aussi automatisable.** L'UX a été critiquée par un second modèle sur captures d'écran,
  puis corrigée. Le contrôle qualité d'une vue n'attend plus un comité.
- **La donnée ouverte change de statut.** data.gouv.fr cesse d'être un catalogue de fichiers pour devenir une matière
  première qu'un agent peut assembler pour n'importe qui. La valeur d'un jeu de données se mesure à la facilité avec
  laquelle un agent peut le comprendre : schéma documenté, codes stables, maille claire.

### Ce qui ne change pas, et devient même plus important

- **La provenance.** Quand n'importe qui peut fabriquer une carte en une heure, la question « d'où vient ce chiffre ? »
  devient centrale. Chaque artifact devrait, comme ici, embarquer son almanach : sources, dates, définitions, formules.
- **Les choix de modélisation sont politiques.** Classer La France insoumise à part ou dans « l'extrême gauche » de la
  circulaire du ministère, ventiler un PIB départemental par les emplois, rapporter la délinquance aux seuls résidents :
  ces choix existaient déjà dans la BI classique ; ils doivent rester visibles, discutables et réversibles.
- **La littératie des données.** Une corrélation n'est pas une causalité, un taux de délinquance par habitant gonfle
  mécaniquement dans une ville-centre, une interpolation entre stations n'est pas une mesure. Démocratiser la production
  de vues oblige à démocratiser aussi leur lecture critique.
- **Le rôle des équipes data.** Elles ne disparaissent pas : elles passent de la fabrication de rapports à la qualité
  des sources, aux référentiels (codes communes, nomenclatures), aux définitions partagées et à la vérification de ce
  que produisent les agents. Bref, elles deviennent les gardiennes de la matière première.

### Et maintenant, concrètement ?

- **Explorer** : lancez `python3 serve.py`, ouvrez le menu « 🧭 Que veux-tu faire ? » et choisissez une mission.
- **Ajouter une donnée** : dans `pipeline/extra2.py`, un indicateur se déclare en une ligne (`K.add(id, nom, groupe,
  icône, définition, source, numérateur, dénominateur…)`) et devient automatiquement une lentille, une ligne de fiche et
  une colonne de l'explorateur.
- **Ajouter une mission** : un objet dans le tableau `MISSIONS` de `web/js/help.js` (titre, question, étapes = lentilles).
- **Faire la même chose ailleurs** : une autre région, un autre pays, une entreprise. La recette est la même :
  une question, des sources ouvertes, une grille commune, un almanach.
- **Pistes ouvertes** : les collectivités d'outre-mer, les rivières et le réseau ferré, la qualité de l'air, les régionales et
  départementales, un mode « ma commune dans le temps », un déploiement public (GitHub Pages, Cloudflare Pages).

---

## Lancer le site

```bash
python3 serve.py        # http://localhost:8765, sans cache navigateur
```

### D'où vient ce chiffre ?

Survoler un nombre pendant 3 secondes (fiches, rendements, barre du haut, légende, Explorateur, duel, résultats électoraux) affiche sa source : jeu de données, définition, lien vers le producteur et une référence à copier. Un anneau doré se remplit pendant l'attente. Sur la carte, l'infobulle d'une case ajoute la source de la lentille active (`web/js/provenance.js`).

### Partager une vue

L'adresse de la page décrit toujours ce qui est affiché ; le bouton **🔗 Partager** la copie. Paramètres après `#` :

| Paramètre | Exemple | Rôle |
|---|---|---|
| `v` | `v=780,520,6` | centre (km) et zoom |
| `lens` | `lens=clim_warm`, `lens=el:2022_pres_t1:lead:hex` | lentille active |
| `sel` | `sel=city:005`, `sel=dept:29`, `sel=commune:31555` | fiche ouverte |
| `villes` | `villes=communes` | bannières des communes ≥ 30 000 hab. |
| `calques` | `calques=merv,front` (ou `aucun`) | calques affichés : `res`, `rdt`, `merv`, `front`, `reseaux` |
| `mission` | `mission=climat:2` | mission et étape |
| `ouvert` | `ouvert=explorateur:commune:income:abs_2022_pres_t1`, `ouvert=duel:005:002`, `ouvert=almanach:Élections`, `ouvert=conseillers` | fenêtre ouverte |

Le site est 100 % statique (`web/`, environ 12 Mo de données JSON), sans étape de build : il se déploie tel quel sur
n'importe quel hébergeur. Liens directs utiles : `#mission=vacances`, `#lens=clim_warm`, `#villes=communes&sel=commune:31555`.

## Reconstruire les données

```bash
uv venv .venv && uv pip install --python .venv/bin/python \
  requests pandas numpy pillow pyproj shapely pyarrow scipy python-calamine dbfread
.venv/bin/python pipeline/fetch.py          # télécharge les sources dans raw/ (~2 Go, non versionné)
.venv/bin/python pipeline/fetch_bdcarto.py  # cours d'eau ≥ 15 m, autoroutes et nationales (IGN BD CARTO, WFS)
.venv/bin/python pipeline/extract_insee.py  # 92 M de lignes INSEE -> build/insee_wide.parquet
.venv/bin/python pipeline/build.py          # grille hex, terrain, cités, quartiers, merveilles -> web/data/*.json
.venv/bin/python pipeline/elections.py      # scrutins 1999-2026 -> elections.json, elections_hex.json, communes.json
.venv/bin/python pipeline/extra.py          # DVF, loyers, délinquance, IPS, élus, accidents, fibre, radon, QPV, festivals, prénoms
.venv/bin/python pipeline/extra2.py         # catalogue : climat 1991-2020, santé, finances locales, énergie, mobilité, sport, bio, programmes
.venv/bin/python pipeline/climate.py        # climat 1950-2025 (amplitudes, variations sur 1/5/10/20/50 ans, pluies), inondations
```

Deux sources se récupèrent à part (voir `pipeline/fetch.py` pour les URL) : les fichiers électoraux dans `raw/elections/`
et les quatre tuiles Corine Land Cover du WMS de l'IGN dans `raw/clc/` :

```bash
mkdir -p raw/clc && for i in 0 1; do for j in 0 1; do x=$((90000+i*600000)); y=$((6030000+j*600000)); \
curl -s -o raw/clc/clc_${i}_${j}.png "https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=LANDCOVER.CLC18_FR&STYLES=&CRS=EPSG:2154&BBOX=$x,$y,$((x+600000)),$((y+600000))&WIDTH=2400&HEIGHT=2400&FORMAT=image/png"; done; done

mkdir -p raw/elections && cd raw/elections
curl -O https://data-pipeline-open.s3.sbg.io.cloud.ovh.net/elections/general_results.parquet
curl -O https://data-pipeline-open.s3.sbg.io.cloud.ovh.net/elections/candidats_results.parquet
curl -o RF05_BVot.txt https://static.data.gouv.fr/resources/referendum-de-2005-resultats-par-bureaux-de-vote/20150925-112918/RF05_BVot.txt
curl -o RF00_BVot.txt https://static.data.gouv.fr/resources/referendum-de-2000-resultats-par-bureaux-de-vote/20150925-112657/RF00_Bvot.txt
```

## Organisation du code

```
pipeline/            Python : téléchargement, extraction, réconciliation sur la grille, export JSON
  fetch.py           toutes les sources (cache local dans raw/)
  build.py           grille hexagonale Lambert-93, terrain, cités, quartiers, merveilles, ressources
  elections.py       familles politiques, agrégation commune/département/hexagone
  extra.py           immobilier, sécurité, écoles, élus, accidents, fibre, radon, QPV, festivals, prénoms
  geo.py             géographie partagée : pseudo Lambert-93 qui place les DROM en cartouches sur la même grille
  extra2.py          catalogue générique d'indicateurs (classe Catalog)
  climate.py         séries Météo-France 1950-2025, inondations
web/                 client statique, JavaScript sans dépendance
  js/render.js       rendu canvas : hexagones, côtes, frontières, bannières, merveilles, épingles de records
  js/lenses.js       catalogue des lentilles, palettes, formats
  js/ui.js           fiches, infobulles, recherche, légende
  js/modals.js       Almanach, Explorateur, Conseillers, Duel
  js/elections.js    graphiques d'évolution et lentilles électorales
  js/help.js         menu flottant, missions, visite guidée, mode aide, « En clair », surprise
serve.py             petit serveur local sans cache
```

## Limites connues

- Les cinq DROM sont en cartouches à des échelles différentes (cases de 2,5 km à Mayotte, 3,3 à 4 km aux Antilles et à La Réunion, 15 km en Guyane) : comparez des taux, pas des totaux par case. Les collectivités d'outre-mer (Saint-Pierre-et-Miquelon, Saint-Martin, Saint-Barthélemy, Polynésie, Nouvelle-Calédonie, Wallis-et-Futuna) ne sont pas cartographiées : la plupart des sources INSEE ne les couvrent pas.
- Outre-mer : Corine ne couvre que la bande côtière de la Guyane (intérieur classé en forêt d'après le contour du département), Météo-France ne publie pas de série mensuelle pour Mayotte, Filosofi ne publie pas de revenus communaux en Martinique, en Guyane et à Mayotte.
- Une commune est rattachée à une seule case (celle de son centroïde) ; le PIB par commune est une ventilation, pas une mesure.
- Corine est lu à travers le rendu WMS de l'IGN puis reclassé couleur par couleur : seuils prudents sur les ressources.
- Le climat est interpolé entre stations ; l'ensoleillement ne repose que sur ~120 stations.
- Lacunes des sources : Orne et Tarn‑et‑Garonne absents du fichier du référendum 2005, Saône‑et‑Loire des législatives 2002.
- Les familles politiques sont un regroupement des nuances du ministère ; la règle est détaillée dans l'Almanach.

## Crédits et licence

Idée originale : [usaciv](https://karpathy.ai/usaciv/) d'Andrej Karpathy. Code écrit avec Claude Code (Anthropic) ;
revue UX par Gemini 4 Carbon (Google). Données : producteurs cités ci-dessus, sous leurs licences respectives
(principalement Licence Ouverte Etalab 2.0 ; Wikidata CC0 ; OurAirports domaine public). Code sous licence MIT.
