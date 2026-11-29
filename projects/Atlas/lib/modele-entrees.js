/**
 * Le modele des entrees d'Atlas : pour chaque bouton ou commande du code, OU il se trouve selon la taille du
 * widget (S, M, L), dans quels modes il existe, et dans quels hotes.
 *
 * Ce module ne dessine rien. Il est la liste de reference que lit `tests/modele-entrees.test.js` : le test
 * releve les entrees dans `index_v7.html` et `app_v7.js` (rail, onglets, feuille Plus, en-tete, commandes de la
 * carte, palette, pastilles du dock, interrupteurs de rendu, menu principal) et echoue si l'une d'elles n'a pas
 * de place ici. Une entree ajoutee au code sans place dans ce modele est donc un test rouge, pas un oubli
 * qu'on decouvre sur un telephone.
 *
 * Trois statuts, et un seul :
 *   - une place : `S`, `M`, `L` disent ou l'entree se trouve sur chaque disposition ;
 *   - une absence voulue : `raison` dit pourquoi elle n'existe pas sur une disposition (`null` + raison) ;
 *   - `aTrancher: true` : l'entree existe dans le code, sa place sur la nouvelle disposition n'est pas decidee.
 *     La liste est exportee (`ATRANCHER`) et gardee par le test : une entree de plus s'y ajoute en le disant.
 *
 * Pas de renommage : `texte` est le libelle TEL QUE LE CODE L'ECRIT aujourd'hui, et le test verifie qu'il y est
 * encore (le modele ne derive pas du code sans que le test le dise).
 *
 * Module PUR (donnees et fonctions de lecture, sans DOM).
 */

export const VERSION = '1.0.0';

/** Les trois dispositions, calculees sur la largeur du widget (lot C) : S jusqu'a 600 px, M de 601 a 1099, L au-dela. */
export const DISPOSITIONS = Object.freeze({ S: { max: 600 }, M: { min: 601, max: 1099 }, L: { min: 1100 } });

export const MODES = Object.freeze({ M: 'preparer', R: 'exploiter', C: 'lecture' });
const M = 'preparer', R = 'exploiter', C = 'lecture';
const TOUS_MODES = [M, R, C];
const TOUS_HOTES = ['navigateur', 'grist', 'appli'];

/** Disposition d'un widget selon sa largeur utile en pixels. */
export function dispositionPourLargeur(largeur) {
  const w = Number(largeur);
  if (!Number.isFinite(w) || w <= DISPOSITIONS.S.max) return 'S';
  return w < DISPOSITIONS.L.min ? 'M' : 'L';
}

/**
 * Les modules : le rail (M, L) et, sur S, trois onglets plus « Plus ». `s` dit ou chaque module se trouve sur S.
 * `id` est la valeur de `data-module` du rail.
 */
export const MODULES = Object.freeze([
  { id: 'lieu', texte: 'Lieu', modes: [M], s: 'plus' },
  { id: 'couches', texte: 'Couches', modes: [M, R], s: 'onglet' },
  { id: 'soleil', texte: 'Soleil', modes: [M], s: 'plus' },
  { id: 'vues', texte: 'Vue & rendu', modes: [M], s: 'plus' },
  { id: 'controles', texte: 'Contrôles', modes: [M], s: 'onglet' },
  { id: 'recit', texte: 'Récit', modes: [M, R], s: 'onglet' },
  { id: 'formulaires', texte: 'Formulaires', modes: [M], s: 'plus' },
  { id: 'reglages', texte: 'Catalogue 3D', modes: [M], s: 'plus' },
]);

/** Ce que contient la feuille « Plus » des telephones (actions de projet). */
export const ACTIONS_PLUS = Object.freeze([
  { id: 'enregistrer', texte: 'Télécharger le projet' },
  { id: 'charger', texte: 'Ouvrir un projet' },
  { id: 'exporter', texte: 'Exporter…' },
  { id: 'annuler', texte: 'Annuler' },
  { id: 'retablir', texte: 'Rétablir' },
  { id: 'droits', texte: 'Droits' },
]);

/**
 * Les commandes de l'en-tete et de la carte : id du DOM, libelle d'aujourd'hui, place par disposition.
 * `S` : ou sur un telephone ; `M`, `L` idem. `null` = absence voulue (avec `raison`).
 */
