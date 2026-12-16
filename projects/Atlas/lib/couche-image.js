/**
 * Couche « image calée » : une image (plan de bâtiment, carte ancienne,
 * photo) posée sur la carte par ses quatre coins.
 *
 * Ce module ne touche ni la carte ni le document. Il fabrique la couche à
 * partir de l'image et des points de correspondance (lib/calage-image.js),
 * donne à MapLibre la source qui la pose, et sérialise ce qu'il faut garder
 * pour recaler plus tard : les points, pas seulement les coins.
 *
 * La couche porte `_raster` : partout où Atlas suppose du vectoriel (entités,
 * symbologie, édition), elle est déjà écartée comme les fonds de tuiles.
 */
import { caler, MODELES } from './calage-image.js?v=20261216c';
import { normaliser, DEFAUT } from './raster-reglages.js?v=20261216c';

export const VERSION = '0.1.0';

/** Côté maximal d'une image gardée : au-delà, elle est réduite avant d'être posée. */
export const COTE_MAX = 4096;

/** Poids maximal de l'image gardée (octets de la donnée, avant encodage). */
export const POIDS_MAX = 8 * 1024 * 1024;

const ID_RE = /^[A-Za-z0-9_-]+$/;

/** L'adresse de l'image est-elle une donnée intégrée ou une adresse sûre ? */
export function urlImageValide(url) {
  if (typeof url !== 'string' || !url) return false;
  if (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(url)) return true;
  if (/^blob:/.test(url)) return true;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1'));
  } catch (_) {
    return false;
  }
}

/** Les quatre coins sont-ils lisibles : [[lon, lat] x4] ? */
export function coinsValides(coins) {
  return Array.isArray(coins) && coins.length === 4 && coins.every((c) => Array.isArray(c) && c.length === 2
    && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90);
}

/** Emprise [ouest, sud, est, nord] des quatre coins. */
export function empriseDesCoins(coins) {
  const lons = coins.map((c) => c[0]);
  const lats = coins.map((c) => c[1]);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}

function idDepuisNom(nom) {
  const base = String(nom || 'image').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  return `image-${base || 'calee'}`;
}

/**
 * Fabrique la couche.
 *
 * @param {object} d
 * @param {string} d.nom
 * @param {string} d.url        donnée intégrée (data:) ou adresse
 * @param {number} d.largeur    pixels
 * @param {number} d.hauteur    pixels
 * @param {Array}  d.points     points de correspondance { px, py, lon, lat }
 * @param {'similitude'|'affine'} [d.modele]
 * @param {number} [d.opacite]  0 à 1
 * @param {object} [d.reglages] réglages d'affichage (lib/raster-reglages.js) ; l'opacité donnée plus haut prime
 * @param {string} [d.id]
 * @returns {{ok:true, couche:object, calage:object}|{ok:false, raison:string, message:string}}
 */
export function coucheImageCalee(d) {
  if (!d || !urlImageValide(d.url)) {
    return { ok: false, raison: 'url-invalide', message: "L'adresse de l'image n'est pas acceptée." };
  }
  const calage = caler(d.points, { largeur: d.largeur, hauteur: d.hauteur, modele: d.modele });
  if (!calage.ok) return calage;
  const id = d.id && ID_RE.test(d.id) ? d.id : idDepuisNom(d.nom);
  const reglages = normaliser({ ...(d.reglages || {}), ...(Number.isFinite(d.opacite) ? { opacite: d.opacite } : {}) }, DEFAUT);
  const opacite = reglages.opacite;
  const couche = {
    id,
    name: d.nom || 'Image calée',
    geometryType: 'Raster',
    geojson: null,
    controls: [],
    visible: true,
    opacity: opacite,
    rasterReglages: reglages,
    _raster: true,
    _imageCalee: {
      url: d.url,
      largeur: d.largeur,
      hauteur: d.hauteur,
      modele: calage.modele,
      points: d.points.map((p) => ({ px: p.px, py: p.py, lon: p.lon, lat: p.lat, ...(Number.isFinite(p.poids) && p.poids > 0 && p.poids < 1 ? { poids: p.poids } : {}) })),
      coins: calage.coins,
      rmse: calage.rmse,
      pire: calage.pire,
      echelle: calage.echelle,
      rotation: calage.rotation,
      residus: calage.residus.map((r) => r.metres),
    },
    _bboxDeclaree: empriseDesCoins(calage.coins),
    _nFeaturesDeclare: null,
    _fields: [],
  };
  return { ok: true, couche, calage };
}

/** La source MapLibre qui pose l'image. */
export function sourceImage(couche) {
  const i = couche?._imageCalee;
  if (!i || !coinsValides(i.coins) || !urlImageValide(i.url)) return null;
  // `urlAffichee` : l'image retraitée (papier transparent), recalculée à l'ouverture, jamais enregistrée.
  return { type: 'image', url: i.urlAffichee || i.url, coordinates: i.coins };
}

/** Ce qu'on garde de la couche dans le projet. */
export function serialiserImage(couche) {
  const i = couche?._imageCalee;
  if (!i) return null;
  return {
    id: couche.id,
    nom: couche.name,
    visible: couche.visible !== false,
    opacite: Number.isFinite(couche.opacity) ? couche.opacity : 0.8,
    reglages: normaliser({ ...(couche.rasterReglages || {}), opacite: couche.opacity }, DEFAUT),
    url: i.url,
    largeur: i.largeur,
    hauteur: i.hauteur,
    modele: i.modele,
    points: i.points,
  };
}

/**
 * Rebâtit la couche depuis ce qui est gardé. Les coins sont recalculés depuis
 * les points : une donnée ancienne profite d'un calcul corrigé.
 */
export function restaurerImage(obj) {
  if (!obj || typeof obj !== 'object') return { ok: false, raison: 'absent', message: 'Rien à restaurer.' };
  const r = coucheImageCalee({
    id: obj.id, nom: obj.nom, url: obj.url, largeur: obj.largeur, hauteur: obj.hauteur,
    points: obj.points, modele: MODELES.includes(obj.modele) ? obj.modele : 'similitude', opacite: obj.opacite, reglages: obj.reglages,
  });
  if (r.ok && obj.visible === false) r.couche.visible = false;
  return r;
}

/**
 * Taille à donner à une image trop grande : la même proportion, côté long
 * ramené à `COTE_MAX`. `null` quand elle tient déjà.
 */
export function tailleReduite(largeur, hauteur, cote = COTE_MAX) {
  if (!(largeur > 0 && hauteur > 0)) return null;
  const plusGrand = Math.max(largeur, hauteur);
  if (plusGrand <= cote) return null;
  const k = cote / plusGrand;
  return { largeur: Math.max(1, Math.round(largeur * k)), hauteur: Math.max(1, Math.round(hauteur * k)) };
}
