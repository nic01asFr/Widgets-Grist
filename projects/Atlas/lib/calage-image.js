/**
 * Calage d'une image sur la carte — plan de bâtiment, carte ancienne, photo
 * aérienne sans géoréférencement.
 *
 * L'utilisateur désigne des points de correspondance : un point de l'image
 * (en pixels) et le lieu qu'il représente (longitude, latitude). Ce module
 * en déduit la transformation, les quatre coins à poser sur la carte, et
 * l'écart résiduel de chaque point, en mètres sur le terrain, pour que l'on
 * voie si le calage est bon avant de l'accepter.
 *
 * Deux modèles :
 * - `similitude` : échelle, rotation, position. L'image n'est ni déformée
 *   ni retournée. Convient à un plan à l'échelle ; deux points suffisent,
 *   le troisième sert à vérifier.
 * - `affine` : ajoute l'étirement et le cisaillement. Convient à un scan
 *   déformé ; trois points non alignés au minimum.
 *
 * Le calcul se fait en mètres Web Mercator (EPSG:3857), qui conserve les
 * angles : une similitude y reste une similitude. Les écarts sont ramenés
 * en mètres réels par le facteur cos(latitude).
 *
 * Rien ici ne touche la carte ni le document : tout se vérifie en test.
 */

export const VERSION = '0.1.0';

export const MODELES = Object.freeze(['similitude', 'affine']);

const R = 6378137;
const LAT_MAX = 85.0511287798;

/** Longitude, latitude (degrés) vers mètres Web Mercator. */
export function versMercator(lon, lat) {
  const phi = (Math.max(-LAT_MAX, Math.min(LAT_MAX, lat)) * Math.PI) / 180;
  return [(R * lon * Math.PI) / 180, R * Math.log(Math.tan(Math.PI / 4 + phi / 2))];
}

