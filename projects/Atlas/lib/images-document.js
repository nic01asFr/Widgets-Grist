/**
 * Images calées dans le document Grist : la table `Atlas_Images`.
 *
 * Une ligne par image calée. Ce qui se garde est ce qui permet de recaler plus
 * tard (les points, le modèle, les réglages), pas les coins : ils se recalculent.
 * L'image elle-même est une PIÈCE JOINTE quand c'est une donnée intégrée (un plan
 * numérisé n'a pas d'adresse) ; une adresse https stable se garde telle quelle,
 * sans rien verser.
 *
 * Ce module est pur : il ne touche ni Grist ni la carte. Il dit quelle table,
 * quelles colonnes, comment une couche devient une ligne et inversement, et
 * quelles écritures un changement demande (`planEcriture`). Le branchement est
 * dans `app_v7.js`.
 *
 * Trois règles qui protègent le document :
 *  - la table n'est créée que par une ÉCRITURE, jamais par une lecture ;
 *  - une image qui n'a pas changé n'est pas reversée (l'empreinte la reconnaît) ;
 *  - une ligne qu'on n'a pas pu relire n'est jamais retirée : on ne supprime
 *    que ce qu'Atlas a lui-même chargé ou écrit dans cette session (`connues`).
 */
import { urlImageValide } from './couche-image.js?v=20261216c';

export const VERSION = '0.1.0';

export const TABLE = 'Atlas_Images';

/** Les colonnes de la table, dans l'ordre où Grist les crée. */
export const COLONNES = [
  { id: 'Cle', type: 'Text', label: 'Clé' },
  { id: 'Nom', type: 'Text', label: 'Nom' },
  { id: 'Visible', type: 'Bool', label: 'Visible' },
  { id: 'Opacite', type: 'Numeric', label: 'Opacité' },
  { id: 'Modele', type: 'Text', label: 'Modèle' },
  { id: 'Largeur', type: 'Int', label: 'Largeur' },
  { id: 'Hauteur', type: 'Int', label: 'Hauteur' },
  { id: 'Points', type: 'Text', label: 'Points' },
  { id: 'Reglages', type: 'Text', label: 'Réglages' },
  { id: 'Adresse', type: 'Text', label: 'Adresse' },
  { id: 'Empreinte', type: 'Text', label: 'Empreinte' },
  { id: 'Image', type: 'Attachments', label: 'Image' },
];

const ID_RE = /^[A-Za-z0-9_-]+$/;
const MODELES = ['similitude', 'affine'];

