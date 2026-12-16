/**
 * Placement à la main d'une image sur la carte, avant tout repère.
 *
 * Un placement est une similitude décrite par ce qu'on manipule à l'écran :
 * le centre de l'image (longitude, latitude), l'échelle (mètres réels par
 * pixel de l'image) et la rotation (degrés, sens inverse des aiguilles d'une
 * montre depuis l'est, comme `rotation` dans lib/calage-image.js). Il donne les
 * quatre coins de l'aperçu ; on peut le garder tel quel (deux repères de
 * départ) ou l'affiner avec de vrais repères. Calcul pur, sans interface.
 */
import { versMercator, depuisMercator } from './calage-image.js?v=20261216c';

export const VERSION = '0.1.0';

const RAD = Math.PI / 180;
const TUILE = 512;
const CIRCONFERENCE = 40075016.686;

/** Mètres réels par pixel d'écran, à la latitude et au zoom donnés (carte à tuiles de 512 px). */
export function metresParPixelEcran(lat, zoom) {
  return (CIRCONFERENCE * Math.cos(lat * RAD)) / (TUILE * 2 ** zoom);
}

/** Cap de la carte (degrés, 0 à 360) qui remet l'image droite à l'écran, pour une rotation de calage donnée. */
export function capPourOrienter(rotation) {
  if (!Number.isFinite(rotation)) return 0;
  return (((-rotation) % 360) + 360) % 360;
}

/** Ramène un cap dans [-180, 180], pour tourner la carte par le chemin le plus court. */
export function capLePlusCourt(cap) {
  return ((((cap + 180) % 360) + 360) % 360) - 180;
}

/**
 * Placement de départ : l'image occupe `part` de la plus petite dimension de la zone visible,
 * au centre de la vue, droite à l'écran.
 */
export function placementParDefaut({ centre, mppEcran, cap = 0, largeur, hauteur, zoneL, zoneH, part = 0.6 }) {
  const cote = Math.max(largeur, hauteur);
  const echelle = (Math.min(zoneL, zoneH) * part * mppEcran) / cote;
  return { centre: [...centre], echelle, rotation: -cap };
}

/** Transformation de pixel d'image vers [lon, lat] pour un placement. */
function versCarte(p, largeur, hauteur, px, py) {
  const [cx, cy] = versMercator(p.centre[0], p.centre[1]);
  const s = p.echelle / Math.cos(p.centre[1] * RAD);
  const t = p.rotation * RAD;
  const u = px - largeur / 2;
  const v = -(py - hauteur / 2);
  return depuisMercator(cx + s * (Math.cos(t) * u - Math.sin(t) * v), cy + s * (Math.sin(t) * u + Math.cos(t) * v));
}

/** Les quatre coins (haut-gauche, haut-droit, bas-droit, bas-gauche) en [lon, lat]. */
export function coinsDuPlacement(p, largeur, hauteur) {
  return [[0, 0], [largeur, 0], [largeur, hauteur], [0, hauteur]].map(([x, y]) => versCarte(p, largeur, hauteur, x, y));
}

/** Déplace le centre du placement. */
export function deplacerPlacement(p, lon, lat) {
  return { ...p, centre: [lon, lat] };
}

/**
 * Tirer un coin : l'image est mise à l'échelle et tournée autour de son centre, de sorte que
 * le coin suive le pointeur sans jamais retourner l'image.
 * Les positions sont en pixels d'écran ; `cap` est le cap de la carte.
 */
export function tirerCoin({ placement, indiceCoin, ecranCentre, ecranPointeur, cap = 0, mppEcran, largeur, hauteur }) {
  const coins = [[0, 0], [largeur, 0], [largeur, hauteur], [0, hauteur]];
  const c = coins[indiceCoin];
  if (!c) return placement;
  const dx = c[0] - largeur / 2;
  const dy = c[1] - hauteur / 2; // y vers le bas, comme l'écran
  const rayon = Math.hypot(dx, dy);
  const ex = ecranPointeur[0] - ecranCentre[0];
  const ey = ecranPointeur[1] - ecranCentre[1];
  const dist = Math.hypot(ex, ey);
  if (!(rayon > 0) || !(dist > 4)) return placement;
  const sEcran = dist / rayon; // pixels d'écran par pixel d'image
  const phi = Math.atan2(ey, ex) - Math.atan2(dy, dx); // sens des aiguilles d'une montre à l'écran
  const rotation = -(phi / RAD) - cap;
  const echelle = Math.min(Math.max(sEcran * mppEcran, 1e-4), 1e3);
  return { ...placement, echelle, rotation: ((((rotation + 180) % 360) + 360) % 360) - 180 };
}

/**
 * Deux repères issus du placement, écartés dans l'image : de quoi garder le placement
 * comme calage de départ, ou l'affiner par de vrais repères.
 */
export function pointsDuPlacement(p, largeur, hauteur) {
  return [[0.2, 0.2], [0.8, 0.8]].map(([fx, fy]) => {
    const px = Math.round(largeur * fx);
    const py = Math.round(hauteur * fy);
    const [lon, lat] = versCarte(p, largeur, hauteur, px, py);
    return { px, py, lon, lat };
  });
}