/** Mètres Web Mercator vers longitude, latitude (degrés). */
export function depuisMercator(x, y) {
  return [(x / R) * (180 / Math.PI), (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * (180 / Math.PI)];
}

function nombreFini(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Un point de correspondance est-il lisible ? `{ px, py, lon, lat }`. */
export function pointValide(p) {
  return !!p && nombreFini(p.px) && nombreFini(p.py)
    && nombreFini(p.lon) && p.lon >= -180 && p.lon <= 180
    && nombreFini(p.lat) && p.lat >= -LAT_MAX && p.lat <= LAT_MAX;
}

/** Nombre minimal de points selon le modèle. */
export function pointsRequis(modele) {
  return modele === 'affine' ? 3 : 2;
}

/**
 * Passe des points au repère de calcul : image à l'endroit (y vers le haut,
 * donc `-py`) et mètres Mercator pour la carte.
 */
function preparer(points) {
  return points.map((p) => {
    const [mx, my] = versMercator(p.lon, p.lat);
    // Un point peut compter moins que les autres (`poids` > 0, 1 par défaut) : un repère provisoire
    // cède devant les repères posés à la main sans les déplacer.
    const w = nombreFini(p.poids) && p.poids > 0 ? p.poids : 1;
    return { u: p.px, v: -p.py, mx, my, lat: p.lat, w };
  });
}

function moyennePonderee(liste, cle) {
  let sw = 0;
  let s = 0;
  for (const e of liste) { sw += e.w; s += e.w * e[cle]; }
  return s / sw;
}

function moyenne(liste, cle) {
  return liste.reduce((s, e) => s + e[cle], 0) / liste.length;
}

/** Plus grande distance au centre : nulle quand tous les points sont confondus. */
function etendue(pts, cleX, cleY) {
  const cx = moyenne(pts, cleX);
  const cy = moyenne(pts, cleY);
  return pts.reduce((m, p) => Math.max(m, Math.hypot(p[cleX] - cx, p[cleY] - cy)), 0);
}

/** Les points sont-ils tous (presque) alignés ? Aire des triangles par rapport à l'étendue. */
function alignes(pts, cleX, cleY) {
  const cx = moyenne(pts, cleX);
  const cy = moyenne(pts, cleY);
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of pts) {
    const dx = p[cleX] - cx;
    const dy = p[cleY] - cy;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const tr = sxx + syy;
  if (tr === 0) return true;
  const det = sxx * syy - sxy * sxy;
  // Rapport des valeurs propres : proche de 0 quand les points sont alignés.
  return det / (tr * tr) < 1e-6;
}

/**
 * Similitude directe par moindres carrés : m = a·z + b avec z = u + i·v et
 * a un complexe (échelle et rotation).
 */
function ajusterSimilitude(pts) {
  const uc = moyennePonderee(pts, 'u');
  const vc = moyennePonderee(pts, 'v');
  const xc = moyennePonderee(pts, 'mx');
  const yc = moyennePonderee(pts, 'my');
  let nr = 0;
  let ni = 0;
  let d = 0;
  for (const p of pts) {
    const zu = p.u - uc;
    const zv = p.v - vc;
    const wx = p.mx - xc;
    const wy = p.my - yc;
    nr += p.w * (zu * wx + zv * wy); // Re(conj(z)·w)
    ni += p.w * (zu * wy - zv * wx); // Im(conj(z)·w)
    d += p.w * (zu * zu + zv * zv);
  }
  if (d === 0) return null;
  const ar = nr / d;
  const ai = ni / d;
  // m = a·z + b ; b = centre_m - a·centre_z
  const tx = xc - (ar * uc - ai * vc);
  const ty = yc - (ai * uc + ar * vc);
  return { a: ar, b: -ai, c: ai, d: ar, tx, ty };
}

/** Résout un système 3x3 par élimination de Gauss avec pivot. */
function resoudre3(M, y) {
  const A = M.map((l, i) => [...l, y[i]]);
  for (let i = 0; i < 3; i++) {
    let max = i;
    for (let r = i + 1; r < 3; r++) if (Math.abs(A[r][i]) > Math.abs(A[max][i])) max = r;
    if (Math.abs(A[max][i]) < 1e-12) return null;
    [A[i], A[max]] = [A[max], A[i]];
    for (let r = i + 1; r < 3; r++) {
      const f = A[r][i] / A[i][i];
      for (let c = i; c < 4; c++) A[r][c] -= f * A[i][c];
    }
  }
  const x = [0, 0, 0];
  for (let i = 2; i >= 0; i--) {
    let s = A[i][3];
    for (let c = i + 1; c < 3; c++) s -= A[i][c] * x[c];
    x[i] = s / A[i][i];
  }
  return x;
}

/** Affine par moindres carrés : mx = a·u + b·v + tx ; my = c·u + d·v + ty. */
function ajusterAffine(pts) {
  const uc = moyennePonderee(pts, 'u');
  const vc = moyennePonderee(pts, 'v');
  // Centrage : le conditionnement reste bon avec des pixels de l'ordre de 1000.
  const N = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const bx = [0, 0, 0];
  const by = [0, 0, 0];
  for (const p of pts) {
    const r = [p.u - uc, p.v - vc, 1];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) N[i][j] += p.w * r[i] * r[j];
      bx[i] += p.w * r[i] * p.mx;
      by[i] += p.w * r[i] * p.my;
    }
  }
  const sx = resoudre3(N, bx);
  const sy = resoudre3(N, by);
  if (!sx || !sy) return null;
  return {
    a: sx[0], b: sx[1], c: sy[0], d: sy[1],
    tx: sx[2] - sx[0] * uc - sx[1] * vc,
    ty: sy[2] - sy[0] * uc - sy[1] * vc,
  };
}

function appliquer(t, u, v) {
  return [t.a * u + t.b * v + t.tx, t.c * u + t.d * v + t.ty];
}

/**
 * Calcule un calage.
 *
 * @param {Array<{px:number,py:number,lon:number,lat:number}>} points
 * @param {{largeur:number,hauteur:number,modele?:'similitude'|'affine'}} options
 *   `largeur` et `hauteur` : taille de l'image en pixels.
 * @returns {{ok:true, modele, coins:number[][], residus:Array, rmse:number,
 *   pire:number, echelle:number, rotation:number, avertissements:string[]}
 *   | {ok:false, raison:string, message:string}}
 *   `coins` : haut-gauche, haut-droit, bas-droit, bas-gauche, en [lon, lat],
 *   l'ordre attendu par une source `image` de la carte.
 */
