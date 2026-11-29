# Connecteur PostgreSQL / PostGIS d'Atlas — état de la branche `claude/atlas-connecteur-pg`

Écrit pour les personnes qui reprennent le chantier, qui l'installent ou qui le relisent avant fusion. Il dit ce qui existe, comment c'est fait, ce qui a été essayé dans un vrai Grist, et ce qui ne l'a pas été.

Les services côté serveur (contrat SQL, échangeur, installation) vivent dans le dépôt **Grist Postgres**, branche `claude/integrate-datacart-widget-HMzfr`, dossiers `services/pg-postgrest`, `services/pg-echangeur` et `services/pg-deploiement`. Ce document décrit le côté Atlas.

## Ce que fait le connecteur

Atlas lit une base PostgreSQL/PostGIS **existante** et, si la base l'autorise, y écrit. La base reste la source de vérité : Atlas affiche, il ne calcule pas ses droits.

| Ce que voit la personne | Comment c'est fait |
|---|---|
| Une table géographique **modeste** apparaît sur la carte comme une vraie couche d'Atlas (style, ordre, légende, fiche d'entité, filtres) | lue en GeoJSON par zone visible (`lib/vue-import-pg.js`, `lib/pg-lecture.js`) |
| Une **grosse** table (plus de 20 000 lignes) apparaît de la même façon | lue en **tuiles vectorielles** (`lib/pg-tuiles.js`) : Atlas ne détient pas ses entités (`_distant`) |
| Classes, bornes et **catégories** d'une grosse table, et la **légende** qui les liste | statistiques calculées par la base (`atlas.stats`), lues par `valeursDepuisStats` |
| Une couche PG est en **lecture seule** dans Atlas : un clic ouvre la fiche de consultation | verrou dans `app_v7.js` (aucune édition locale) |
| Pour modifier la base : menu de la ligne, « Modifier les données » | `lib/vue-edition-pg.js` : ouvrir une ligne par sa clé ou cliquer une entité, « Enregistrer dans PostgreSQL » |
| Copier une table dans Grist, ou la synchroniser | `lib/vue-sync-pg.js` : comparaison à trois états, conflits toujours demandés |
| Les tables affichées **reviennent à la réouverture** du document | ligne `pgCouches` de `Atlas_Config` (`lib/pg-memoire-couches.js`), après une confirmation d'identité |

## L'architecture, d'un regard

```
Atlas (widget dans Grist) ── jeton Grist ──▶ échangeur ──▶ Grist (valide, lit l'annuaire du document)
        │                                        └── JWT court signé (rôle lecteur ou éditeur, e-mail)
        └── Bearer JWT ──▶ PostgREST ──SET ROLE──▶ PostgreSQL (GRANT, sécurité par ligne, schéma `atlas`)
```

- **Le secret reste chez le propriétaire de la base.** L'échangeur n'a aucun mot de passe de base et ne stocke rien ; PostgREST ne reçoit que la clé publique. Atlas ne voit jamais un secret.
- **Les jetons de passerelle ne vivent qu'en mémoire de la page** : jamais dans les options Grist, `localStorage` ni l'URL.
- **La base décide des droits** (`GRANT`, sécurité par ligne). L'annuaire du document (`Annuaire_PG` : `Email`, `Lecture`, `Ecriture`, `Actif`, `Expire`) ne dit que qui a le rôle lecteur ou éditeur, jamais quelles tables.
- **Une confirmation d'identité** (« Refuser » par défaut) précède tout envoi de l'identité Grist à une adresse. Elle vaut pour la page seulement, rien n'est enregistré.
- **Une base par pile.** Le document retient une adresse (`pgAdresse`) et le client n'expose qu'une connexion, `base` (`lib/pg-postgrest.js`). Plusieurs bases demandent plusieurs piles, ou un échangeur commun devant plusieurs PostgREST (non construit).

## Ce que le document retient, et où

| Où | Quoi |
|---|---|
| `Atlas_Config`, ligne `pgAdresse` | l'adresse de la pile : une saisie par document, pour tout le monde |
| `Atlas_Config`, ligne `pgCouches` | la liste JSON des tables affichées : `url`, `connexion`, `schema`, `table`, `couleur`, `visible` |
| `Atlas_LayerPrefs` | l'apparence d'une couche, comme pour les autres couches |
| `Annuaire_PG` | les droits des personnes |

