# Inventaire des entrées par action (lot 3, sans rien supprimer)

Relevé fait dans `app_v7.js` et `index_v7.html` de la branche `atlas/audit-mobile`. Numéros de ligne à la date du relevé.
Rien n'est retiré ni renommé : ce document sert à décider.

## 1. Le récit

| Entrée | Où | Libellé | Appelle | Posture |
|---|---|---|---|---|
| Rail (bureau) | `index_v7.html:2150` `data-module="recit"` | « Récit » | `openModule('recit')` | Modifier ; masqué en lecture (`:1562`) |
| Palette de commandes (édition) | `app_v7.js:15137` | « Récit » | `openModule('recit')` | Modifier |
| Palette de commandes (lecture) | `app_v7.js:15155` | « Lancer le récit » | `A.storyPlay(0)` | Consulter, si un récit existe |
| Palette de commandes (lecture) | `app_v7.js:15156` | « Récit » | `openModule('recit')` (redirigé vers `storyPlay(0)` en lecture, `:5874`) | Consulter |
| Pastille du dock | `app_v7.js:6764` | « Lire le récit » (court : « Récit ») | `A.storyPlay(0)` | Consulter / Relever |
| Panneau Récit, bouton plein | `app_v7.js:8066` | « Lancer le récit » | `A.storyPlay(0)` | Modifier |
| Panneau Récit, pied | `app_v7.js:8080` | « Lecture » | `A.storyPlay(0)` | Modifier |
| Panneau Récit, ligne d'étape | `app_v7.js:8068`, `:8090` | (nom de l'étape), infobulle « Aller à l'étape » | `A.storyPlay(i)` | Modifier |
| Ouverture automatique | `app_v7.js:8370` | (aucun) | `A.storyPlay(0)` si le document ouvre sur le récit | toutes |
| Feuille « Plus » (téléphone) | absente | | | |

Écarts : trois libellés pour la même action (« Lancer le récit », « Lire le récit », « Lecture »), et le téléphone n'a PAS de Récit dans « Plus » (`index_v7.html:2298-2302` : Lieu, Soleil, Vue & rendu, Formulaires, Catalogue 3D). En Modifier sur téléphone, le récit se lance donc seulement par la palette ou le dock.

## 2. Soleil, 2D / 3D, fonds de plan

| Notion | Entrée | Où | Libellé | Appelle |
|---|---|---|---|---|
| Soleil | Rail | `index_v7.html:2138` | « Soleil » | `openModule('soleil')` |
| Soleil | « Plus » (téléphone) | `index_v7.html:2299` | « Soleil » | `openModule('soleil')` |
| Soleil | Palette | `app_v7.js:15140` | « Soleil » | `openModule('soleil')` |
| Soleil | Pastille du dock | `app_v7.js:6746` | « Soleil » | panneau du dock (`:6882`) |
| 2D / 3D | Pastille du dock | `app_v7.js:6827`, panneau `:6918-6919` | « 2D / 3D » ; boutons « 2D », « 3D » | `A.setView3d(bool)` |
| 2D / 3D | Module Vue & rendu | `app_v7.js:8749-8751` | cartes « Dessus », « 3D », « Rue » | `A.viewPreset('top'\|'3d'\|'street')` |
| 2D / 3D | Rail, « Plus », palette | `index_v7.html:2142`, `:2300`, `app_v7.js:15141` | « Vue & rendu » | `openModule('vues')` |
| Fond de plan | Pastille du dock | `app_v7.js:6830`, panneau `:6943` | « Fonds » | `A.setBasemap(k)` |
| Fond de plan | Module Vue & rendu | `app_v7.js:8770` | « Fond de carte » | `A.setBasemap(k)` |
| Fond de plan | Ouverture par adresse | `app_v7.js:14444` | (paramètre) | `A.setBasemap` |
| Projection | Module Vue & rendu | `app_v7.js:8760` | « Projection » (globe, plan) | `A.setProjection` |

Écarts : « 2D / 3D » (dock) contre « Dessus / 3D / Rue » (module) ne sont pas les mêmes gestes (`setView3d` bascule le relief, `viewPreset` règle aussi la caméra) ; « Fonds » (dock) contre « Fond de carte » (module). En lecture, seul le dock reste (rail et « Plus » masqués, `index_v7.html:2060-2066`).

## 3. L'import

| Entrée | Où | Libellé | Appelle |
|---|---|---|---|
| Panneau Couches, bouton | `app_v7.js:6104` | « Fichier » (infobulle « Ouvrir un fichier GeoJSON ») | `file-input.click()` |
| Panneau Couches, zone vide | `app_v7.js:6121` | « Glissez un fichier » (GeoJSON, GPX, KML, CSV) | `file-input.click()` + dépôt |
| Panneau Couches, sources | `app_v7.js:6106` via `boutonsSourcesImport` (`lib/sources-import.js:31`) | un bouton par source (OSM, IGN…) | `A.<source.ouvrir>()` |
| Panneau Couches, table | `app_v7.js:6107` | « Autre table… » | `A.openLinkTable()` |
| Panneau Couches, création | `app_v7.js:6103` | « Nouvelle couche » | `A.openNouvelleCouche()` |
| Palette | `app_v7.js:15143` | « Importer un fichier » | `file-input.click()` |
| Palette, sources | `app_v7.js:15142` via `entreesPaletteSources` (`lib/sources-import.js:39`) | « Importer depuis OSM / <source> » | `A.<source.ouvrir>()` |
| Palette | `app_v7.js:15145` | « Ouvrir un projet ou un GeoJSON » | `loadProject` (champ `project-input`, autre que `file-input`) |
| En-tête (bureau) | `index_v7.html:2110` | « Ouvrir un projet ou un GeoJSON » | `loadProject` |
| « Plus » (téléphone) | `index_v7.html:2308` | « Ouvrir un projet » | `file-input.click()` |

Écarts : « Fichier » / « Glissez un fichier » / « Importer un fichier » / « Ouvrir un projet » / « Ouvrir un projet ou un GeoJSON » désignent deux champs de fichier différents (`file-input`, `project-input`) sans que le libellé le distingue ; « Plus » envoie « Ouvrir un projet » sur `file-input` (import de couche) alors que l'en-tête et la palette envoient « Ouvrir un projet » sur `project-input`. C'est le seul cas où un même libellé fait deux choses.

## Propositions (non appliquées, à décider)

1. Récit : un seul chemin nommé « Lancer le récit » ; « Lire le récit » (dock) et « Lecture » (panneau) deviennent ce libellé ; ajouter « Récit » à « Plus » sur téléphone.
2. Fonds de plan : « Fond de carte » partout (dock inclus).
3. Import : « Importer un fichier » pour `file-input`, « Ouvrir une scène » pour `project-input`, et corriger « Plus > Ouvrir un projet » qui appelle le mauvais champ si l'intention est d'ouvrir une scène (à vérifier avec Nicolas avant de toucher).
4. 2D / 3D : garder le dock (bascule rapide) et le module (caméra), mais libeller le module « Caméra » ; laisser « 2D / 3D » au dock.
