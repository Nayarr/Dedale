# Analyse de Formadep360 (source des emplois du temps)

Date de l'analyse : 2026-11-20. Semaines de test : 41 (avant le blocus) et 48.

## 1. Départements (`/Extra/extra_edt?dep=X`)

Scan de `dep=1` à `300`. Un dep invalide renvoie quand même `200`, mais avec une liste vide.
17 départements répondent :

| dep | Département (déduit) | Promos (`value=nom`) | Données semaine 41 |
|---|---|---|---|
| 2 | Chimie | 1 CH1, 2 CH2, 62 CH2Alt, 3 CH3 ACQE, 75 CH3 MPF, 4 indispo, 6 LP CAC, 5 LP TMA | oui |
| 10 | TC | 7 TC1, 8 TC2, 9 TC2Alt, 77 TC3 Alt B, 74 TC3 Alt M, 11 LP AI, 12 LP Banque G1, 100 LP BqAs, 14 LP CPSI, 10 LP MPDV | oui |
| 11 | Génie Biologique | 15 GB1, 16 GB2, 99 GB2 FA BMB, 66 GB2 FA SAB, 70 GB3 DN, 68 GB3 FA BMB, 71 GB3 FA SAB, 67 GB3 FI BMB, 20 LP DDM, 19 LP SAAQ | oui |
| 12 | Mesures Physiques | 21 MP1, 22 MP2, 23 MP2Alt, 69 MP3 Alt, 24 LP MQMOF, 25 LP EREEBAT, 26 Formations ext | oui |
| 13 | GEII | 27 GEII1, 28 GEII2, 65 GEII3Alt, 29 GEIIAlt, 30 LP MIMR | oui |
| 14 | R&T | 37 RT1, 38 RT2, 78 RT3, 32 RTAlt2, 79 RTAlt3, 33 EXT, 34 LP ASReS, 35 LP MERIT FA, 36 ESIPE | oui |
| 18 | GEA (site 1) | 49 GEA1, 50 GEA2, 51 GEA3, 54 Anciens GEA, 55 DU ETPE | partiel |
| 29 | LP (?) | 42 LP DIABC, 44 LP ECMN, 43 LP MDMVD | non |
| 30 | TC (site 2) | 45 TC1, 46 TC2, 47 TC3 | non |
| 31 | GEA (site 2) | 58 GEA1, 57 GEA2, 63 GEA2 Alt, 56 GEA3 Alt, 76 LP Entrepreneuriat, 101 Equipe | oui |
| **32** | **Informatique** | 59 BUT Info 1, 60 FI2, 61 FI3, 73 FA2, 72 FA3 | oui |
| 35 | CPESIP | 95/97 Nord S1/S2, 96/98 Sud S1/S2 | non |
| 36–40 | BUT GB, GC, RT, CS, HSE (autre campus ?) | 89–91, 92–94, 86–88, 83–85, 80–82 | non |

Un département sur deux campus apparaît en double (TC 10/30, GEA 18/31). Les deps 35 à 40 ne publient rien : ils sont sans doute inactifs ou sur un autre site.

## 2. Comment le site charge les données

C'est de l'ASP.NET WebForms (IIS). Il n'y a **pas d'API JSON** : tout le HTML est généré côté serveur, avec `__VIEWSTATE`/postbacks.

Flux observé dans le navigateur :

1. `GET /Extra/extra_edt?dep=32` → pose le cookie `ASP.NET_SessionId`. **La session mémorise le département.**
2. Choix de la promo dans `<select modpromo>` → postback `POST /Extra/extra_edt?dep=32`. Ensuite, l'iframe charge :
3. `GET /multi/multi_edt?type=2&promo=60` → emploi du temps de la semaine courante, avec des boutons de semaine `rptsemaines$ctlNN$ctl00` (value = n° de semaine ISO, title = « Du lundi … au vendredi … »).
4. Clic sur une semaine → postback `POST /multi/multi_edt?type=2&promo=60` (`__VIEWSTATE`, `__EVENTVALIDATION` et le nom du bouton).
5. Version imprimable : `GET /multi/multi_edt_imp?type=2&promo=X&sem=N&nb=0`. La semaine est passée en GET, sans postback.

Constats :

- Sans cookie de session, les URLs `multi/*` renvoient `302` vers la page d'erreur. Un simple `GET extra_edt?dep=…` suffit pour obtenir un cookie valide (pas de login).
- Il faut un **User-Agent navigateur**. Avec celui de curl, ASP.NET sert une page dégradée (sans le `onchange`/postback).
- La **vue imprimable n'est pas fiable** : pour certaines promos (TC1, RT3…), toutes les lignes-jours y sont écrasées à `top:82`. On ne peut alors plus savoir quel jour a lieu un cours. → Il faut utiliser `multi_edt` avec le postback de semaine, et **une session par département** (avec une session dep=32, les promos des autres départements apparaissent « non publiées »).
- Seules les semaines publiées par la direction des études ont des boutons (en ce moment : sem. 36 à 51 pour l'Info, mais parfois une seule semaine pour d'autres départements).
- `type=1,3,4…` → 302. Je n'ai pas trouvé de vue « par salle » ni « par prof » publique.
- Il existe un `txtabonnement` (abonnement iCal ?) dans le JS de la page, mais il n'apparaît pas en accès public. Il est sans doute réservé à l'espace connecté.

