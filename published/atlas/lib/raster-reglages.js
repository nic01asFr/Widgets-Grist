/**
 * Réglages d'affichage d'une couche raster (image calée ou tuiles) : ce que
 * le panneau de droite propose et ce que MapLibre en fait.
 *
 * Module pur. Les réglages sont des nombres simples, faciles à enregistrer ;
 * `peintureRaster` les traduit en propriétés de peinture MapLibre. Le « papier
 * transparent » (scan d'un plan sur fond crème) traite les pixels et ne dépend
 * que d'un tableau d'octets RGBA : il se vérifie en test sans navigateur.
 */

export const VERSION = '0.1.0';

export const DEFAUT = Object.freeze({
  opacite: 0.8,
  luminosite: 0,   // -1 (plus sombre) à 1 (plus clair)
  contraste: 0,    // -1 à 1
  saturation: 0,   // -1 (gris) à 1
  teinte: 0,       // degrés, 0 à 360
  pixelsNets: false,
  papier: Object.freeze({ actif: false, couleur: null, tolerance: 18 }),
});

const BORNES = {
  opacite: [0, 1], luminosite: [-1, 1], contraste: [-1, 1], saturation: [-1, 1], teinte: [0, 360],
};

function borne(v, [min, max], defaut) {
  return Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : defaut;
}

function couleurValide(c) {
  return Array.isArray(c) && c.length === 3 && c.every((x) => Number.isInteger(x) && x >= 0 && x <= 255);
}

/**
 * Normalise des réglages lus d'un projet ou d'un formulaire : valeurs hors
 * bornes ramenées, inconnues écartées. `defaut` donne l'opacité de départ
 * (0,8 pour une image posée sur un fond, 1 pour un fond de tuiles).
 */
export function normaliser(obj, defaut = DEFAUT) {
  const o = obj && typeof obj === 'object' ? obj : {};
  const papier = o.papier && typeof o.papier === 'object' ? o.papier : {};
  return {
    opacite: borne(o.opacite, BORNES.opacite, defaut.opacite),
    luminosite: borne(o.luminosite, BORNES.luminosite, 0),
    contraste: borne(o.contraste, BORNES.contraste, 0),
    saturation: borne(o.saturation, BORNES.saturation, 0),
    teinte: borne(o.teinte, BORNES.teinte, 0),
    pixelsNets: o.pixelsNets === true,
    papier: {
      actif: papier.actif === true,
      couleur: couleurValide(papier.couleur) ? [...papier.couleur] : null,
      tolerance: borne(papier.tolerance, [0, 100], DEFAUT.papier.tolerance),
    },
  };
}

/** Un réglage a-t-il quitté sa valeur de départ ? (le bouton « Réinitialiser » ne s'allume que si oui) */
export function modifie(reglages, defaut = DEFAUT) {
  const r = normaliser(reglages, defaut);
  return r.opacite !== defaut.opacite || r.luminosite !== 0 || r.contraste !== 0 || r.saturation !== 0
    || r.teinte !== 0 || r.pixelsNets || r.papier.actif;
}

/** Les propriétés de peinture MapLibre correspondantes. */
export function peintureRaster(reglages) {
  const r = normaliser(reglages);
  const l = r.luminosite;
  return {
    'raster-opacity': r.opacite,
    // Éclaircir remonte le plancher ; assombrir abaisse le plafond.
    'raster-brightness-min': l > 0 ? l : 0,
    'raster-brightness-max': l < 0 ? 1 + l : 1,
    'raster-contrast': r.contraste,
    'raster-saturation': r.saturation,
    'raster-hue-rotate': r.teinte,
    'raster-resampling': r.pixelsNets ? 'nearest' : 'linear',
  };
}

/**
 * La couleur du papier : la médiane des pixels du pourtour. Un scan a le
 * même papier jusqu'aux bords, le dessin est au centre.
 *
 * @param {Uint8ClampedArray|number[]} donnees RGBA
 * @returns {number[]|null} [r, g, b]
 */
export function couleurDuPapier(donnees, largeur, hauteur) {
  if (!donnees || !(largeur > 0 && hauteur > 0) || donnees.length < largeur * hauteur * 4) return null;
  const marge = Math.max(1, Math.round(Math.min(largeur, hauteur) * 0.02));
  const rs = []; const gs = []; const bs = [];
  const pas = Math.max(1, Math.floor(Math.max(largeur, hauteur) / 200));
  for (let y = 0; y < hauteur; y += pas) {
    for (let x = 0; x < largeur; x += pas) {
      if (x >= marge && x < largeur - marge && y >= marge && y < hauteur - marge) continue;
      const i = (y * largeur + x) * 4;
      if (donnees[i + 3] === 0) continue;
      rs.push(donnees[i]); gs.push(donnees[i + 1]); bs.push(donnees[i + 2]);
    }
  }
  if (!rs.length) return null;
  const mediane = (t) => { t.sort((a, b) => a - b); return t[t.length >> 1]; };
  return [mediane(rs), mediane(gs), mediane(bs)];
}

/**
 * Rend transparent ce qui ressemble au papier, en douceur : un pixel à la
 * couleur du papier devient transparent, un pixel nettement plus sombre
 * (le trait) reste opaque, entre les deux la transparence est progressive —
 * sans cela le dessin garde un liseré clair.
 *
 * Modifie le tableau en place et le rend.
 *
 * @param {Uint8ClampedArray|number[]} donnees RGBA
 * @param {number[]} papier [r, g, b]
 * @param {number} tolerance 0 à 100 : l'écart toléré, en pourcentage de la distance maximale
 */
export function rendrePapierTransparent(donnees, papier, tolerance = DEFAUT.papier.tolerance) {
  if (!donnees || !couleurValide(papier)) return donnees;
  const max = Math.sqrt(3 * 255 * 255);
  const seuil = (Math.max(0, Math.min(100, tolerance)) / 100) * max;
  const rampe = Math.max(seuil, 1) * 1.8; // au-delà de ce seuil, pleinement opaque
  for (let i = 0; i < donnees.length; i += 4) {
    const d = Math.hypot(donnees[i] - papier[0], donnees[i + 1] - papier[1], donnees[i + 2] - papier[2]);
    if (d <= seuil) {
      donnees[i + 3] = 0;
    } else if (d < rampe) {
      donnees[i + 3] = Math.round(donnees[i + 3] * ((d - seuil) / (rampe - seuil)));
    }
  }
  return donnees;
}
