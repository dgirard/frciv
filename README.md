# frciv — la France comme une carte de jeu de stratégie

> La France dessinée comme une partie de *4X* : la métropole en 6 600 hexagones de 10 km, les cinq départements d'outre-mer
> en cartouches (près de 8 000 cases en tout), 699 cités, des merveilles, des ressources, plus de 100 « lentilles »…
> et derrière chaque chiffre, une donnée publique réelle dont la source s'affiche au survol.

**Essayer en ligne** : [l'artefact claude.ai](https://claude.ai/artifact/PxMeFigdcNho65KbimiNt3) · **En local** :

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
5. *« peux-tu rajouter les dom-toms, trouve une maniere de les rajouter »*
6. *« Regarde si il y a d'autres données que tu peux recuperer et met a jour la map »* (en montrant
   [franceciv](https://mathieuastruc.com/franceciv/) de Mathieu Astruc), puis *« c'est pas terrible. valider avec gemini carbon »*
7. Des retouches d'usage : *« plutot en menu flottant »*, *« garder le menu ouvert »*, *« lorsque l'on puisse echanger une url
   avec # pour retrouver les parametre selectionné »*, *« des possibilités qui permettent de zoomer dezoomer facilelment »*,
   *« Lorsque l'on survole un nombre au bout de 3s donner l'orgine de la data »*.

L'agent a fait le reste : trouver les jeux de données, les télécharger, les comprendre, les réconcilier sur une même grille,
écrire le pipeline Python et le client web, se relire sur captures d'écran, et faire relire l'UX par un autre modèle
(**Gemini 4 Carbon**, quatre passes de revue sur captures d'écran, dont les recommandations ont été appliquées : la note
UX/UI est passée de 4,5 à 8/10 lors de la refonte).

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
| Découpage de chaque lentille | par case, ou une valeur par intercommunalité (1 236), arrondissement (332), département (101) ou région (18) : chiffres officiels de l'INSEE quand il les publie, sinon agrégation des cases |

Et autour : fiches de villes, de communes, de départements et de cases ; un **Explorateur** (tableau + nuage de points sur
101 départements, 287 communes ou les grandes aires, avec toutes les colonnes électorales) ; des **Conseillers** qui
racontent les faits marquants ; un **Almanach** qui documente chaque règle et chaque source ; et, pour les débutants,
un menu flottant de **missions** en un clic, une visite guidée, un mode aide, des explications « 💡 En clair », 🎲 un
record au hasard, 🥇/🧊 les records de chaque lentille et ⚔️ des duels de villes. Une barre de zoom (crans France →
Quartier, zoom sur rectangle), une URL qui garde toute la vue pour la partager, et « D'où vient ce chiffre ? » au survol
de n'importe quel nombre complètent l'ensemble.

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
- **Pistes ouvertes** : les collectivités d'outre-mer, la qualité de l'air, les régionales et départementales, les flux de
  marchandises entre régions, un mode « ma commune dans le temps », des icônes dessinées à la place des emojis, un
  déploiement sur GitHub Pages pour des liens partageables lisibles.

---

## Lancer le site

```bash
python3 serve.py        # http://localhost:8765, sans cache navigateur
```

Ou directement en ligne : [artefact claude.ai](https://claude.ai/artifact/PxMeFigdcNho65KbimiNt3) (même code, mêmes données).

### Se déplacer et zoomer

| Geste | Effet |
|---|---|
| Glisser, molette, pincer | Déplacer, zoomer |
| Barre de zoom à droite | + / − ; crans France, Région, Département, Ville, Quartier ; ⌂ toute la France ; ◎ centrer sur la sélection ; ⬚ zoom sur un rectangle |
| Double-clic · Maj + double-clic · clic droit | Zoomer · dézoomer · dézoomer |
| Maj + glisser | Zoomer sur le rectangle dessiné |
| Touches `+` `−` `F` `Z` `X` | Zoomer, dézoomer, toute la France, centrer sur la sélection, zoom rectangle |
| `/` · `L` · `T` · `C` · `N` · `?` | Recherche · toutes les lentilles · découpage suivant (Maj+T : précédent) · aires ou communes · fleuves et routes · mode aide |

### Découpage : cases, intercommunalités, arrondissements, départements, régions

Chaque lentille chiffrée se lit à cinq échelles : le menu **Découpage** de la légende (ou ▦ dans la barre des lentilles,
touche `T`) donne une seule couleur à chaque intercommunalité, arrondissement, département ou région, trace leurs
frontières et indique au survol la valeur du territoire, son rang, puis celle de la case sous le curseur. Les records 🥇/🧊
de la légende emmènent au territoire concerné. D'où viennent les valeurs (`pipeline/mailles.py`, `web/js/maille.js`) :

- **Indicateurs INSEE** (population, densité, croissance, âges, chômage, emplois et catégories sociales, diplômes,
  logement, niveau de vie médian, pauvreté, médecins, naissances) : le chiffre **officiel** publié pour chaque région,
  département, arrondissement et intercommunalité dans le dossier complet de l'INSEE, avec les mêmes définitions que
  les cases. Le niveau de vie et la pauvreté y sont exacts, alors qu'une moyenne de cases ne l'est pas (la pauvreté
  n'est publiée que pour les communes assez peuplées : la moyenne des cases la surestimait de 9 % par département).
- **Autres taux** (prix, délinquance, finances locales, santé, mobilité…) : moyenne des cases du territoire pondérée
  par leur population ; parts d'emplois pondérées par les emplois ; relief, occupation du sol et climat : moyenne simple
  des cases (elles ont toutes la même surface).
- **Comptages** (monuments, MW installés, lits touristiques, PIB…) : par défaut **pour 100 000 habitants** (PIB : par
  habitant), pour comparer des territoires de tailles différentes ; le total brut reste disponible (`Mesure : Total`).
- Une case est dessinée dans un seul territoire (celui qui couvre le plus de surface de ses communes, comme pour le
  département), mais ses valeurs sont **réparties** entre les territoires de ses communes au prorata de leur population :
  une case à cheval sur Paris et les Hauts-de-Seine compte pour les deux. Contrôle sur les 101 départements : la
  population, le chômage, les cadres et la densité recalculés à partir des cases retombent sur les chiffres officiels.
- Arrondissement de chaque commune : Code officiel géographique 2025 de l'INSEE ; intercommunalités : geo.api.gouv.fr.
  Mayotte n'a pas d'arrondissement : son département en tient lieu. Les lentilles par catégories (régions, paysages,
  famille en tête) restent par case.

### D'où vient ce chiffre ?

Survoler un nombre pendant 3 secondes (fiches, rendements, barre du haut, légende, Explorateur, duel, résultats électoraux) affiche sa source : jeu de données, définition, lien vers le producteur et une référence à copier. Un anneau doré se remplit pendant l'attente. Sur la carte, l'infobulle d'une case ajoute la source de la lentille active (`web/js/provenance.js`).

### Partager une vue

L'adresse de la page décrit toujours ce qui est affiché ; le bouton **🔗 Partager** la copie. Dans un artefact claude.ai,
qui ne transmet qu'une ancre simple, le même état est encodé en `#s-…` ; les deux formes sont acceptées. Paramètres après `#` :

| Paramètre | Exemple | Rôle |
|---|---|---|
| `v` | `v=780,520,6` | centre (km) et zoom |
| `lens` | `lens=clim_warm`, `lens=el:2022_pres_t1:lead:hex` | lentille active |
| `maille` | `maille=epci`, `maille=arr`, `maille=dep`, `maille=reg` | découpage de la lentille (absent : par case) |
| `mesure` | `mesure=total` | comptages en total brut plutôt que pour 100 000 habitants |
| `sel` | `sel=city:005`, `sel=dept:29`, `sel=commune:31555` | fiche ouverte |
| `villes` | `villes=communes` | bannières des communes ≥ 30 000 hab. |
| `calques` | `calques=merv,front` (ou `aucun`) | calques affichés : `res`, `rdt`, `merv`, `front`, `reseaux` |
| `mission` | `mission=climat:2` | mission et étape |
| `ouvert` | `ouvert=explorateur:commune:income:abs_2022_pres_t1`, `ouvert=duel:005:002`, `ouvert=almanach:Élections`, `ouvert=conseillers` | fenêtre ouverte |

Le site est 100 % statique (`web/`, environ 16 Mo de données JSON), sans étape de build : il se déploie tel quel sur
n'importe quel hébergeur. Liens directs utiles : `#mission=vacances`, `#lens=clim_warm`, `#villes=communes&sel=commune:31555`.

## Reconstruire les données

```bash
uv venv .venv && uv pip install --python .venv/bin/python \
  requests pandas numpy pillow pyproj shapely pyarrow scipy python-calamine dbfread pyshp openpyxl
.venv/bin/python pipeline/fetch.py          # télécharge les sources dans raw/ (~2 Go, non versionné)
.venv/bin/python pipeline/fetch_bdcarto.py  # cours d'eau ≥ 15 m, autoroutes et nationales (IGN BD CARTO, WFS)
.venv/bin/python pipeline/extract_insee.py  # 92 M de lignes INSEE -> build/insee_wide.parquet
.venv/bin/python pipeline/build.py          # grille hex, terrain, cités, quartiers, merveilles -> web/data/*.json
.venv/bin/python pipeline/elections.py      # scrutins 1999-2026 -> elections.json, elections_hex.json, communes.json
.venv/bin/python pipeline/extra.py          # DVF, loyers, délinquance, IPS, élus, accidents, fibre, radon, QPV, festivals, prénoms
.venv/bin/python pipeline/extra2.py         # catalogue : climat 1991-2020, santé, finances locales, énergie, mobilité, sport, bio, programmes
.venv/bin/python pipeline/climate.py        # climat 1950-2025 (amplitudes, variations sur 1/5/10/20/50 ans, pluies), inondations
.venv/bin/python pipeline/mailles.py        # arrondissements, EPCI, chiffres officiels par territoire -> mailles.json
```

Trois sources se récupèrent à part (voir `pipeline/fetch.py` pour les URL) : les fichiers électoraux dans `raw/elections/`,
les quatre tuiles Corine Land Cover du WMS de l'IGN dans `raw/clc/` et le Code officiel géographique dans `raw/cog/` :

```bash
mkdir -p raw/cog && for f in v_commune_2025 v_arrondissement_2025; do \
curl -s -o raw/cog/$f.csv https://www.insee.fr/fr/statistiques/fichier/8377162/$f.csv; done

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
  fetch_bdcarto.py   cours d'eau, autoroutes et nationales de la BD CARTO (WFS IGN)
  build.py           grille hexagonale Lambert-93, terrain, cités, quartiers, merveilles, ressources
  elections.py       familles politiques, agrégation commune/département/hexagone
  extra.py           immobilier, sécurité, écoles, élus, accidents, fibre, radon, QPV, festivals, prénoms
  geo.py             géographie partagée : pseudo Lambert-93 qui place les DROM en cartouches sur la même grille
  extra2.py          catalogue générique d'indicateurs (classe Catalog)
  climate.py         séries Météo-France 1950-2025, inondations
  mailles.py         découpages : arrondissement et EPCI de chaque case, parts des cases partagées, chiffres INSEE par territoire
web/                 client statique, JavaScript sans dépendance
  js/render.js       rendu canvas : hexagones, côtes, frontières, bannières, merveilles, épingles de records
  js/lenses.js       catalogue des lentilles, palettes, formats
  js/maille.js       découpage des lentilles : intercommunalités, arrondissements, départements, régions
  js/ui.js           fiches, infobulles, recherche, légende
  js/provenance.js   « D'où vient ce chiffre ? » : source de chaque nombre au survol
  js/modals.js       Almanach, Explorateur, Conseillers, Duel
  js/elections.js    graphiques d'évolution et lentilles électorales
  js/help.js         menu flottant, missions, visite guidée, mode aide, « En clair », surprise
  js/main.js         caméra, zoom (barre, rectangle, gestes), état dans l'URL, partage
  js/data.js         chargement des données, encodage de l'URL
serve.py             petit serveur local sans cache
```

## Limites connues

- Les cinq DROM sont en cartouches à des échelles différentes (îles agrandies ×3 à ×4, Guyane réduite ×0,8 ; cases de 2,5 km à Mayotte à 12,5 km en Guyane, barre de 10 km dans chaque cartouche) : comparez des taux, pas des totaux par case. Les collectivités d'outre-mer (Saint-Pierre-et-Miquelon, Saint-Martin, Saint-Barthélemy, Polynésie, Nouvelle-Calédonie, Wallis-et-Futuna) ne sont pas cartographiées : la plupart des sources INSEE ne les couvrent pas.
- Outre-mer : Corine ne couvre que la bande côtière de la Guyane (intérieur classé en forêt d'après le contour du département), Météo-France ne publie pas de série mensuelle pour Mayotte, Filosofi ne publie pas de revenus communaux en Martinique, en Guyane et à Mayotte.
- Une commune est rattachée à une seule case (celle de son centroïde) ; le PIB par commune est une ventilation, pas une mesure.
- Découpage : hors indicateurs INSEE, la valeur d'un territoire est une moyenne de cases ; une case partagée entre deux territoires y prend la même valeur des deux côtés. Les frontières suivent les cases, pas le tracé exact.
- Corine est lu à travers le rendu WMS de l'IGN puis reclassé couleur par couleur : seuils prudents sur les ressources.
- Le climat est interpolé entre stations ; l'ensoleillement ne repose que sur ~120 stations.
- Lacunes des sources : Orne et Tarn‑et‑Garonne absents du fichier du référendum 2005, Saône‑et‑Loire des législatives 2002.
- Les familles politiques sont un regroupement des nuances du ministère ; la règle est détaillée dans l'Almanach.
- La source affichée au survol d'un chiffre est retrouvée d'après son libellé : un libellé inhabituel peut renvoyer à une source trop générale.
- Les voies ferrées viennent de Natural Earth (réseau simplifié) ; fleuves et routes de la BD CARTO ne couvrent pas tous les DROM.
- Dans l'artefact claude.ai, l'adresse ne suit l'ancre que sur la page de l'artefact elle-même ; ailleurs, utiliser le bouton Partager.

## Toutes les sources de données

49 jeux de données publics, tous téléchargés et recalculés par `pipeline/` (les URL exactes sont dans `pipeline/fetch.py` et `pipeline/fetch_bdcarto.py`). Dans l'application, l'Almanach les liste aussi et le survol d'un chiffre pendant 3 secondes indique sa source.


### Population, emploi, société

| Jeu de données | Millésime | Utilisé pour | Licence |
|---|---|---|---|
| [INSEE — Base du dossier complet](https://www.insee.fr/fr/statistiques/5359146) | RP 2023, Filosofi 2023, BTS 2024, FLORES 2024, BPE 2025, état civil 2025 | Population, âges, emploi au lieu de travail, catégories sociales, diplômes, logement, niveau de vie, pauvreté, salaires, équipements, navettes domicile-travail, migrations résidentielles ; mêmes chiffres par région, département, arrondissement et intercommunalité (découpage) | Licence Ouverte Etalab 2.0 |
| [INSEE — Base du comparateur de territoires](https://www.insee.fr/fr/statistiques/2521169) | 2023 | Contrôle des agrégats par commune | Licence Ouverte Etalab 2.0 |
| [INSEE — Aires d'attraction des villes 2020](https://www.insee.fr/fr/information/4803954) | composition au 01/01/2026 | Les 699 cités et leurs communes | Licence Ouverte Etalab 2.0 |
| [INSEE — Capacité d'hébergement touristique](https://www.insee.fr/fr/statistiques/2021703) | 2025 | Chambres d'hôtel, campings, lentille Tourisme | Licence Ouverte Etalab 2.0 |
| [INSEE — Fichier des prénoms (départements)](https://www.insee.fr/fr/statistiques/7633685) | 1900-2022 | Prénoms les plus donnés par département et décennie | Licence Ouverte Etalab 2.0 |
| [INSEE — Code officiel géographique](https://www.insee.fr/fr/information/8377162) | 2025 | Communes fusionnées ramenées aux codes actuels ; arrondissement de chaque commune et liste des arrondissements (découpage) | Licence Ouverte Etalab 2.0 |
| [geo.api.gouv.fr — Découpage administratif](https://geo.api.gouv.fr/decoupage-administratif) | 2026 | Communes, centroïdes, surfaces, EPCI, communes déléguées | Licence Ouverte Etalab 2.0 |

### Économie

| Jeu de données | Millésime | Utilisé pour | Licence |
|---|---|---|---|
| [URSSAF — Effectifs salariés commune × APE](https://open.urssaf.fr/explore/dataset/etablissements-et-effectifs-salaries-au-niveau-commune-x-ape-last/) | 2024 | Quartiers spécialisés et spécialités emblématiques | Licence Ouverte Etalab 2.0 |
| [Eurostat — PIB par région NUTS 3 (nama_10r_3gdp)](https://ec.europa.eu/eurostat/databrowser/view/nama_10r_3gdp/default/table) | 2024 | Rendement Or (PIB par département, ventilé par emplois) | CC BY 4.0 |
| [DGFiP — Comptes individuels des communes](https://data.economie.gouv.fr/explore/dataset/comptes-individuels-des-communes-fichier-global-2025/) | 2025 | Dépenses, dette, investissement, personnel, taux de taxe foncière | Licence Ouverte Etalab 2.0 |

### Territoire et relief

| Jeu de données | Millésime | Utilisé pour | Licence |
|---|---|---|---|
| [IGN Géoplateforme — Corine Land Cover 2018 (métropole et DROM)](https://geoservices.ign.fr/) | 2018 | Terrain, paysages, forêts, vignes, ressources | Copernicus (accès libre) |
| [IGN — BD CARTO V5 (WFS Géoplateforme)](https://geoservices.ign.fr/bdcarto) | 2026 | Cours d'eau de 15 m de large ou plus, autoroutes et routes nationales | Licence Ouverte Etalab 2.0 |
| [AWS Terrain Tiles (Mapzen : SRTM, EU-DEM…)](https://registry.opendata.aws/terrain-tiles/) | — | Altitude, relief, collines et montagnes | voir attributions Mapzen |
| [Natural Earth 1:10m](https://www.naturalearthdata.com/) | v5.1 | Voies ferrées | Domaine public |
| [france-geojson (Grégoire David)](https://github.com/gregoiredavid/france-geojson) | — | Contours des départements et régions (métropole et outre-mer) | Licence Ouverte Etalab 2.0 |

### Climat et risques

| Jeu de données | Millésime | Utilisé pour | Licence |
|---|---|---|---|
| [Météo-France — Données climatologiques de base mensuelles](https://www.data.gouv.fr/fr/datasets/donnees-climatologiques-de-base-mensuelles/) | 1950-2025 | Normales 1991-2020, amplitudes, variations sur 1 à 50 ans, réchauffement, pluies intenses | Licence Ouverte Etalab 2.0 |
| [Géorisques — Base GASPAR](https://www.georisques.gouv.fr/donnees/bases-de-donnees/base-gaspar) | nov. 2026 | Catastrophes naturelles, inondations, sécheresses, plans de prévention (PPRI), atlas des zones inondables | Licence Ouverte Etalab 2.0 |
| [ASN / IRSN — Potentiel radon des communes](https://www.data.gouv.fr/fr/datasets/connaitre-le-potentiel-radon-de-ma-commune/) | 2019 | Lentille Potentiel radon | Licence Ouverte Etalab 2.0 |

### Élections

| Jeu de données | Millésime | Utilisé pour | Licence |
|---|---|---|---|
| [Ministère de l'Intérieur — Données des élections agrégées](https://www.data.gouv.fr/fr/datasets/donnees-des-elections-agregees/) | 1999-2026 | Présidentielles, législatives, européennes, municipales par bureau de vote | Licence Ouverte Etalab 2.0 |
| [Ministère de l'Intérieur — Référendums de 2000 et 2005 par bureau de vote](https://www.data.gouv.fr/fr/datasets/referendum-de-2005-resultats-par-bureaux-de-vote/) | 2000, 2005 | Quinquennat et traité constitutionnel européen | Licence Ouverte Etalab 2.0 |
| [Ministère de l'Intérieur — Répertoire national des élus](https://www.data.gouv.fr/fr/datasets/repertoire-national-des-elus-1/) | nov. 2026 | Maires, conseillères municipales, âge des maires | Licence Ouverte Etalab 2.0 |

### Logement

| Jeu de données | Millésime | Utilisé pour | Licence |
|---|---|---|---|
| [DVF — Statistiques des valeurs foncières (data.gouv.fr / DGFiP)](https://www.data.gouv.fr/fr/datasets/statistiques-dvf/) | 10 derniers semestres | Prix médians au m² | Licence Ouverte Etalab 2.0 |
| [Ministère de la Transition écologique — Carte des loyers](https://www.data.gouv.fr/fr/datasets/carte-des-loyers-indicateurs-de-loyers-dannonce-par-commune-en-2025/) | 2025 | Loyers d'annonce au m² (appartements, maisons) | Licence Ouverte Etalab 2.0 |
| [ADEME — Diagnostics de performance énergétique, agrégats par commune](https://www.data.gouv.fr/fr/datasets/diagnostics-de-performance-energetique-dpe-des-logements-en-france-agregats-par-commune-departement-et-region-2026/) | 2026 | Passoires thermiques (F, G) | Licence Ouverte Etalab 2.0 |
| [Cadastre DGFiP — Piscines par commune (extraction C. Quest)](https://www.data.gouv.fr/fr/datasets/nombre-de-piscines-par-communes-extrait-du-plan-cadastral/) | 2022 | Piscines privées | ODbL |
| [ANCT — Quartiers prioritaires de la politique de la ville](https://www.data.gouv.fr/fr/datasets/quartiers-prioritaires-de-la-politique-de-la-ville-qpv/) | 2024 | Nombre et noms des QPV | Licence Ouverte Etalab 2.0 |

### Santé

| Jeu de données | Millésime | Utilisé pour | Licence |
|---|---|---|---|
| [DREES — Accessibilité potentielle localisée aux médecins généralistes](https://www.data.gouv.fr/fr/datasets/accessibilite-potentielle-localisee-apl-aux-professionnels-de-sante/) | 2024 | Accès aux généralistes (déserts médicaux) | Licence Ouverte Etalab 2.0 |
| [Ministère de la Santé — FINESS, établissements géolocalisés](https://www.data.gouv.fr/fr/datasets/finess-extraction-du-fichier-des-etablissements/) | mai 2026 | Hôpitaux et cliniques, EHPAD, pharmacies | Licence Ouverte Etalab 2.0 |

### Sécurité

| Jeu de données | Millésime | Utilisé pour | Licence |
|---|---|---|---|
| [SSMSI — Bases statistiques de la délinquance enregistrée](https://www.data.gouv.fr/fr/datasets/bases-statistiques-communale-departementale-et-regionale-de-la-delinquance-enregistree-par-la-police-et-la-gendarmerie-nationales/) | 2025 | Violences, vols, cambriolages, stupéfiants, escroqueries | Licence Ouverte Etalab 2.0 |
| [ONISR — Accidents corporels de la circulation (BAAC)](https://www.data.gouv.fr/fr/datasets/bases-de-donnees-annuelles-des-accidents-corporels-de-la-circulation-routiere-annees-de-2005-a-2025/) | 2023-2025 | Accidents, tués, hospitalisés | Licence Ouverte Etalab 2.0 |

### Éducation et culture

| Jeu de données | Millésime | Utilisé pour | Licence |
|---|---|---|---|
| [Éducation nationale — Indices de position sociale des écoles](https://www.data.gouv.fr/fr/datasets/indices-de-position-sociale-des-ecoles-a-partir-de-2022/) | 2024-25 | IPS moyen, part du privé | Licence Ouverte Etalab 2.0 |
| [MESR — Effectifs d'étudiants inscrits (SISE)](https://data.enseignementsup-recherche.gouv.fr/explore/dataset/fr-esr-sise-effectifs-d-etudiants-inscrits-esr-public/) | 2024-25 | Étudiants, universités-merveilles | Licence Ouverte Etalab 2.0 |
| [Ministère de la Culture — Base Mérimée (monuments historiques)](https://www.data.gouv.fr/fr/datasets/immeubles-proteges-au-titre-des-monuments-historiques-2/) | 2024 | Rendements Culture et Foi, châteaux | Licence Ouverte Etalab 2.0 |
| [Ministère de la Culture — Fréquentation des Musées de France](https://www.data.gouv.fr/fr/datasets/frequentation-des-musees-de-france-1/) | dernière année connue | Musées-merveilles, lentille Musées | Licence Ouverte Etalab 2.0 |
| [Ministère de la Culture — Liste des festivals](https://www.data.gouv.fr/fr/datasets/liste-des-festivals-en-france/) | 2025 | Festivals par commune | Licence Ouverte Etalab 2.0 |

### Énergie

| Jeu de données | Millésime | Utilisé pour | Licence |
|---|---|---|---|
| [ODRE — Registre national des installations de production et de stockage d'électricité](https://odre.opendatasoft.com/explore/dataset/registre-national-installation-production-stockage-electricite-agrege-311224/) | 31/12/2024 | Production électrique, centrales, ressources (uranium, hydro, vent, soleil) | Licence Ouverte Etalab 2.0 |
| [Agence ORE — Consommation annuelle d'électricité et de gaz par commune](https://www.data.gouv.fr/fr/datasets/consommation-annuelle-delectricite-et-gaz-par-commune/) | 2024 | Consommations résidentielles, chauffage électrique | Licence Ouverte Etalab 2.0 |

### Mobilité et équipements

| Jeu de données | Millésime | Utilisé pour | Licence |
|---|---|---|---|
| [SNCF — Fréquentation des gares et liste des gares de voyageurs](https://ressources.data.sncf.com/explore/dataset/frequentation-gares/) | 2025 | Grandes gares, lentille Gares | ODbL |
| [Eurostat — Trafic de passagers des aéroports (avia_paoa)](https://ec.europa.eu/eurostat/databrowser/view/avia_paoa/default/table) | 2022-2025 | Passagers par aéroport | CC BY 4.0 |
| [OurAirports](https://ourairports.com/data/) | 2026 | Position et type des aéroports | Domaine public |
| [data.gouv.fr — Base nationale des IRVE](https://www.data.gouv.fr/fr/datasets/base-nationale-des-irve-infrastructures-de-recharge-pour-vehicules-electriques/) | nov. 2026 | Bornes de recharge électrique | Licence Ouverte Etalab 2.0 |
| [Ecolab (MTE) — Aménagements cyclables sécurisés](https://www.data.gouv.fr/fr/datasets/kilometrage-damenagements-cyclables-securises-pistes-cyclables-et-voies-vertes/) | 2025 | Kilomètres de pistes cyclables | Licence Ouverte Etalab 2.0 |
| [ARCEP — Déploiement du très haut débit fixe](https://www.data.gouv.fr/fr/datasets/le-marche-du-haut-et-tres-haut-debit-fixe-deploiements/) | T2 2026 | Locaux raccordables à la fibre | Licence Ouverte Etalab 2.0 |
| [Ministère des Sports — Data ES, équipements sportifs](https://www.data.gouv.fr/fr/datasets/data-es-recensement-des-equipements-sportifs-et-lieux-de-pratique-complet/) | 2026 | Équipements sportifs, piscines publiques | Licence Ouverte Etalab 2.0 |

### Agriculture

| Jeu de données | Millésime | Utilisé pour | Licence |
|---|---|---|---|
| [Agence Bio / Ecolab — Part de la SAU en agriculture biologique](https://www.data.gouv.fr/fr/datasets/part-de-la-surface-agricole-en-agriculture-biologique-dans-la-surface-agricole-utile/) | 2024 | Lentille Agriculture biologique | Licence Ouverte Etalab 2.0 |

### Programmes publics

| Jeu de données | Millésime | Utilisé pour | Licence |
|---|---|---|---|
| [ANCT — Petites villes de demain](https://www.data.gouv.fr/fr/datasets/programme-petites-villes-de-demain/) | 2026 | Communes lauréates | Licence Ouverte Etalab 2.0 |
| [ANCT / Caisse des Dépôts — Action cœur de ville](https://www.data.gouv.fr/fr/datasets/listes-des-villes-action-coeur-de-ville/) | 2026 | Villes du programme | Licence Ouverte Etalab 2.0 |
| [ANCT — Structures labellisées France services](https://www.data.gouv.fr/fr/datasets/liste-des-structures-labellisees-france-services/) | nov. 2026 | Guichets France services | Licence Ouverte Etalab 2.0 |

### Merveilles

| Jeu de données | Millésime | Utilisé pour | Licence |
|---|---|---|---|
| [Wikidata](https://query.wikidata.org/) | 2026 | Patrimoine mondial UNESCO, parcs nationaux et régionaux, cathédrales, ports, bases militaires, stations de ski | CC0 |

## Crédits et licence

Idée originale : [usaciv](https://karpathy.ai/usaciv/) d'Andrej Karpathy. Code écrit avec Claude Code (Anthropic) ;
revue UX par Gemini 4 Carbon (Google). Données : producteurs cités ci-dessus, sous leurs licences respectives
(principalement Licence Ouverte Etalab 2.0 ; Wikidata CC0 ; OurAirports domaine public). Code sous licence MIT.
