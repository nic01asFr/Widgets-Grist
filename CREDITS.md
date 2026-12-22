# Crédits et licences des contenus tiers

La [LICENSE](LICENSE) MIT de ce dépôt couvre **le code**. Elle ne couvre pas les
données et les médias listés ici : ceux-ci restent sous la licence de leur
auteur, et leur réutilisation suit **cette** licence, pas la MIT.

Cette page n'est pas une politesse. Une licence Creative Commons portant la
mention « BY » fait de l'attribution une **condition** : sans auteur, titre,
lien et licence nommés, la réutilisation n'est pas autorisée, quelle que soit
l'intention. Tout média ajouté au dépôt doit donc arriver avec ces quatre
informations, ou ne pas y entrer.

---

## Modèles 3D

### `projects/Atlas/demos/cascade-aygalades-marseille/_cascade-sketchfab.glb` (retiré du dépôt le 17/10/2026)

> Ce modèle n'était plus utilisé depuis le 17/09/2026 et la démo des Aygalades n'est plus publiée. Le dossier de la démo a quitté l'arbre
> du dépôt pour ne pas l'alourdir ; il reste dans l'historique git, **d'où cette attribution, qui vaut tant qu'il y figure**.

| | |
|---|---|
| Œuvre | **La Cascade** — relevé photogrammétrique de la cascade des Aygalades, Marseille |
| Auteur | **M.Dailly** ([sketchfab.com/m.dailly](https://sketchfab.com/m.dailly)) |
| Source | [sketchfab.com/3d-models/la-cascade-820f7441157546949d07e3ce52b2287a](https://sketchfab.com/3d-models/la-cascade-820f7441157546949d07e3ce52b2287a) |
| Licence | **CC BY 4.0** — [creativecommons.org/licenses/by/4.0/](https://creativecommons.org/licenses/by/4.0/) |
| Modifications | Matériau `KHR_materials_unlit` converti en PBR (`metallic 0`, `roughness 0.95`, double face). Géométrie et texture inchangées. |

### `projects/Atlas/demos/monument-glb-marseille/`

Ce manifeste référence le **DamagedHelmet** des [Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets)
par son adresse ; aucun fichier n'est copié ici. Modèle de Theo Armour et
contributeurs, sous CC BY 4.0.

### `projects/Atlas/demos/vieille-charite-marseille/chapelle.glb`

> **Non publiable en l'état.** L'origine exacte de ce relevé n'a pas pu être
> retrouvée : le fichier ne porte pas de `asset.copyright`, et la recherche sur
> Sketchfab n'a pas identifié le modèle. Tout ce qu'on en sait est « Sketchfab,
> CC BY-NC », ce qui ne suffit ni à satisfaire le « BY » (auteur et lien
> manquants), ni à cohabiter avec un dépôt sous MIT (la clause NC interdit
> l'usage commercial, que la MIT accorde).
>
> Cette démo reste donc **hors du dépôt** tant que son origine n'est pas établie.
> La démo des Aygalades la remplaçait ; elle n'est plus publiée non plus (vitrine du 03/10/2026), et c'est la scène du Palais Longchamp
> (voir « Scène du Palais Longchamp » plus bas) qui la remplace.

---

## Données géographiques

Toutes les démos Atlas s'appuient sur **OpenStreetMap** :

> © les contributeurs OpenStreetMap — [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)

Les extractions passent par l'API Overpass ; les scripts qui les produisent sont
versionnés à côté des données (`build-from-overpass.mjs`), de sorte que chaque
GeoJSON du dépôt est retraçable jusqu'à sa requête.

Fonds de carte : [OpenFreeMap](https://openfreemap.org/) et
[OpenMapTiles](https://www.openmaptiles.org/), sur données OpenStreetMap.

---

## Scène du Palais Longchamp (vitrine d'Atlas)

`published/atlas/demos/palais-longchamp/` — générée par `projects/Atlas/vitrine-longchamp/fabriquer-scene.py`. Chaque régime de licence reste dans son propre fichier.

| Élément | Source | Licence |
|---|---|---|
| Position, code et catégorie des 643 points lumineux | Ville de Marseille, *Éclairage 2023* (données ouvertes) | Licence Ouverte 2.0 |
| Terrain, sol, voirie, toitures, façades, ouvrages, escaliers, eau, clôtures, arbres (position, hauteur, essence), tracé de la ronde | IGN (RGE ALTI, LiDAR HD, BD TOPO, BD ORTHO) et Panoramax, via la maquette v9.3 de pix2hdr | Licence Ouverte 2.0 |
| Fontaine monumentale (`fontaine-v4.glb`, couche seule) | Adaptation d'une photographie de Wikimedia Commons | CC BY-SA 4.0 |
| Piège lumineux (`piege-lumineux.glb`) | Création de ce dépôt (`piege-lumineux.py`) | Licence Ouverte 2.0 |
| Caractéristiques des luminaires, pièges, relevés, comptages | **Fictifs**, produits par règles (`fabriquer.py`) | — |

Aucune géométrie dérivée d'OpenStreetMap (ODbL) n'est livrée ; le fond de carte est celui du service (© les contributeurs OpenStreetMap, OpenFreeMap, OpenMapTiles).
Les profils de croissance d'arbres de SESAME (usage interne) ne sont pas livrés : les arbres prennent les modèles génériques d'Atlas.

---

## Logiciels embarqués dans le lecteur .grist

`published/lecteur/index.html` est un fichier unique qui contient ces logiciels, chacun sous sa licence.

| Élément | Source | Licence |
|---|---|---|
| sql.js 1.14.2 (SQLite) | [sql-js/sql.js](https://github.com/sql-js/sql.js) | MIT (SQLite : domaine public) |
| Pyodide, avec CPython 3.14 et sa bibliothèque standard | [pyodide/pyodide](https://github.com/pyodide/pyodide) | MPL 2.0 (CPython : PSF) |
| SortableJS 1.15.0, dans les widgets de l'exemple | [SortableJS/Sortable](https://github.com/SortableJS/Sortable) | MIT |
| Atkinson Hyperlegible et Figtree | voir `site/maison/OFL-*.txt` | SIL Open Font License 1.1 |
