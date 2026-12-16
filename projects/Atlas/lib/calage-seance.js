/**
 * Séance de calage : l'état d'un calage en cours, sans interface.
 *
 * Le geste est toujours le même : un repère sur l'image, puis le même repère
 * sur la carte. Cette machine dit ce qu'on attend, garde les paires posées,
 * recalcule le calage à chaque paire et relie à chaque point son écart.
 * L'interface (lib/calage-panneau.js) ne fait que l'afficher.
 */
import { caler, pointsRequis, ecartEnPixels, positionSurCarte, distanceMetres } from './calage-image.js?v=20261216c';

export const VERSION = '0.3.0';

/**
 * Le jugement tient à la taille du terrain couvert, pas au pixel : un plan schématique à 0,2 m
 * par pixel ne se cale pas à 3 pixels près. Le pire écart est comparé à la diagonale de l'image
 * en mètres ; sous 2 pixels de l'image, le calage est bon quelle que soit l'étendue.
 */
export const SEUIL_BON_RELATIF = 0.01;
export const SEUIL_MAUVAIS_RELATIF = 0.03;
export const SEUIL_BON_PX = 2;
/** Poids d'un repère provisoire (issu d'un placement à la main) : il cède devant un repère posé. */
export const POIDS_PROVISOIRE = 0.15;
/** Un clic sur la carte plus loin que cette part de la diagonale de l'image de la position prévue est signalé. */
export const SEUIL_PREVU_RELATIF = 0.03;

/** Un repère est-il provisoire ? */
export const estProvisoire = (p) => Number.isFinite(p && p.poids) && p.poids < 1;

/** Part de la diagonale de l'image (en mètres) que représente le pire écart, ou null. */
export function ecartRelatif(calage, largeur, hauteur) {
  if (!calage || !calage.ok || !(calage.echelle > 0)) return null;
  const diagonale = Math.hypot(largeur, hauteur) * calage.echelle;
  return diagonale > 0 ? calage.pire / diagonale : null;
}

/** 'bon' | 'moyen' | 'mauvais' pour un calage, ou null s'il n'est pas jugeable. */
export function jugerCalage(calage, largeur, hauteur) {
  const rel = ecartRelatif(calage, largeur, hauteur);
  if (rel === null) return null;
  if (ecartEnPixels(calage) <= SEUIL_BON_PX || rel <= SEUIL_BON_RELATIF) return 'bon';
  return rel <= SEUIL_MAUVAIS_RELATIF ? 'moyen' : 'mauvais';
}

export class SeanceCalage {
  /**
   * @param {{largeur:number, hauteur:number, modele?:string, points?:Array}} d
   */
  constructor({ largeur, hauteur, modele = 'similitude', points = [] }) {
    this.largeur = largeur;
    this.hauteur = hauteur;
    this.modele = modele;
    this.points = points.map((p) => ({ ...p }));
    this.pixelEnAttente = null;
  }

  /** Ce qu'on attend de la personne : un repère sur l'image, ou son vis-à-vis sur la carte. */
  get attente() {
    return this.pixelEnAttente ? 'carte' : 'image';
  }

  /** Un repère est choisi sur l'image. Un second clic, sans réponse de la carte, remplace le premier. */
  poserSurImage(px, py) {
    if (!(Number.isFinite(px) && Number.isFinite(py))) return false;
    if (px < 0 || py < 0 || px > this.largeur || py > this.hauteur) return false;
    this.pixelEnAttente = { px, py };
    return true;
  }

  /** Le vis-à-vis est choisi sur la carte : la paire est posée. Sans repère d'image, ne fait rien. */
  poserSurCarte(lon, lat) {
    if (!this.pixelEnAttente) return false;
    if (!(Number.isFinite(lon) && Number.isFinite(lat))) return false;
    this.points.push({ ...this.pixelEnAttente, lon, lat });
    this.pixelEnAttente = null;
    return true;
  }

  /** Pose des repères de départ, provisoires : ils pèsent peu dans l'ajustement. */
  amorcer(points) {
    this.points = points.map((p) => ({ ...p, poids: POIDS_PROVISOIRE }));
  }

  /** Renonce au repère d'image qui attend sa réponse. */
  annulerEnAttente() {
    this.pixelEnAttente = null;
  }

  retirer(indice) {
    if (!Number.isInteger(indice) || indice < 0 || indice >= this.points.length) return false;
    this.points.splice(indice, 1);
    return true;
  }

