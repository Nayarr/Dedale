# Maquettes (Figma)

L'appli s'appelle **Dédale**. Logo : le labyrinthe crétois, un anneau par bâtiment (Info bleu, R&T violet, Chimie vert), la salle en citron vert au centre et un carré orange à l'écart comme la GEA, sur fond encre (composant « Icône/dedale » et « Logo Dédale / Tuile »). Les pistes explorées sont sur la page « Logo – pistes ».

Fichier : [SallesResa – Pistes de style](https://www.figma.com/design/92UaP8oD6ynLd3GQPNKUoy). Style retenu : **Campus vivant** (évolution de Campus clair après une recherche Dribbble : plus de contraste, une couleur par bâtiment).

## Pages du fichier

| Page | Contenu |
|---|---|
| Pistes de style | Les 3 pistes explorées (Campus clair, Signalétique, Terminal nuit) |
| Logo – pistes | Pistes de logo (A à G) puis déclinaisons de B et G ; retenue : BG « labyrinthe des bâtiments » |
| Pistes v2 | Les 3 variantes de Campus clair (A Campus vivant · retenue, B Focus, C Verre) |
| Composants | Icônes, Pastille, Bouton, Puce, Avatar, Barre d'état, Ligne salle, Barre d'onglets, Champ, Mode de présence, Bannière, Créneau |
| Écrans – mobile | Écrans 390 × 844 répartis en 8 parcours |
| Écran – desktop | Vues PC 1440 × 900 (barre latérale · contenu · détail), une par écran mobile sauf l'itinéraire |
| Plans – Bâtiment Info/RT | Plans du RDC, du 1er et du 2e étage (source de la carte) |
| Carte – concepts v2 | Concepts C1 à C6 de la carte 2D / 3D isométrique, copiés dans les pages écrans |
| Archives (écrans remplacés) | Anciens écrans : carte v1 (19–22, 33–35), choix du pseudo (03, D03) |

## Écrans mobile

| # | Écran | Parcours |
|---|---|---|
| 01 | Connexion (e-mail UPEC) | Accès |
| 02 | Code de vérification | Accès |
| 04 | Installer l'application (PWA) | Accès |
| 05 | Salles libres maintenant (+ bannière blocus) | Trouver une salle |
| 06 | Choisir un créneau | Trouver une salle |
| 07 | Aucune salle libre | Trouver une salle |
| 08 | Chargement | Trouver une salle |
| 09 | Salle libre | Salle |
| 10 | Salle partagée (rejoindre) | Salle |
| 11 | Ne pas déranger (+ « personne ici ») | Salle |
| 12 | Cours en cours | Salle |
| 13 | Feuille « J'y vais » | Salle |
| 14 | Présence à valider | Ma présence |
| 15 | Présence en cours (prolonger / on part) | Ma présence |
| 16 | Prolonger | Ma présence |
| 17 | Signaler une salle | Ma présence |
| 18 | Notifications | Ma présence |
| 19 | Carte 2D · RDC (concepts v2) | Carte |
| 23 | Moi (profil, réglages) | Profil et erreurs |
| 24 | Hors ligne | Profil et erreurs |
| 25 | Itinéraire · aperçu (durée, distance, étapes) | Itinéraire |
| 26 | Itinéraire · guidage au RDC (étape 2/4) | Itinéraire |
| 27 | Itinéraire · changement d'étage (carte passée au 1er) | Itinéraire |
| 28 | Itinéraire · arrivée (« On y est » valide la présence) | Itinéraire |
| 29 | Profs · recherche par nom + profs suivis | Profs |
| 30 | Prof en cours : salle actuelle (« Voir la salle »), prochain moment sans cours | Profs |
| 31 | Prof entre deux cours : sans cours jusqu'à, dernier cours, prochain cours (carte noire cliquable) | Profs |
| 32 | Prof sans cours aujourd'hui : prochain cours et semaine | Profs |
| 36 | Prof · emploi du temps d'aujourd'hui, flèches pour changer de jour | Profs |
| 37 | Prof · emploi du temps du lendemain (bouton « Aujourd'hui » pour revenir) | Profs |
| 38 | Prof · jour sans cours | Profs |
| 39 | Ta formation · BUT (première connexion, étape 1/3) | Emploi du temps |
| 40 | Ta formation · promo (étape 2/3) | Emploi du temps |
| 41 | Ta formation · groupe de TD et demi-groupe de TP (étape 3/3) | Emploi du temps |
| 42 | Onglet EDT : mon emploi du temps, semaine en pastilles, journée en liste | Emploi du temps |
| 43 | Voir un autre groupe (BUT, promo, groupe, demi-groupe, récents) | Emploi du temps |
| 44 | Emploi du temps d'un autre groupe (« Revenir au mien ») | Emploi du temps |
| 45 | Moi · ma formation | Emploi du temps |
| 46 | Onglet EDT sans formation choisie | Emploi du temps |

Le nom affiché est **« Prénom N. »**, tiré de l'adresse UPEC et non modifiable : plus d'écran de choix du pseudo.

## Vues PC (≥ 1024 px)

Même découpage partout : **barre latérale** (navigation Salles / Carte / Emploi du temps / Profs / Moi, filtres de créneau, bâtiment et étage), **contenu** au centre, **détail** à droite (400 px).
Les feuilles mobiles (créneau, J'y vais, prolonger, signaler) deviennent des **fenêtres centrées** sur un voile ; les rappels deviennent des **notifications du navigateur** en haut à droite.
Pas d'**itinéraire** sur PC (on ne se déplace pas avec son ordinateur) : ni écran de guidage, ni bouton « Itinéraire » sur les fiches.

| Vue | Correspond à | Disposition |
|---|---|---|
| D01–D02 | 01–02 accès | identité visuelle à gauche, formulaire à droite |
| D05 | 05 + 10 | grille de salles, salle partagée en détail |
| D06 | 06 | fenêtre « Quand ? » |
| D07 | 07 | aucune salle libre, sans panneau de détail |
| D24 | 24 | hors ligne : bannière + « Réessayer » |
| D09, D11, D12 | 09, 11, 12 | fiche salle (libre, ne pas déranger, cours) à droite |
| D13, D17 | 13, 17 | fenêtres « J'y vais » et « Que se passe-t-il ? » |
| D14 | 14 | présence à valider en tête de liste |
| D15, D16, D18 | 15, 16, 18 | ma présence au centre, fenêtre « Prolonger », notifications |
| D23 | 23 | réglages au centre |
| D19, D20 | 19 | carte 2D plein écran ; salle choisie, fiche à droite |
| D33, D34, D35 | — | carte 3D isométrique : bâtiment fermé ; RDC ouvert avec une salle choisie ; 1er étage |
| D29, D31, D32 | 29–32 | recherche de profs au centre, fiche du prof à droite |
| D36, D37, D38 | 36–38 | fiche du prof : changer de jour dans l'emploi du temps |
| D39, D41 | 39–41 | première connexion : formation, identité visuelle à gauche |
| D42 | 42 | emploi du temps : semaine en grille, détail du cours à droite |
| D43 | 43 | fenêtre « Voir un autre groupe » |

### Carte

Une seule grande carte, navigable comme Google Maps (déplacer, zoomer), sans changer d'écran entre bâtiments :
R&T, Info et Chimie sont regroupés autour de la cour, la GEA est à l'écart.
En 2D, le **sélecteur d'étage** (RDC / 1er) flotte à droite avec le bouton « me localiser ».
Vue dézoomée : nombre de salles libres par bâtiment ; vue zoomée : chaque salle colorée selon son état ;
toucher une salle ouvre une fiche (état, prochain cours, « Détails », « J'y vais »).

Un bouton **2D | 3D** en haut à droite change de vue, sans quitter l'écran.

| | 2D (écran 19, D19, D20) | 3D (D33, D34, D35) |
|---|---|---|
| Rôle | Trouver une salle et y aller (vue par défaut) | Comprendre le site : où est chaque bâtiment, à quel étage est une salle |
| Affichage | Plan d'un étage vu de dessus | Vue isométrique : bâtiment en volume qu'on fait pivoter |
| Étage | Sélecteur RDC / 1er / 2e | Bâtiment fermé ; le toucher l'**ouvre** au RDC, puis le sélecteur change d'étage |
| Salle cherchée | Fiche en bas (mobile) ou à droite (PC) | En relief sur son étage, avec sa pastille et un repère |
| Itinéraire | Prévu (écrans 25–28), pas encore codé | Non |

Les deux vues lisent **les mêmes données** : le contour de chaque salle, des couloirs et des escaliers par étage, tirés une seule fois des plans.
La 3D se construit en donnant de la hauteur à ces contours (pas de modélisation à la main).
Côté code : 2D et 3D en SVG. La 3D est une vue isométrique « à plat » (rotation puis écrasement vertical) ; les volumes sont des empilements de la même forme. On ouvre le bâtiment étage par étage.
Gestes comme Google Maps, en 2D et en 3D : un doigt (ou glisser) déplace ; pincer ou la molette zoome sous le doigt ; deux doigts qui tournent (ou clic droit / Ctrl + glisser) font pivoter autour du point touché ; double appui ou double clic = zoom avant. Une **boussole** apparaît dès que la carte est tournée et la remet dans son sens de départ. En 2D, les textes restent droits. Dézoom de la 3D limité pour ne pas déformer les volumes.

Concepts v2 (C1 à C6) : plans réels du bâtiment Info / R&T, Chimie et GEA en « plan à venir », cour avec fontaine et abri à vélos.

### Profs

Nouvel onglet « Profs » (barre d'onglets et menu de la vue PC). On cherche un prof par son nom tel qu'il apparaît dans Formadep (nom de famille en majuscules).
La fiche dit, d'après l'emploi du temps : **où il a cours maintenant** (salle, bâtiment, jusqu'à quelle heure, « Voir la salle »),
sinon **jusqu'à quand il est sans cours** avec son dernier et son prochain cours, ou son **prochain jour de cours**.
Des flèches parcourent son emploi du temps jour par jour (écrans 36 à 38). On peut suivre un prof (étoile) et demander une notification à la fin de son cours.
Ce n'est pas une localisation en direct : un prof sans cours peut être au bureau, en réunion ou absent, et l'appli le dit.

Données : colonne `classes.teacher` déjà remplie par le scraper. À traiter côté API : plusieurs profs dans une séance (« NOM1,NOM2 »),
libellés qui ne sont pas des profs (« Autonomie FI2C », « ABSENCE »…), séances sans salle (GEA). Les maquettes utilisent des noms fictifs.

### Emploi du temps

Onglet **EDT** (icône calendrier) entre Carte et Profs. À la première connexion, on indique son BUT, sa promo et son groupe
(« Plus tard » possible) ; la formation est enregistrée sur le compte (`profiles.promo_id`, `group_td`, `group_tp`) et se change dans Moi.

Les groupes ne sont pas une donnée à part dans Formadep : ils sont au début de l'intitulé de chaque séance
(`FI1A-FI1A2-R1.05-SQL` = groupe de TD FI1A, demi-groupe de TP FI1A2 ; FA3A = alternance, 3e année, groupe A).
Une séance sans préfixe concerne toute la promo. Les groupes proposés sont donc ceux qui existent dans les séances récupérées.
On peut regarder l'emploi du temps de n'importe quel groupe, sans changer le sien.

### Itinéraire

Accessible via « Itinéraire » sur la fiche d'une salle (carte) ou après « J'y vais ».
Guidage **étape par étape** (« Précédent » / « Suivant ») plutôt que suivi GPS : en intérieur le GPS n'est pas
assez précis, surtout pour l'étage. À chaque étape la carte se recentre et bascule d'étage automatiquement
(l'étage de destination est signalé en pointillé sur le sélecteur). À l'arrivée, « On y est » valide la présence.
Les plans devront fournir, en plus des salles : entrées, escaliers/ascenseurs et couloirs (graphe de circulation).

## Tokens

Les couleurs sont des variables Figma (collection « Couleurs », mode « Clair ») avec leur nom CSS, à reprendre tel quel dans le front :

| Variable | CSS | Valeur |
|---|---|---|
| fond/page | `--color-bg-page` | #F4F1EA |
| fond/surface | `--color-bg-surface` | #FFFFFF |
| fond/surface-2 | `--color-bg-surface-2` | #EAE6DC |
| fond/encre | `--color-bg-ink` | #141414 |
| texte/principal | `--color-text-primary` | #141414 |
| texte/secondaire | `--color-text-secondary` | #6B675E |
| bordure/defaut | `--color-border-default` | #E6E1D6 |
| action/principal · action/sur-principal | `--color-action-primary` · `--color-action-on-primary` | #141414 · #D4F56A |
| accent/citron | `--color-accent-lime` | #D4F56A |
| batiment/info (+ fond) | `--color-building-info` | #2F6BFF / #E3ECFF |
| batiment/rt (+ fond) | `--color-building-rt` | #7B5CFF / #ECE7FF |
| batiment/chimie (+ fond) | `--color-building-chimie` | #00A06A / #DDF5EC |
| batiment/gea (+ fond) | `--color-building-gea` | #FF7A1A / #FFEBDC |
| etat/libre (+ fond) | `--color-state-free` | #0E8A5F / #DDF5EC |
| etat/partagee (+ fond) | `--color-state-shared` | #B86E00 / #FFF0CF |
| etat/dnd (+ fond) | `--color-state-dnd` | #E0452B / #FFE3DC |
| etat/cours (+ fond) | `--color-state-class` | #6B675E / #EAE6DC |
| etat/signalee (+ fond) | `--color-state-reported` | #7B5CFF / #ECE7FF |
| alerte/fond · alerte/texte | `--color-warning-bg` · `--color-warning-text` | #FFF0CF · #7A4A00 |

Signature visuelle : boutons principaux en pilule noire au texte citron, barre d'onglets noire flottante (onglet actif citron),
cartes « héros » noires ou à la couleur du bâtiment avec formes géométriques (cercles, carré incliné),
bâtiments colorés sur la carte, repère vertical coloré selon l'état sur chaque ligne de salle.

Typo : **Bricolage Grotesque** (titres, codes de salle) + **Inter** (texte). 13 styles de texte : Affichage 36, Titre 28, Code salle XL 44, Intertitre 20, Code salle 20, Sous-titre 17, Corps 15, Corps fort 15, Bouton 16, Légende 13, Légende forte 13, Étiquette 12, Petit 11.

Correspondance avec l'API : les 5 états affichés suivent `room_status().status` (`free`, `shared`, `dnd`, `occupied` → « Signalée », `class` → « En cours »).