export function caler(points, options = {}) {
  const modele = options.modele || 'similitude';
  const { largeur, hauteur } = options;
  if (!MODELES.includes(modele)) {
    return { ok: false, raison: 'modele-inconnu', message: `Modèle de calage inconnu : « ${modele} ».` };
  }
  if (!(nombreFini(largeur) && largeur > 0 && nombreFini(hauteur) && hauteur > 0)) {
    return { ok: false, raison: 'taille-image', message: "La taille de l'image est inconnue." };
  }
  if (!Array.isArray(points) || !points.every(pointValide)) {
    return { ok: false, raison: 'point-invalide', message: 'Un point de correspondance est illisible.' };
  }
  const requis = pointsRequis(modele);
  if (points.length < requis) {
    return {
      ok: false,
      raison: 'points-insuffisants',
      message: `Il faut au moins ${requis} points pour ce calage (${points.length} posé${points.length > 1 ? 's' : ''}).`,
    };
  }

  const pts = preparer(points);
  if (modele === 'affine') {
    if (alignes(pts, 'u', 'v')) {
      return { ok: false, raison: 'points-alignes', message: "Les points sont alignés sur l'image : écartez-les." };
    }
    if (alignes(pts, 'mx', 'my')) {
      return { ok: false, raison: 'points-alignes', message: 'Les points sont alignés sur la carte : écartez-les.' };
    }
  } else {
    // Une similitude se détermine avec des points alignés ; elle échoue seulement
    // quand tous les points de l'image, ou tous ceux de la carte, sont confondus.
    if (etendue(pts, 'u', 'v') < 1e-9) {
      return { ok: false, raison: 'points-superposes', message: "Les points sont superposés sur l'image : écartez-les." };
    }
    if (etendue(pts, 'mx', 'my') < 1e-6) {
      return { ok: false, raison: 'points-superposes', message: 'Les points sont superposés sur la carte : écartez-les.' };
    }
  }

  const t = modele === 'affine' ? ajusterAffine(pts) : ajusterSimilitude(pts);
  if (!t) {
    return { ok: false, raison: 'calcul-impossible', message: 'Le calage ne peut pas être calculé avec ces points.' };
  }

  const det = t.a * t.d - t.b * t.c;
  if (!(det > 0)) {
    // det < 0 : l'image serait retournée comme dans un miroir.
    return {
      ok: false,
      raison: 'image-retournee',
      message: "Ces points retourneraient l'image comme dans un miroir : vérifiez qu'ils ne sont pas intervertis.",
    };
  }

  const residus = pts.map((p, i) => {
    const [mx, my] = appliquer(t, p.u, p.v);
    const ecartMercator = Math.hypot(mx - p.mx, my - p.my);
    const metres = ecartMercator * Math.cos((p.lat * Math.PI) / 180);
    return { indice: i, metres };
  });
  const rmse = Math.sqrt(residus.reduce((s, r) => s + r.metres * r.metres, 0) / residus.length);
  const pire = residus.reduce((m, r) => Math.max(m, r.metres), 0);

  const coinsPixels = [[0, 0], [largeur, 0], [largeur, hauteur], [0, hauteur]];
  const coins = coinsPixels.map(([px, py]) => {
    const [mx, my] = appliquer(t, px, -py);
    return depuisMercator(mx, my);
  });

  // Échelle moyenne en mètres réels par pixel, et rotation de l'axe horizontal de l'image.
  const latMoy = moyenne(points, 'lat');
  const echelle = Math.sqrt(det) * Math.cos((latMoy * Math.PI) / 180);
  const rotation = (Math.atan2(t.c, t.a) * 180) / Math.PI;

  const avertissements = [];
  if (points.length === requis && modele === 'similitude') {
    avertissements.push("Avec deux points, rien ne vérifie le calage : posez un troisième point pour voir l'écart.");
  }
  if (points.length === requis && modele === 'affine') {
    avertissements.push("Avec trois points, l'écart est toujours nul : posez un quatrième point pour vérifier.");
  }

  return { ok: true, modele, coins, residus, rmse, pire, echelle, rotation, avertissements };
}

/**
 * Premier rapprochement, sans calcul : le seul indice de l'écart tolérable
 * est la taille réelle d'un pixel. Un calage est « bon » quand son pire
 * écart reste sous quelques pixels.
 */
export function ecartEnPixels(calage) {
  if (!calage || !calage.ok || !(calage.echelle > 0)) return null;
  return calage.pire / calage.echelle;
}

/** Distance, en mètres réels, entre deux positions [lon, lat]. */
export function distanceMetres(a, b) {
  const [ax, ay] = versMercator(a[0], a[1]);
  const [bx, by] = versMercator(b[0], b[1]);
  return Math.hypot(ax - bx, ay - by) * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
}

/**
 * Où le calage place le pixel (px, py) de l'image sur la carte, en [lon, lat].
 * Sert à voir où tombe un repère, et à prévoir où cliquer le suivant.
 */
export function positionSurCarte(calage, largeur, hauteur, px, py) {
  if (!calage || !calage.ok || !(largeur > 0) || !(hauteur > 0)) return null;
  const c = calage.coins.map(([lon, lat]) => versMercator(lon, lat));
  const u = px / largeur;
  const v = py / hauteur;
  // Haut-gauche, haut-droit, bas-gauche : une transformation affine suffit, quel que soit le modèle.
  const mx = c[0][0] + (c[1][0] - c[0][0]) * u + (c[3][0] - c[0][0]) * v;
  const my = c[0][1] + (c[1][1] - c[0][1]) * u + (c[3][1] - c[0][1]) * v;
  return depuisMercator(mx, my);
}