export const COMMANDES = Object.freeze([
  { id: 'btn-posture', texte: 'Posture', modes: TOUS_MODES, hotes: TOUS_HOTES, S: 'En-tête, à droite', M: 'En-tête, à droite', L: 'En-tête, à droite' },
  { id: 'hote-edition', texte: 'Changer de posture', modes: [C], hotes: ['appli'], S: 'Bouton de la carte', M: 'Bouton de la carte', L: 'Bouton de la carte',
    note: 'Application en lecture : la barre du haut est retirée, la bascule passe sur la carte.' },
  { id: 'user-badge', texte: 'Droits sur ce document', modes: TOUS_MODES, hotes: ['grist'], S: 'En-tête, rond (toucher : le détail) ; aussi Plus › Projet › Droits', M: 'En-tête, rond avec initiales', L: 'En-tête, rond avec initiales' },
  { id: 'cmdk-trigger', texte: 'Rechercher', modes: TOUS_MODES, hotes: TOUS_HOTES, S: 'Loupe de l’en-tête', M: 'Loupe de l’en-tête', L: 'Barre de l’en-tête, Ctrl K' },
  { id: 'hote-recherche', texte: 'Rechercher un objet, une couche, un lieu', modes: TOUS_MODES, hotes: ['appli'], S: 'Bouton de la carte', M: 'Bouton de la carte', L: 'Bouton de la carte',
    note: 'Barre retirée (application) : la recherche passe sur la carte.' },
  { id: 'btn-annuler', texte: 'Annuler', modes: [M], hotes: TOUS_HOTES, S: 'En-tête (icône) ; aussi Plus › Projet', M: 'En-tête (icône)', L: 'En-tête (icône)' },
  { id: 'btn-retablir', texte: 'Rétablir', modes: [M], hotes: TOUS_HOTES, S: 'En-tête (icône) ; aussi Plus › Projet', M: 'En-tête (icône)', L: 'En-tête (icône)' },
  { id: 'btn-load', texte: 'Ouvrir un projet ou un GeoJSON', modes: [M, R], hotes: ['navigateur', 'appli'], S: 'Plus › Projet', M: 'En-tête (icône)', L: 'En-tête (bouton)' },
  { id: 'btn-save', texte: 'Télécharger le projet (.json)', modes: [M], hotes: ['navigateur'], S: 'Plus › Projet', M: 'En-tête (icône)', L: 'En-tête (bouton)' },
  { id: 'btn-export', texte: 'Exporter (GeoJSON, CSV, KML, GPX, image)', modes: [M, R], hotes: TOUS_HOTES, S: 'Plus › Projet', M: 'En-tête (icône)', L: 'En-tête (bouton)' },
  { id: 'btn-enreg', texte: 'Enregistrement', modes: [M], hotes: ['grist'], S: 'En-tête, picto d’état seul ; l’heure et le panneau au toucher', M: 'En-tête, picto + « Enregistré à hh:mm »', L: 'En-tête, picto + « Enregistré à hh:mm »' },
  { id: 'btn-synchro', texte: 'Synchronisation', modes: [M, R], hotes: ['navigateur', 'appli'], S: 'Plus › Projet (appli : menu principal)', M: 'En-tête (icône)', L: 'En-tête (bouton)' },
  { id: 'hote-synchro', texte: 'Synchronisation', modes: [M, R, C], hotes: ['appli'], S: 'Bouton de la carte', M: 'Bouton de la carte', L: 'Bouton de la carte',
    note: 'Application, barre retirée.' },
  { id: 'hote-menu', texte: 'Menu principal', modes: TOUS_MODES, hotes: ['appli'], S: 'En-tête, à gauche', M: 'En-tête, à gauche', L: 'En-tête, à gauche' },
  { id: 'compass', texte: 'Réorienter au Nord', modes: TOUS_MODES, hotes: TOUS_HOTES, S: 'Boussole de la carte', M: 'Boussole de la carte', L: 'Boussole de la carte' },
  { id: 'legend-head', texte: 'Légende', modes: TOUS_MODES, hotes: TOUS_HOTES, S: 'Coin de la carte (cède aux feuilles)', M: 'Coin de la carte', L: 'Coin de la carte' },
  { id: 'dock-collapse', texte: 'Replier', modes: TOUS_MODES, hotes: TOUS_HOTES, S: 'Panneau du dock', M: 'Panneau du dock', L: 'Panneau du dock' },
  { id: 'insp-close-btn', texte: 'Fermer le panneau', modes: TOUS_MODES, hotes: TOUS_HOTES, S: 'Fiche (feuille)', M: 'Fiche', L: 'Fiche' },
  { id: 'sel-prev', texte: 'Objet précédent', modes: TOUS_MODES, hotes: TOUS_HOTES, S: 'Barre de sélection', M: 'Barre de sélection', L: 'Barre de sélection' },
  { id: 'sel-next', texte: 'Objet suivant', modes: TOUS_MODES, hotes: TOUS_HOTES, S: 'Barre de sélection', M: 'Barre de sélection', L: 'Barre de sélection' },
  { id: 'sel-all', texte: '✓ Tout', modes: TOUS_MODES, hotes: TOUS_HOTES, S: 'Barre de sélection', M: 'Barre de sélection', L: 'Barre de sélection' },
  { id: 'sel-clear', texte: 'Désélectionner', modes: TOUS_MODES, hotes: TOUS_HOTES, S: 'Barre de sélection', M: 'Barre de sélection', L: 'Barre de sélection' },
  { id: 'sel-exit', texte: 'Quitter la sélection', modes: TOUS_MODES, hotes: TOUS_HOTES, S: 'Barre de sélection', M: 'Barre de sélection', L: 'Barre de sélection' },
]);