  /** Déplace le repère d'une paire sur l'image (glisser un repère). */
  deplacerSurImage(indice, px, py) {
    if (!Number.isInteger(indice) || indice < 0 || indice >= this.points.length) return false;
    if (!(Number.isFinite(px) && Number.isFinite(py))) return false;
    delete this.points[indice].poids; // déplacé à la main : il devient un vrai repère
    this.points[indice].px = Math.max(0, Math.min(this.largeur, px));
    this.points[indice].py = Math.max(0, Math.min(this.hauteur, py));
    return true;
  }

  /** Déplace le vis-à-vis d'une paire sur la carte (glisser un marqueur). */
  deplacerSurCarte(indice, lon, lat) {
    if (!Number.isInteger(indice) || indice < 0 || indice >= this.points.length) return false;
    if (!(Number.isFinite(lon) && Number.isFinite(lat))) return false;
    delete this.points[indice].poids;
    this.points[indice].lon = lon;
    this.points[indice].lat = lat;
    return true;
  }

  changerModele(modele) {
    if (modele !== 'similitude' && modele !== 'affine') return false;
    this.modele = modele;
    return true;
  }

  /**
   * Compare un clic sur la carte à la position que le calage actuel prévoit pour le repère
   * d'image en attente. `null` si rien à comparer.
   */
  verifierSurCarte(lon, lat) {
    const v = this.vue();
    if (!v.prevision || !(Number.isFinite(lon) && Number.isFinite(lat))) return null;
    const metres = distanceMetres([lon, lat], [v.prevision.lon, v.prevision.lat]);
    const diagonale = Math.hypot(this.largeur, this.hauteur) * v.calage.echelle;
    const relatif = diagonale > 0 ? metres / diagonale : 0;
    return { metres, relatif, grave: relatif > SEUIL_PREVU_RELATIF };
  }

  /** Reprend un point à zéro : retire la paire et remet son repère d'image en attente de nouvelle position carte. */
  reprendre(indice) {
    if (!Number.isInteger(indice) || indice < 0 || indice >= this.points.length) return false;
    const { px, py } = this.points[indice];
    this.points.splice(indice, 1);
    this.pixelEnAttente = { px, py };
    return true;
  }

  /**
   * L'état à afficher.
   * `qualite` : 'bon' | 'moyen' | 'mauvais' | null (pas assez de points pour juger).
   * `peutPoser` : le calage existe et peut être gardé.
   */
  vue() {
    const requis = pointsRequis(this.modele);
    const calage = this.points.length >= requis
      ? caler(this.points, { largeur: this.largeur, hauteur: this.hauteur, modele: this.modele })
      : null;
    let qualite = null;
    let ecartPx = null;
    // Le jugement exige un point de plus que le minimum : sans lui, l'écart est nul par construction.
    if (calage && calage.ok && this.points.length > requis) {
      ecartPx = ecartEnPixels(calage);
      qualite = jugerCalage(calage, this.largeur, this.hauteur);
    }
    const points = this.points.map((p, i) => {
      const prevu = calage && calage.ok ? positionSurCarte(calage, this.largeur, this.hauteur, p.px, p.py) : null;
      return {
        ...p,
        indice: i,
        provisoire: estProvisoire(p),
        ecartMetres: calage && calage.ok ? calage.residus[i].metres : null,
        // Où l'image place ce repère, pour le comparer au clic posé sur la carte.
        prevu: prevu ? { lon: prevu[0], lat: prevu[1] } : null,
      };
    });
    const prevu = this.pixelEnAttente && calage && calage.ok
      ? positionSurCarte(calage, this.largeur, this.hauteur, this.pixelEnAttente.px, this.pixelEnAttente.py)
      : null;
    let message;
    if (this.pixelEnAttente) {
      message = "Cliquez maintenant sur la carte, au même endroit que le repère choisi sur l'image.";
    } else if (this.points.length < requis) {
      const reste = requis - this.points.length;
      message = this.points.length === 0
        ? "Cliquez sur un repère net de l'image (un angle, une porte), puis sur la carte au même endroit."
        : `Encore ${reste} repère${reste > 1 ? 's' : ''} à poser, le plus loin possible des autres.`;
    } else if (calage && !calage.ok) {
      message = calage.message;
    } else if (calage && calage.avertissements.length) {
      message = calage.avertissements[0];
    } else {
      message = 'Calage calculé. Posez d\'autres repères pour l\'affiner.';
    }
    return {
      attente: this.attente,
      pixelEnAttente: this.pixelEnAttente,
      points,
      modele: this.modele,
      requis,
      calage: calage && calage.ok ? calage : null,
      erreur: calage && !calage.ok ? calage : null,
      prevision: prevu ? { lon: prevu[0], lat: prevu[1] } : null,
      qualite,
      ecartPx,
      message,
      peutPoser: !!(calage && calage.ok),
    };
  }
}
