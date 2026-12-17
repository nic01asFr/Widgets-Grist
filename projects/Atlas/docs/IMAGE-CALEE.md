# Image calée — poser un plan ou une carte ancienne sur la carte

Une image (plan de bâtiment, carte ancienne, relevé scanné) devient une couche d'Atlas : elle se place sur la carte, se cale par des repères, se règle comme un raster et se garde dans le document Grist.

## Ce que fait la personne

1. **Ouvrir l'image** (fichier, ou adresse https). Atlas la pose au centre de la carte.
2. **Placer à la main** : déplacer, agrandir, tourner l'image jusqu'à ce qu'elle recouvre à peu près son lieu. « Orienter la carte comme l'image » tourne la carte au lieu de l'image. Deux repères de départ, provisoires, sont posés d'après ce placement.
3. **Caler par repères** (facultatif, pour être précis) : choisir un point reconnaissable sur l'image, puis le même point sur la carte. Chaque repère affiche son écart en mètres, et la carte montre une flèche entre le point posé et celui que le calage prévoit. Le panneau juge le calage (écart moyen, pire écart).
4. **Poser l'image** : elle devient une couche (visibilité, ordre, opacité, luminosité, contraste, saturation, teinte, papier transparent).

## Calage

| Mode | Repères | Effet |
|---|---|---|
| Plan à l'échelle (similitude) | 2 ou plus | échelle, rotation, position ; aucune déformation |
| Scan déformé (affine) | 3 ou plus | étirement permis |

- Avec trois repères en mode affine, l'écart est toujours nul : le panneau le dit et demande un quatrième point pour vérifier.
- Les repères provisoires du placement pèsent 0,15 ; un repère posé à la main pèse 1. L'épinglage d'un repère sûr (poids fort) n'est pas fait.
- Points superposés, alignés ou image retournée : refusés avec un message.
- Calcul en Web Mercator ; modules `calage-image`, `calage-seance`, `calage-panneau`, `calage-placement`, `calage-zoom`.

## Dans le document Grist

Table **`Atlas_Images`**, une ligne par image : `Cle`, `Nom`, `Visible`, `Opacite`, `Modele`, `Largeur`, `Hauteur`, `Points` (JSON), `Reglages` (JSON), `Adresse`, `Empreinte`, `Image` (pièce jointe). Module pur `lib/images-document.js`, branché dans `persisterImagesDocument` et `remettreImagesDocument` d'`app_v7.js`.

- **L'image part en pièce jointe** du document ; une image donnée par une adresse https garde son adresse, sans rien verser.
- **Créée seulement par une écriture** : ouvrir un document ne crée jamais la table.
- **Reversée seulement si elle change** (empreinte FNV-1a) : un réglage de luminosité met à jour une ligne, il ne reverse pas l'image.
- **Une ligne n'est retirée que si Atlas l'a lue ou écrite dans la session** : une ligne qu'Atlas n'a pas comprise reste intacte.
- **Une ligne est une donnée non fiable** : clé, repères, taille et adresse sont vérifiés ; ce qui ne se restaure pas est dit (« Image calée non remise — … »).
- L'écriture suit `enregistrerAuto` (états Enregistré / Échec) ; la restauration a lieu au démarrage, y compris en lecture seule.
- Plafond de 8 Mo par image.

## Pièges

- Une image calée n'a pas d'entités : `layer.geojson` est nul. Tout code qui parcourt les entités d'une couche doit le tolérer (`fitToLayer` lisait `layer.geojson.features`).
- `markDirty()` doit suivre toute action qui change l'image (visibilité, suppression), sinon l'enregistrement automatique ne part pas.
- Des repères posés à l'estime donnent des écarts de dizaines de mètres, voire un plan déformé en mode affine : choisir des points que la carte montre sans ambiguïté (angle de bâtiment, croisement, bassin).

## Éprouvé, et pas éprouvé

Éprouvé dans un navigateur avec un faux Grist en mémoire, plan du Palais Longchamp (1925, domaine public, Wikimedia Commons) : création de la table et de la ligne, pièce jointe, une seule mise à jour par réglage, rechargement, suppression, document avec lignes saines et lignes cassées.

Pas éprouvé : vrai Grist (téléchargement de la pièce jointe, versement HTTP réel), tactile, image proche du plafond, écritures simultanées.

Tests : `tests/images-document.test.js` (30), calage et couche image dans leurs fichiers de test.