/**
 * Les pastilles du dock (`listDockPills`). Trois groupes, trois natures : « champs » (les controles publies : ils FILTRENT les
 * donnees), « environnement » (Soleil, 2D / 3D, Fonds : ils reglent l'apparence de la carte) et « actions » (Contexte, Tournee,
 * Relevé, Récit : ils lancent un parcours) ; `rond` : « Me localiser », bouton rond hors du dock. `kind` est celui du code.
 */
export const PASTILLES = Object.freeze([
  { id: 'sun', texte: 'Soleil', groupe: 'environnement', modes: TOUS_MODES, publiee: true },
  { id: 'view3d', texte: '2D / 3D', groupe: 'environnement', modes: TOUS_MODES, publiee: true },
  { id: 'basemap', texte: 'Fonds', groupe: 'environnement', modes: TOUS_MODES, publiee: true },
  { id: 'data', texte: 'Pastilles publiées', groupe: 'champs', modes: TOUS_MODES, publiee: true,
    note: 'Une pastille par contrôle que l’auteur a publié (date, plage, catégories…).' },
  { id: 'contexte', texte: 'Contexte', groupe: 'actions', modes: [R, C] },
  { id: 'tournee', texte: 'Tournée', groupe: 'actions', modes: [R, C] },
  { id: 'releve', texte: 'Relevé', groupe: 'actions', modes: [R, C] },
  { id: 'recit', texte: 'Lire le récit', court: 'Récit', groupe: 'actions', modes: TOUS_MODES },
  { id: 'reset-vue', texte: 'Réinitialiser la vue', groupe: 'rond', modes: TOUS_MODES,
    note: 'Bouton rond sous la boussole, toutes tailles, tous modes.' },
  { id: 'localiser', texte: 'Me localiser', groupe: 'rond', modes: [M, R],
    note: 'Bouton rond de la carte (contre la boussole), seulement si la localisation est utilisable.' },
]);

/** Les groupes du dock, dans l'ordre de l'ecran. */
export const GROUPES_DOCK = Object.freeze(['champs', 'environnement', 'actions']);

/**
 * Le groupe d'une pastille du code (`kind` de `listDockPills`) : un controle publie FILTRE les donnees (« champs ») ; le soleil, la
 * 2D / 3D et les fonds REGLENT la carte (« environnement ») ; tout le reste LANCE quelque chose (« actions » : recit, releve,
 * contexte, tournee).
 */
export function groupeDePastille(pastille) {
  const kind = pastille?.kind;
  if (kind === 'data') return 'champs';
  if (kind === 'sun' || kind === 'env') return 'environnement';
  return 'actions';
}

/** Les interrupteurs de rendu (`A.toggleSetting`) : module Vue & rendu, et pastille Soleil pour les ombres. */
export const INTERRUPTEURS = Object.freeze([
  { id: 'buildings3D', texte: 'Bâti du fond de carte', module: 'vues' },
  { id: 'terrain3D', texte: 'Terrain 3D', module: 'vues' },
  { id: 'labels', texte: 'Étiquettes', module: 'vues' },
  { id: 'sky', texte: 'Ciel', module: 'vues' },
  { id: 'shadows', texte: 'Ombres portées', module: 'soleil', note: 'Aussi dans le panneau de la pastille Soleil.' },
]);

/**
 * La palette de commandes (Ctrl K) : un libelle par entree FIXE de `buildCmdItems`. Les entrees calculees (objets,
 * couches, lieu, sources d'import) sont dites par `PALETTE_CALCULEE`.
 */
