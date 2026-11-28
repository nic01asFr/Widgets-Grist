# Vocabulaire d'Atlas

Un seul terme par notion, au vouvoiement. Les constantes sont dans `lib/vocabulaire.js` : c'est là qu'on les change.

| Notion | Terme affiché | Écarté |
|---|---|---|
| L'action sur le terrain | Relever | saisir, collecter (dans les consignes) |
| L'élément posé sur la carte | Objet | entité, feature |
| Le formulaire d'un objet | Fiche | formulaire de saisie |
| Le projet Atlas | Scène | (le fichier d'export garde son nom « Projet Atlas ») |

Au doigt : « Touchez », jamais « Cliquez » (voir `pourLeDoigt` dans `lib/feuille-mobile.js`). Aucun tutoiement.

## Postures

Noms internes : `preparer`, `exploiter`, `lecture`. Mots publics proposés, à valider par Nicolas :
Modifier, Relever, Consulter (`POSTURES_PUBLIQUES`).

## Garde

`tests/vocabulaire.test.js` refuse les termes écartés dans les textes affichés sur téléphone
(consignes de saisie et de modification au doigt, raison d'une posture indisponible, libellés de posture).
