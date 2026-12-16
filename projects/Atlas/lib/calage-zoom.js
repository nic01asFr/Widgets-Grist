/**
 * Zoom et visée sur l'image à caler : la géométrie du panneau, sans interface.
 *
 * Trois gestes en dépendent : viser un pixel précis quand l'image est agrandie,
 * zoomer autour du curseur (la molette, le pincement) en gardant le point visé
 * sous le doigt, et ajuster l'image à la zone. Les calculs sont ici pour se
 * vérifier en test : un repère mal placé de quelques pixels, après un zoom,
 * ruine le calage sans que rien ne le signale.
 */

export const VERSION = '0.1.0';

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 16;

/** Ramène un facteur de zoom dans ses bornes. */
export function limiterZoom(z) {
  if (!Number.isFinite(z)) return 1;
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
}

/**
 * L'échelle qui fait tenir toute l'image dans la zone (pixels écran par pixel
 * d'image). Jamais au-delà de 1 : agrandir une petite image au-delà de sa taille
 * donne un flou, pas de précision — le zoom est fait pour ça.
 */
export function echelleAjustee(zoneL, zoneH, largeur, hauteur) {
  if (!(zoneL > 0 && zoneH > 0 && largeur > 0 && hauteur > 0)) return 1;
  return Math.min(zoneL / largeur, zoneH / hauteur, 1);
}

/**
 * Le pixel de l'image sous un point de l'écran.
 *
 * @param {{left:number, top:number, width:number, height:number}} rect rectangle ÉCRAN de l'image affichée
 *   (`getBoundingClientRect()`), donc déjà décalé par le défilement et par le zoom
 * @returns {{px:number, py:number}|null} null si le point est hors de l'image
 */
export function pixelSousLeCurseur(rect, clientX, clientY, largeur, hauteur) {
  if (!rect || !(rect.width > 0 && rect.height > 0) || !(largeur > 0 && hauteur > 0)) return null;
  const fx = (clientX - rect.left) / rect.width;
  const fy = (clientY - rect.top) / rect.height;
  if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return null;
  return { px: fx * largeur, py: fy * hauteur };
}

/**
 * Zoome en gardant fixe le point de l'image sous le curseur.
 *
 * @param {{largeur:number, hauteur:number, defilementX:number, defilementY:number}} etat
 *   taille affichée de l'image (pixels écran) et défilement de la zone
 * @param {number} facteur multiplie la taille affichée
 * @param {{x:number, y:number}} curseur position du curseur DANS la zone (pas dans la page)
 * @param {{min:number, max:number}} bornes tailles affichées extrêmes (largeur)
 */
export function zoomerAutour(etat, facteur, curseur, bornes) {
  if (!etat || !(facteur > 0) || !curseur) return etat;
  const min = bornes && Number.isFinite(bornes.min) ? bornes.min : 0;
  const max = bornes && Number.isFinite(bornes.max) ? bornes.max : Infinity;
  const largeur = Math.max(min, Math.min(max, etat.largeur * facteur));
  const k = largeur / etat.largeur;
  // Le point de l'image sous le curseur, en fraction de l'image : il doit y rester.
  const fx = (etat.defilementX + curseur.x) / etat.largeur;
  const fy = (etat.defilementY + curseur.y) / etat.hauteur;
  const hauteur = etat.hauteur * k;
  return {
    largeur,
    hauteur,
    defilementX: Math.max(0, fx * largeur - curseur.x),
    defilementY: Math.max(0, fy * hauteur - curseur.y),
  };
}

/** Distance entre deux contacts (pincement). */
export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Le fond d'une loupe : l'image agrandie `grossissement` fois, centrée sur le
 * point visé, pour qu'un repère se place au pixel près sans zoomer la vue.
 *
 * @returns {{taille:string, position:string}} valeurs CSS `background-size` et `background-position`
 */
export function fondDeLoupe({ affichee, x, y, grossissement, rayon }) {
  const taille = `${affichee.largeur * grossissement}px ${affichee.hauteur * grossissement}px`;
  const position = `${rayon - x * grossissement}px ${rayon - y * grossissement}px`;
  return { taille, position };
}