## 3. Format des données (dans le DOM)

Chaque séance est un `<div class="dd" id="Layer{idSeance}T…G…">` positionné en absolu. Chaque bloc apparaît **en double** : on dédoublonne sur l'id.

- **Heure** : on la calcule à partir de `left`/`width`, avec 8h00 = 106 px et 104 px/heure (calé sur l'image d'en-tête `barre_edt2.gif`, 8h → 19h30). Les créneaux obtenus (8h00, 9h45, 11h15, 14h00, 15h45…) sont cohérents.
- **Jour** : `top` du bloc, à comparer aux plages des blocs `table.LayerDay` (contenu `lun.<BR>05/10`, hauteur variable selon le nombre de groupes).
- **Texte** : le format est commun à tous les départements : `MODULE<espaces> - SALLE[ - SALLE2]{"|" ou " - "}PROF [TYPE - n]`.
  Exemples : `FI1B-R1.01-Dev - INFO-017|BOUAOUNE` ou `RT1A-RT1A2-R104 SystèmesElec - RT-109 - PARESYS [TP - 2]`.
- `Séance annulée` peut être inséré dans le libellé : **utile pour libérer une salle**.
- La couleur de fond est propre au module.

## 4. Salles (semaine 41, tous départements)

971 séances, 125 salles après normalisation, 128 libellés qui ne sont pas des salles (« DISTANCIEL », « en attente de salle », « Etude gélifiants »…).

| Préfixe | Nb | Exemples |
|---|---|---|
| L1 | 36 | L1-008 … L1-544 (TD, TP chimie/bioch/microbio, salles INFO) |
| L2 | 9 | L2-107 … L2-411 |
| L3 | 17 | L3-007 … L3-416 (GEII) |
| L4 | 10 | L4-001 … L4-022 (TC) |
| RT | 15 | RT-001 … RT-116 |
| INFO | 7 | INFO-002, 013, 016, 017, 018, 019, 112 |
| CH | 3 | CH035, CH040, CH34 |
| Numérotées | 24 | 01–08 (GEA), 030–034 (Chimie), 101–132… → **ambiguës, à qualifier par département** |
| Amphis | 3 | Amphi Chimie, Amphi Droit… |

Normalisation nécessaire : retirer `.`/`_` en fin de nom, les suffixes `TD`/`TP …`/`INFO`, fusionner `RT-006_006BIS`, etc. Les noms de bâtiment (L1–L4, RT, INFO) correspondent bien à un découpage par bâtiment pour la carte.

## 5. Faisabilité et proposition d'architecture

**Faisable**, mais par scraping HTML et non via une API JSON. Comme le site n'expose pas de JSON, on construit **notre propre API** en amont :

```
[Cron scraper] --(1 session/dep, GET + postback semaine)--> HTML Formadep
      | parse (cf. tools/formadep_proto.py)
      v
[BDD : seances(id_formadep, dep, promo, date, debut, fin, salle_norm, module, prof, annulee)]
      v
[API JSON maison] -> /salles/libres?date=&debut=&fin=   /salles/{id}/planning   /reservations
      v
[PWA React TS] (installable iOS/Android, + desktop)
```

- Volume : environ 90 promos × 2 requêtes ≈ 180 requêtes, soit quelques minutes en séquentiel par semaine. On peut rafraîchir les semaines publiées quelques fois par jour, avec un débit modéré (pas de parallélisme agressif).
- Salle « libre » = aucune séance non annulée sur le créneau. **Limite** : on ne voit que les salles qui apparaissent dans au moins un EDT. Une salle jamais utilisée en cours n'apparaîtra pas : il faudra la compléter à la main à partir des plans.
- Le signalement utilisateur (« salle occupée alors qu'elle devrait être libre ») complète bien cette base : il couvre les cours hors Formadep, les réunions et les autres établissements.
- Risques : HTML fragile (positions en pixels, image d'en-tête), dépendance au ViewState, et périodes de perturbation comme le blocus actuel où les EDT ne reflètent pas la réalité. Il faudra aussi vérifier les CGU/droits de Formadep et en parler à l'IUT. Idéalement, il faudrait demander un export officiel (iCal/CSV).

## 6. Prototype

`tools/formadep_proto.py <dep> <semaine> [promo]` → JSON des séances sur stdout. Testé sur dep=32, semaine 41.