export const PALETTE = Object.freeze([
  { texte: 'Lieu', va: 'module lieu' },
  { texte: 'Couches', va: 'module couches' },
  { texte: 'Contrôles', va: 'module controles' },
  { texte: 'Récit', va: 'module recit' },
  { texte: 'Formulaires', va: 'module formulaires' },
  { texte: 'Catalogue 3D / Réglages', va: 'module reglages' },
  { texte: 'Soleil', va: 'module soleil' },
  { texte: 'Vue & rendu', va: 'module vues' },
  { texte: 'Importer un fichier', va: 'module couches › Fichier' },
  { texte: 'Télécharger le projet (.json)', va: 'btn-save' },
  { texte: 'Exporter… (GeoJSON, CSV, KML, GPX, image)', va: 'btn-export' },
  { texte: 'Ouvrir un projet ou un GeoJSON', va: 'btn-load' },
  { texte: 'Exporter en GeoJSON', va: 'btn-export › GeoJSON (option du menu Exporter…)' },
  { texte: 'Réinitialiser la vue', va: 'pastille reset-vue (bouton rond sous la boussole)' },
  { texte: 'Lancer le récit', va: 'pastille recit' },
]);

/** Entrees de palette produites a l'execution : le test verifie leur existence dans le code, pas leur libelle. */
export const PALETTE_CALCULEE = Object.freeze([
  { motif: 'Importer depuis', va: 'module couches › Ajouter une couche › sources d’import (OSM, IGN), sur S, M et L' },
  { motif: 'Animer le trafic', va: 'module vues › Trafic simulé' },
  { motif: 'Arrêter le trafic simulé', va: 'module vues › Trafic simulé' },
  { motif: 'Cibler', va: 'légende (lecture)' },
  { motif: 'Objets de', va: 'recherche' },
  { motif: 'Chercher le lieu', va: 'module lieu' },
]);

/**
 * Le menu principal de l'application (`ouvrirMenuPrincipal`) : identifiant du DOM, libelle d'aujourd'hui.
 * Seule l'application l'a.
 */
export const MENU_PRINCIPAL = Object.freeze([
  { id: 'm-edition', texte: 'Posture' },
  { id: 'm-synchro', texte: 'Synchronisation' },
  { id: 'm-envoyer', texte: 'Envoyer vers Grist' },
  { id: 'm-hors', texte: 'Disponible hors ligne' },
  { id: 'm-hors-liberer', texte: 'Libérer l’espace' },
  { id: 'm-nouvelle', texte: 'Nouvelle scène' },
  { id: 'm-scenes', texte: 'Changer de scène' },
  { id: 'm-connexion', texte: 'Instance et clé' },
  { id: 'm-deconnexion', texte: 'Se déconnecter' },
  { id: 'm-fermer', texte: 'Revenir à la carte' },
]);

/**
 * Le connecteur PostgreSQL : ses entrées d'interface, toutes dans des endroits qui existent déjà (aucun bouton à part sur S, M, L).
 * `source` : le texte que le code doit contenir ; `va` : où la personne le trouve.
 */
export const ENTREES_PG = Object.freeze([
  { source: 'lib/sources-import.js', texte: "id: 'pg'", va: 'module couches › Ajouter une couche › sources d’import › PostgreSQL (ouvre le panneau « Base PostgreSQL »)' },
  { source: 'app_v7.js', texte: 'Modifier, garder… (panneau PostgreSQL)', va: 'module couches › menu d’une couche PostgreSQL' },
  { source: 'app_v7.js', texte: 'Retirer de la carte', va: 'module couches › menu d’une couche PostgreSQL non enregistrée' },
]);

/** Les entrees dont la place sur la nouvelle disposition reste a decider avec Nicolas. */
export const ATRANCHER = Object.freeze([
  ...COMMANDES.filter((c) => c.aTrancher).map((c) => ({ famille: 'commande', id: c.id, texte: c.texte, note: c.note })),
  ...PALETTE.filter((p) => p.aTrancher).map((p) => ({ famille: 'palette', id: p.texte, texte: p.texte, note: p.note })),
  ...PALETTE_CALCULEE.filter((p) => p.aTrancher).map((p) => ({ famille: 'palette', id: p.motif, texte: p.motif, note: p.note })),
]);

/** Une entree est-elle visible dans un mode ? (aide a l'ecran des tailles) */
export function visibleEnMode(entree, mode) {
  return !entree.modes || entree.modes.includes(mode);
}
