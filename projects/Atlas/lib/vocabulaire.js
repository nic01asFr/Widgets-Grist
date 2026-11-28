/**
 * Le vocabulaire d'Atlas : UN terme par notion, dit au vouvoiement, pour tous les textes affiches.
 *
 * Les noms internes du code (posture `preparer`, `exploiter`, `lecture`, couche, ligne) ne changent pas : seuls
 * les mots que lit la personne passent par ici, pour qu'on puisse les changer en un seul endroit.
 * Voir `docs/VOCABULAIRE.md`.
 *
 * Module PUR (constantes et une fonction de verification).
 */

export const VERSION = '1.0.0';

/** Un terme par notion. */
export const TERMES = Object.freeze({
  relever: 'Relever',          // l'action sur le terrain : poser un objet, remplir une fiche
  objet: 'Objet',              // l'element pose sur la carte
  fiche: 'Fiche',              // le formulaire d'un objet
  scene: 'Scène',              // le projet Atlas : couches, reglages, recit
  sceneNouvelle: 'Nouvelle scène',
});

/**
 * Les mots publics des trois postures : une PROPOSITION du cadrage, pas encore une decision. Les noms internes
 * restent `preparer`, `exploiter`, `lecture`.
 */
export const POSTURES_PUBLIQUES = Object.freeze({
  preparer: 'Modifier',
  exploiter: 'Relever',
  lecture: 'Consulter',
});

/** Les termes ecartes, avec ce qu'on dit a la place. Sert au test qui garde les textes affiches. */
export const TERMES_ECARTES = Object.freeze([
  { motif: /\bcliqu(?:ez|er|e)\b/i, remplace: 'Touchez (au doigt) ou Choisissez' },
  { motif: /\b(?:tu|toi|ton|ta|tes|tiens|prends|fais|clique)\b/i, remplace: 'le vouvoiement' },
  { motif: /\bformulaire de saisie\b/i, remplace: 'Fiche' },
  { motif: /\bentit[eé](?![\p{L}])/iu, remplace: 'Objet' },
]);

/** Les ecarts d'un texte affiche : liste vide quand il est conforme. */
export function ecartsDeVocabulaire(texte) {
  const t = String(texte ?? '');
  return TERMES_ECARTES.filter((e) => e.motif.test(t)).map((e) => ({ motif: String(e.motif), remplace: e.remplace }));
}
