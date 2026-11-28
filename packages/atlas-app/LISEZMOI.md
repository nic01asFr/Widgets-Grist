# Atlas — application de terrain (Android)

Enveloppe Capacitor autour du **meme code** que le widget. Rien n'est duplique :
`scripts/vendoriser.mjs` copie `projects/Atlas/` dans `www/` et remplace les
dependances CDN par des copies locales.

## Pourquoi une application, et pas une PWA

Mesure sur `grist.numerique.gouv.fr` : l'instance repond
`Access-Control-Allow-Headers: Content-Type, X-Requested-With`. L'en-tete
`Authorization` n'y figure pas, et c'est le seul moyen de presenter une cle API
(`?auth=` attend un jeton signe, pas une cle). Depuis un navigateur, toute
requete authentifiee est donc refusee au controle prealable, et cette
configuration ne peut pas etre modifiee cote instance.

`CapacitorHttp` remplace `fetch` par le client HTTP natif : les requetes partent
hors du moteur web, aucune politique d'origine ne s'applique, et l'en-tete
passe. **C'est la raison d'etre de l'APK** — pas la distribution.

> **Le drapeau `CapacitorHttp.enabled` n'est pas optionnel.** Sans lui, un
> `fetch()` dans la WebView reste soumis a CORS et l'application echoue
> exactement comme la PWA. Empaqueter ne suffit pas.

## Construire

```bash
npm install
npx cap add android      # la premiere fois seulement
npm run apk              # -> android/app/build/outputs/apk/debug/app-debug.apk
```

Requiert JDK 17 et le SDK Android (`platforms;android-34`, `build-tools;34.0.0`).

### Les icones

`npm run apk` appelle `scripts/icones.mjs`, qui redessine la marque Atlas a
toutes les densites. Sans lui, `cap add` laisse l'icone generique de Capacitor
et rien ne distingue Atlas dans un tiroir d'applications.

Le script n'a aucune dependance — polygone surechantillonne, PNG passe a
`zlib` — pour qu'une icone n'exige ni `sharp` ni telechargement. Il produit les
cinq densites de `ic_launcher`, l'avant-plan adaptatif (dessine dans les 72 dp
qu'Android ne rogne pas), la couleur de fond et l'ecran de lancement.

`npm test` verifie le cadrage, les densites et l'encodage — dont le debordement
hors zone sure, un defaut qui ne se voit que sur le telephone de quelqu'un
d'autre.

## Ce que l'application sait faire

Se connecter a une instance (adresse + cle API, retenues sur l'appareil),
lister les documents portant une scene Atlas, en ouvrir une. Ensuite, c'est
Atlas — le meme, avec ses couches, sa symbolisation, son relief et son recit.

**Le releve, fiche et formulaires compris.** Le paquet embarque le moteur de
`grist_forms` (vendorise comme les autres dependances). Une **photo** choisie
dans une fiche est versee en piece jointe : l'application se presente avec la
cle d'API, le widget avec le jeton du document. Les deux chemins sont verifies.

## Ce qu'elle demande a l'appareil

| Permission | Pour | Demandee quand |
|---|---|---|
| Position | « Me localiser », l'objet le plus proche (pastille Releve) | au premier toucher de l'un des deux |
| Appareil photo | « Prendre une photo » dans une fiche | a la premiere prise de vue |
| Micro | notes vocales de releve — **a venir**, declare des maintenant | a la premiere utilisation |

`cap add android` ne declare que l'acces a Internet, et Android refuse d'office
une permission non declaree : `scripts/permissions.mjs` complete le manifeste a
chaque construction, et le workflow echoue si l'APK sort sans elles. Android
pose la question au premier usage, pas au lancement — c'est la regle de la
plateforme, et une demande groupee au demarrage, sans contexte, se voit surtout
refusee. Les materiels sont facultatifs : un appareil sans GPS ou sans appareil
photo installe et utilise l'application sans eux.

## Où est la clé API

La clé API et l'adresse de l'instance sont gardées dans le stockage local de l'application (`localStorage` de la
WebView), en clair : ce n'est pas le coffre sécurisé d'Android. Deux mesures en limitent la portée :

- la sauvegarde automatique d'Android est fermée (`allowBackup="false"`, posé par `scripts/permissions.mjs` et
  vérifié par le workflow), pour que le système ne copie pas la clé hors de l'appareil ;
- **Se déconnecter**, dans le menu principal, efface la clé, l'adresse et la liste des scènes de l'appareil. Les
  scènes préparées hors ligne y restent : « Libérer l'espace » les supprime, scène par scène.

La clé vaut pour tout le compte Grist. Sur un appareil perdu ou partagé, révoquez-la depuis le profil Grist.
Le stockage dans le Keystore d'Android reste à faire.

## Ce qu'elle ne sait pas encore faire

- **Hors ligne** : la coquille est embarquee, les donnees ne le sont pas. Sans
  reseau, une scene deja ouverte ne se rechargera pas.
- **iOS** : hors sujet ici. Sur iPhone il reste la PWA, donc limitee aux
  documents lisibles sans authentification.
- **Mise a jour** : aucune automatique. C'est le cout assume d'un second canal
  de distribution.