/** Empreinte courte d'une donnée intégrée (FNV-1a 32 bits + longueur) : sert à reconnaître une image déjà versée. */
export function empreinteImage(url) {
  const s = String(url || '');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${h.toString(16).padStart(8, '0')}-${s.length}`;
}

/**
 * Comment cette image se garde : 'piece-jointe' (donnée intégrée), 'adresse' (https ou localhost),
 * 'aucune' (une adresse `blob:` ne survit pas à la page : on ne la garde pas).
 */
export function genreImage(url) {
  if (typeof url !== 'string' || !url) return 'aucune';
  if (/^data:image\/(png|jpeg|webp|gif);base64,/.test(url)) return 'piece-jointe';
  if (/^blob:/.test(url)) return 'aucune';
  return urlImageValide(url) ? 'adresse' : 'aucune';
}

/** Une donnée intégrée en octets et en type, pour la verser comme fichier. */
export function octetsDepuisDataUrl(url) {
  const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(url || ''));
  if (!m) return null;
  const binaire = atob(m[2]);
  const octets = new Uint8Array(binaire.length);
  for (let i = 0; i < binaire.length; i++) octets[i] = binaire.charCodeAt(i);
  return { type: m[1], octets };
}

/**
 * Le type d'une image reconnu à ses premiers octets, `null` si ce n'en est pas une.
 * Une pièce jointe relue peut arriver sans type, ou avec un type qui ne dit rien : on ne s'y fie pas.
 */
export function typeImageDepuisOctets(o) {
  if (!o || o.length < 12) return null;
  if (o[0] === 0x89 && o[1] === 0x50 && o[2] === 0x4e && o[3] === 0x47) return 'image/png';
  if (o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff) return 'image/jpeg';
  if (o[0] === 0x47 && o[1] === 0x49 && o[2] === 0x46 && o[3] === 0x38) return 'image/gif';
  if (o[0] === 0x52 && o[1] === 0x49 && o[2] === 0x46 && o[3] === 0x46 && o[8] === 0x57 && o[9] === 0x45 && o[10] === 0x42 && o[11] === 0x50) return 'image/webp';
  return null;
}

const EXTENSIONS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

/** Le nom du fichier versé : le nom de l'image, sans caractère qui gênerait un en-tête. */
export function nomFichier(nom, type) {
  const base = String(nom || 'image').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'image';
  return `${base}.${EXTENSIONS[type] || 'img'}`;
}

/** Les cellules d'une ligne pour une image sérialisée (`serialiserImage`). Sans l'image elle-même. */
export function ligneDepuisImage(img) {
  const genre = genreImage(img.url);
  return {
    Cle: String(img.id),
    Nom: String(img.nom || ''),
    Visible: img.visible !== false,
    Opacite: Number.isFinite(img.opacite) ? img.opacite : 0.8,
    Modele: MODELES.includes(img.modele) ? img.modele : 'similitude',
    Largeur: Math.round(img.largeur) || 0,
    Hauteur: Math.round(img.hauteur) || 0,
    Points: JSON.stringify(img.points || []),
    Reglages: JSON.stringify(img.reglages || {}),
    Adresse: genre === 'adresse' ? img.url : '',
    Empreinte: genre === 'piece-jointe' ? empreinteImage(img.url) : '',
  };
}

/** Table colonnaire de Grist (`fetchTable`) -> lignes `{ id, ...cellules }`. */
export function lignesDepuisTable(cols) {
  if (!cols || !Array.isArray(cols.id)) return [];
  const noms = Object.keys(cols).filter((k) => k !== 'id');
  return cols.id.map((id, i) => {
    const l = { id };
    for (const k of noms) l[k] = cols[k][i];
    return l;
  });
}

/** L'identifiant de la pièce jointe d'une cellule `Attachments` (`['L', 12]`, `[12]` ou 12), sinon `null`. */
export function idPieceJointe(cellule) {
  const brut = Array.isArray(cellule) ? cellule.filter((x) => x !== 'L') : [cellule];
  const id = brut.find((x) => Number.isInteger(x) && x > 0);
  return id ?? null;
}

const CHAMPS_COMPARES = ['Cle', 'Nom', 'Visible', 'Opacite', 'Modele', 'Largeur', 'Hauteur', 'Points', 'Reglages', 'Adresse', 'Empreinte'];

function memesCellules(ligne, champs) {
  return CHAMPS_COMPARES.every((k) => {
    const a = ligne[k];
    const b = champs[k];
    if (k === 'Opacite') return Math.abs(Number(a) - Number(b)) < 1e-9;
    if (k === 'Visible') return Boolean(a) === Boolean(b);
    if (k === 'Largeur' || k === 'Hauteur') return Number(a) === Number(b);
    return String(a ?? '') === String(b ?? '');
  });
}

/**
 * Ce qu'un changement demande d'écrire.
 *
 * @param {Array} images    images sérialisées de la session (`serialiserImage`)
 * @param {Array} lignes    lignes actuelles de `Atlas_Images` (`lignesDepuisTable`)
 * @param {Set<string>} connues  clés chargées depuis le document ou écrites dans cette session :
 *                               seules celles-là peuvent être retirées
 * @returns {{ajouts: Array, misesAJour: Array, retraits: number[], inchangees: number, ignorees: Array}}
 *   `ajouts` et `misesAJour` portent `{ img, champs, televerser }` (+ `rowId` pour une mise à jour) ;
 *   `televerser` dit qu'il faut verser l'image avant d'écrire la ligne.
 */
export function planEcriture(images, lignes, connues) {
  const parCle = new Map();
  const doublons = [];
  for (const l of lignes || []) {
    const cle = String(l.Cle ?? '');
    if (!parCle.has(cle)) parCle.set(cle, l); else doublons.push(l);
  }
  const plan = { ajouts: [], misesAJour: [], retraits: [], inchangees: 0, ignorees: [] };
  const presentes = new Set();
  for (const img of images || []) {
    const genre = genreImage(img.url);
    if (genre === 'aucune') { plan.ignorees.push({ id: img.id, raison: "L'image n'a pas d'adresse durable : elle reste dans le projet seulement." }); continue; }
    if (!ID_RE.test(String(img.id))) { plan.ignorees.push({ id: img.id, raison: 'Identifiant de couche illisible.' }); continue; }
    presentes.add(String(img.id));
    const champs = ligneDepuisImage(img);
    const existante = parCle.get(champs.Cle);
    if (!existante) { plan.ajouts.push({ img, champs, televerser: genre === 'piece-jointe' }); continue; }
    const imageManque = genre === 'piece-jointe' && (idPieceJointe(existante.Image) === null || String(existante.Empreinte ?? '') !== champs.Empreinte);
    if (!imageManque && memesCellules(existante, champs)) { plan.inchangees++; continue; }
    plan.misesAJour.push({ img, champs, rowId: existante.id, televerser: imageManque });
  }
  // On ne retire que ce qu'Atlas a vu : une ligne qu'il n'a pas pu relire reste intacte.
  for (const [cle, l] of parCle) {
    if (!presentes.has(cle) && connues && connues.has(cle)) plan.retraits.push(l.id);
  }
  for (const l of doublons) if (connues && connues.has(String(l.Cle ?? ''))) plan.retraits.push(l.id);
  return plan;
}

/**
 * Une ligne du document, lue comme une DONNÉE (elle a pu être écrite à la main) : l'image à restaurer,
 * ou la raison pour laquelle on ne la prend pas.
 *
 * @returns {{ok:true, image:object, pieceJointe:number|null}|{ok:false, cle:string, message:string}}
 */
export function imageDepuisLigne(ligne) {
  const cle = String(ligne?.Cle ?? '');
  const refus = (message) => ({ ok: false, cle, message });
  if (!ID_RE.test(cle)) return refus('Clé illisible.');
  let points;
  try { points = JSON.parse(ligne.Points); } catch (_) { return refus('Les repères ne se lisent pas.'); }
  if (!Array.isArray(points) || points.length < 2) return refus('Il faut au moins deux repères.');
  let reglages = {};
  try { const r = JSON.parse(ligne.Reglages || '{}'); if (r && typeof r === 'object' && !Array.isArray(r)) reglages = r; } catch (_) { /* réglages par défaut */ }
  const largeur = Number(ligne.Largeur);
  const hauteur = Number(ligne.Hauteur);
  if (!(largeur > 0 && hauteur > 0)) return refus("La taille de l'image manque.");
  const adresse = String(ligne.Adresse || '');
  const pieceJointe = idPieceJointe(ligne.Image);
  if (!adresse && pieceJointe === null) return refus("L'image n'est ni versée ni désignée par une adresse.");
  if (adresse && !urlImageValide(adresse)) return refus("L'adresse de l'image n'est pas acceptée (https ou localhost seulement).");
  return {
    ok: true,
    pieceJointe: adresse ? null : pieceJointe,
    image: {
      id: cle,
      nom: String(ligne.Nom || 'Image calée'),
      visible: ligne.Visible !== false,
      opacite: Number.isFinite(Number(ligne.Opacite)) ? Number(ligne.Opacite) : 0.8,
      reglages,
      url: adresse || null,
      largeur,
      hauteur,
      modele: MODELES.includes(ligne.Modele) ? ligne.Modele : 'similitude',
      points,
    },
  };
}

/** Les actions Grist d'un plan, sans les versements : `ids` donne la pièce jointe de chaque clé versée. */
export function actionsDuPlan(plan, ids = new Map()) {
  const actions = [];
  const avecImage = (champs) => {
    const id = ids.get(champs.Cle);
    return id ? { ...champs, Image: ['L', id] } : champs;
  };
  for (const a of plan.ajouts) actions.push(['AddRecord', TABLE, null, avecImage(a.champs)]);
  for (const m of plan.misesAJour) actions.push(['UpdateRecord', TABLE, m.rowId, avecImage(m.champs)]);
  for (const id of plan.retraits) actions.push(['RemoveRecord', TABLE, id]);
  return actions;
}
