# Lecteur .grist

Application autonome (ce n'est pas un widget Grist) : ouvre un fichier `.grist` dans le navigateur, sans instance Grist,
et en fait un `.html` qui s'ouvre d'un double-clic.

## Construire

    node scripts/build-lecteur.js      # écrit published/lecteur/index.html (non versionné, ~12 Mo)
    node --test scripts/build-lecteur.test.js

`published/lecteur/index.html` ne se modifie jamais : la publication le reconstruit.

## Sources (`src/`)

| Dossier | Contenu |
|---|---|
| `page.html` | ossature, avec les marques `@@inclure …@@` qui fixent l'ordre d'assemblage |
| `js/` | le code, découpé par sujet ; les fichiers d'un même bloc partagent leur portée |
| `css/` | design system maison (`theme-maison.css`), thème du document, styles du lecteur |
| `assets/` | Pyodide et le moteur de formules (`gristcalc.py`), compressés |
| `vendor/` | sql.js (tiers, ne pas modifier) |
| `exemple/` | document d'exemple « suivi de projet » avec TaskFlow |

## À respecter

- Le code d'un document inconnu ne s'exécute qu'après accord (`js/confiance.js`).
- « Créer .html » pour un profil retire les données interdites du fichier (`js/regles-acces.js`) : dans le doute, retirer.
- La page produite doit rester **un seul fichier** : « Créer .html » la recopie.
- Aucun nom de document ou de client réel dans les sources.