Règles de la liste `pgCouches` :

- Elle ne se restaure qu'**après** la confirmation d'identité, et seulement pour **cette adresse et cette connexion** ; les entrées d'une autre adresse sont conservées sans être rouvertes.
- Une table mémorisée mais **introuvable** (renommée, supprimée, non accessible à la personne) reste dans la liste, le dit, et apparaît dans la section « Mémorisées, introuvables » du panneau PG avec « Retirer de la liste ». Ce bouton ne touche ni la table ni la base.
- Une liste **illisible** n'est jamais écrasée : Atlas l'annonce et demande de la corriger.
- Les écritures de la liste sont **sérialisées** (`persister()`), et sautées en lecture seule.
- Montrer ou masquer une couche a **deux chemins** : l'œil du panneau PG et l'œil de la liste commune (ou « Tout masquer »). Les deux passent par `poserVisibilite` pour être mémorisés et pour arrêter les lectures de la couche masquée (`visibiliteChangeeParAtlas`). Un défaut venait de là : seule la liste PG le faisait.
- Les couches PG sont **exclues du projet exporté** : la base est la source, le fichier de projet n'en garde pas de copie.

## Ce qui a été essayé dans un vrai Grist

Avec un vrai document (grist.numerique.gouv.fr) et la pile locale installée par `services/pg-deploiement` devant une PostGIS contenant `metier.gros` (500 000 lignes), `metier.batiment` et `metier.zones` :

- Confirmation d'identité, lecture de l'annuaire, couche de 500 000 points en tuiles, fiche de consultation en lecture seule.
- Masquer et retirer une couche, par l'œil du panneau PG **et** par la liste commune : mémorisé, et conservé au rechargement.
- `Ecriture = non` dans l'annuaire : refus côté demande, base intacte. `Ecriture = oui` : écriture sur une couche en tuiles, version incrémentée par le trigger ; la base de l'essai a été remise dans son état d'origine.
- Légende d'une couche catégorisée : les dix catégories de `categorie` avec leurs comptes.
- Table mémorisée introuvable : avertissement, section dédiée, « Retirer de la liste », document revenu à sa valeur d'origine.
- Côté serveur, l'installation en une commande est vérifiée sur Linux par la CI (`.github/workflows/pg-deploiement.yml` du dépôt Grist Postgres).

## Ce qui n'a pas été essayé

- L'**insertion** d'une nouvelle entité (« Nouvelle entité au centre de la carte »).
- Le message d'une **table absente** à l'ouverture d'une ligne, et le cas d'une **liste `pgCouches` illisible** (couverts par des tests, pas par un essai réel).
- Un **vrai certificat Let's Encrypt** : la CI utilise le certificat interne de Caddy.
- **Plusieurs bases** dans un même document : non géré.

## Limites connues

- Une base par pile (voir plus haut).
- Les comptes de la légende d'une grosse table sont ceux de **toute la table** : ils ne suivent pas un filtre actif.
- Pas de lecture par pages d'une couche GeoJSON (une zone trop grande est signalée « tronquée ») ; les grosses tables passent par les tuiles.
- Pas de lot atomique de plusieurs modifications, pas de clé d'idempotence.

## Pour reprendre le travail

- **Tests** : `node --test tests/*.test.js` depuis `projects/Atlas` (la suite entière passe ; les tests du connecteur sont `pg-*.test.js`, `vue-*-pg.test.js`).
- **Versions des modules** : les imports portent `?v=…` (`app_v7.js`, `lib/vue-import-pg.js`, `lib/vue-pg-rendu.js`) ; tout changement d'un module monte son numéro, sinon le navigateur garde l'ancien.
- **Essayer dans Grist** : le widget se sert depuis un serveur local ; la page change de disposition sous une certaine largeur de fenêtre, donc élargir la fenêtre avant de chercher un panneau.
- **Défauts trouvés seulement en vrai** : la visibilité par la liste commune et la légende d'une couche en tuiles passaient les tests et échouaient dans Grist. Pour tout ce qui touche la mémoire du document ou l'affichage, un essai réel reste nécessaire.
