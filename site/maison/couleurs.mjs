// Dérivation d'un thème complet (clair et sombre) à partir d'une couleur d'accent.
// Calculs en OKLCH ; chaque paire de lecture est mesurée en contraste WCAG 2 et ajustée jusqu'au seuil.
// Module sans dépendance : utilisé par la page et par les tests sous Node.

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function hexVersRgb(h) {
  const s = h.replace('#', '');
  const n = s.length === 3 ? s.split('').map(c => c + c).join('') : s;
  return [0, 2, 4].map(i => parseInt(n.slice(i, i + 2), 16) / 255);
}
export function rgbVersHex(rgb) {
  return '#' + rgb.map(v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}
const lin = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const delin = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function luminance(hex) {
  const [r, g, b] = hexVersRgb(hex).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contraste(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

function rgbVersOklch(rgb) {
  const [r, g, b] = rgb.map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360];
}
function oklchVersRgbBrut([L, C, H]) {
  const a = C * Math.cos((H * Math.PI) / 180), b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(delin);
}
// Ramène dans le gamut sRGB en réduisant la chroma, jamais la clarté ni la teinte.
export function oklch(L, C, H) {
  let c = C;
  for (let i = 0; i < 40; i++) {
    const rgb = oklchVersRgbBrut([L, c, H]);
    if (rgb.every(v => v >= -0.0005 && v <= 1.0005)) return rgbVersHex(rgb);
    c *= 0.92;
  }
  return rgbVersHex(oklchVersRgbBrut([L, 0, H]));
}
export const versOklch = hex => rgbVersOklch(hexVersRgb(hex));

// Déplace la clarté d'une couleur jusqu'à atteindre le contraste voulu contre un fond.
export function ajuster(hex, fond, seuil, sens) {
  let [L, C, H] = versOklch(hex);
  let c = hex;
  for (let i = 0; i < 100 && contraste(c, fond) < seuil; i++) {
    L = clamp(L + (sens === 'sombre' ? -0.01 : 0.01), 0, 1);
    c = oklch(L, C, H);
  }
  return c;
}
const meilleureEncre = (fond, claire, sombre) => (contraste(claire, fond) >= contraste(sombre, fond) ? claire : sombre);

export const TEMPERATURES = { froid: 250, neutre: null, chaud: 70 };

export function deriver({ accent, secondaire = null, temperature = 'neutre', chromaNeutres = 1, neutresDe = null }, mode) {
  const [aL, aC, aH] = versOklch(accent);
  // les gris prennent la teinte de la marque (neutresDe) quand la principale est celle d'un service
  const hN = TEMPERATURES[temperature] ?? (neutresDe ? versOklch(neutresDe)[2] : aH);
  const cN = (temperature === 'neutre' ? 0.006 : 0.014) * chromaNeutres;
  const clair = mode === 'clair';
  const t = {};
  t.fond = clair ? oklch(0.985, cN * 0.6, hN) : oklch(0.17, cN, hN);
  t.surface = clair ? '#FFFFFF' : oklch(0.215, cN, hN);
  t.douce = clair ? oklch(0.955, cN, hN) : oklch(0.255, cN, hN);
  t.ligne = clair ? oklch(0.885, cN * 1.2, hN) : oklch(0.34, cN * 1.2, hN);
  t.ligneForte = ajuster(clair ? oklch(0.62, cN, hN) : oklch(0.55, cN, hN), t.fond, 3, clair ? 'sombre' : 'clair');
  t.encre = clair ? oklch(0.2, cN * 1.5, hN) : oklch(0.95, cN, hN);
  t.second = ajuster(clair ? oklch(0.48, cN * 1.5, hN) : oklch(0.76, cN, hN), t.douce, 4.5, clair ? 'sombre' : 'clair');
  // Action : un aplat lisible. Le texte posé dessus est blanc ou presque noir, au mieux ; l'aplat bouge s'il le faut.
  let plein = clair ? accent : oklch(Math.max(aL, 0.7), aC, aH);
  const blanc = '#FFFFFF', noir = oklch(0.16, 0.01, aH);
  let surAccent = meilleureEncre(plein, blanc, noir);
  plein = ajuster(plein, surAccent, 4.5, surAccent === blanc ? 'sombre' : 'clair');
  if (contraste(plein, t.fond) < 3) {
    // l'aplat doit aussi se détacher du fond (bouton, focus) ; on garde le texte et on corrige l'aplat
    plein = ajuster(plein, t.fond, 3, clair ? 'sombre' : 'clair');
    surAccent = meilleureEncre(plein, blanc, noir);
  }
  t.accent = plein;
  t.surAccent = surAccent;
  const [pL, pC, pH] = versOklch(plein);
  // le survol s'éloigne du texte posé dessus ; si l'aplat est déjà au bout (blanc, noir), il revient vers le milieu
  const versL = surAccent === blanc ? -0.06 : 0.06;
  t.accentSurvol = oklch(clamp(pL + (pL + versL > 0.97 || pL + versL < 0.08 ? -versL : versL), 0, 1), pC, pH);
  t.accentDoux = clair ? oklch(0.95, Math.min(aC, 0.04), aH) : oklch(0.28, Math.min(aC, 0.06), aH);
  t.accentTexte = ajuster(accent, t.douce, 4.5, clair ? 'sombre' : 'clair');
  t.focus = ajuster(accent, t.fond, 3, clair ? 'sombre' : 'clair');
  // Couleur secondaire (de marque) : même traitement que l'accent, pour les aplats, le texte et les fonds doux.
  const sec = secondaire || oklch(aL, aC, (aH + 180) % 360);
  const [sL, sC, sH] = versOklch(sec);
  let sp = clair ? sec : oklch(Math.max(sL, 0.7), sC, sH);
  let surSec = meilleureEncre(sp, blanc, noir);
  sp = ajuster(sp, surSec, 4.5, surSec === blanc ? 'sombre' : 'clair');
  if (contraste(sp, t.fond) < 3) { sp = ajuster(sp, t.fond, 3, clair ? 'sombre' : 'clair'); surSec = meilleureEncre(sp, blanc, noir); }
  t.secondaire = sp;
  t.surSecondaire = surSec;
  t.secondaireDoux = clair ? oklch(0.95, Math.min(sC, 0.04), sH) : oklch(0.28, Math.min(sC, 0.06), sH);
  t.secondaireTexte = ajuster(sec, t.douce, 4.5, clair ? 'sombre' : 'clair');
  // États : teintes fixes, toujours avec icône et libellé ; texte lisible sur leur fond doux. L’information est un bleu pétrole (teinte 228) : assez loin du bleu d’action (décision du 20/12/2026).
  for (const [nom, h] of Object.entries({ succes: 150, attention: 75, erreur: 27, info: 228 })) {
    const doux = clair ? oklch(0.955, 0.035, h) : oklch(0.27, 0.05, h);
    t[nom + 'Doux'] = doux;
    t[nom] = ajuster(clair ? oklch(0.5, 0.13, h) : oklch(0.8, 0.12, h), doux, 4.5, clair ? 'sombre' : 'clair');
  }
  // Tons des messages et étiquettes : les quatre états, plus des tons d'intention et de statut.
  // Chacun a trois formes : doux (fond pâle + texte), fort (texte, icône, bord), plein (aplat + texte blanc ou noir).
  const ton = (h, C) => {
    const doux = clair ? oklch(0.955, Math.min(C, 0.04), h) : oklch(0.27, Math.min(C, 0.055), h);
    const fort = ajuster(clair ? oklch(0.5, C, h) : oklch(0.8, C * 0.9, h), doux, 4.5, clair ? 'sombre' : 'clair');
    let plein = clair ? oklch(0.5, C, h) : oklch(0.72, C, h);
    const surPlein = meilleureEncre(plein, '#FFFFFF', '#111111');
    plein = ajuster(plein, surPlein, 4.5, surPlein === '#FFFFFF' ? 'sombre' : 'clair');
    return { doux, fort, plein, surPlein };
  };
  const [, sC0, sH0] = versOklch(secondaire || oklch(aL, aC, (aH + 180) % 360));
  t.tons = {
    succes: ton(150, 0.13), attention: ton(75, 0.13), erreur: ton(27, 0.14), info: ton(228, 0.1),
    astuce: ton(190, 0.11),            // conseil, bonne pratique
    ia: ton(295, 0.13),                // proposé ou produit par un agent
    nouveau: ton(sH0, Math.max(sC0, 0.12)), // nouveauté : la secondaire de marque
    encours: ton(aH, Math.max(aC, 0.1)),    // en cours, sélectionné : l'accent
    archive: ton(hN, 0.012),           // archivé, inactif : neutre
  };
  // Données : 6 catégories autour de la teinte d'accent, même clarté, distinctes et à 3:1 du fond.
  // Données : la première catégorie prend l'accent, la deuxième la secondaire, les suivantes s'intercalent.
  const teintes = secondaire ? [aH, sH, (aH + 60) % 360, (sH + 60) % 360, (aH + 120) % 360, (aH + 200) % 360] : [0, 150, 60, 210, 100, 290].map(d => (aH + d) % 360);
  t.donnees = teintes.map(h => ajuster(oklch(clair ? 0.6 : 0.74, 0.14, h), t.surface, 3, clair ? 'sombre' : 'clair'));
  t.rampe = [0.94, 0.82, 0.7, 0.57, 0.44].map(L => oklch(clair ? L : 1.02 - L * 0.85, 0.11 * (1 - Math.abs(L - 0.6)), aH));
  t.carteFond = clair ? oklch(0.95, cN, hN) : oklch(0.22, cN, hN);
  t.carteBati = clair ? oklch(0.88, cN, hN) : oklch(0.3, cN, hN);
  t.carteEau = clair ? oklch(0.86, 0.04, 230) : oklch(0.32, 0.04, 230);
  t.carteVert = clair ? oklch(0.9, 0.04, 140) : oklch(0.28, 0.035, 140);
  return t;
}

// Les paires que l'on mesure, avec leur seuil.
export const PAIRES = [
  ['encre', 'fond', 4.5, 'Texte sur le fond'],
  ['encre', 'surface', 4.5, 'Texte sur une carte'],
  ['second', 'douce', 4.5, 'Texte secondaire'],
  ['accentTexte', 'douce', 4.5, 'Lien, accent en texte'],
  ['surAccent', 'accent', 4.5, 'Texte du bouton principal'],
  ['accent', 'fond', 3, 'Bouton sur le fond'],
  ['focus', 'fond', 3, 'Anneau de focus'],
  ['surSecondaire', 'secondaire', 4.5, 'Texte sur la secondaire'],
  ['secondaireTexte', 'douce', 4.5, 'Secondaire en texte'],
  ['ligneForte', 'fond', 3, 'Bord de champ'],
  ['succes', 'succesDoux', 4.5, 'État : succès'],
  ['attention', 'attentionDoux', 4.5, 'État : attention'],
  ['erreur', 'erreurDoux', 4.5, 'État : erreur'],
  ['info', 'infoDoux', 4.5, 'État : information'],
];
export function mesurer(t) {
  const m = PAIRES.map(([a, b, s, l]) => ({ libelle: l, valeur: contraste(t[a], t[b]), seuil: s }));
  t.donnees.forEach((c, i) => m.push({ libelle: 'Donnée ' + (i + 1) + ' sur carte', valeur: contraste(c, t.surface), seuil: 3 }));
  return m;
}

// Peau d'un hôte (n8n, Blender, Grist…) : ses propres fonds, encres et accent, relevés dans son code source.
// On part de la dérivation commune pour avoir tous les jetons, puis on remplace par les valeurs de l'hôte ;
// les textes secondaires, liens et focus sont recalés pour garder nos seuils de contraste.
export function deriverHote(h, mode) {
  const v = h[mode] || {};
  const t = deriver({ accent: v.accent || h.accent, secondaire: v.secondaire || h.secondaire || null, temperature: 'neutre' }, mode);
  const clair = mode === 'clair';
  for (const k of ['fond', 'surface', 'douce', 'ligne', 'encre']) if (v[k]) t[k] = v[k];
  if (v.accent) {
    const surA = meilleureEncre(v.accent, '#FFFFFF', '#161616');
    t.surAccent = surA;
    t.accent = ajuster(v.accent, surA, 4.5, surA === '#FFFFFF' ? 'sombre' : 'clair');
  }
  t.ligneForte = ajuster(v.ligneForte || t.ligneForte, t.fond, 3, clair ? 'sombre' : 'clair');
  t.second = ajuster(v.second || t.second, t.douce, 4.5, clair ? 'sombre' : 'clair');
  t.encre = ajuster(t.encre, t.surface, 4.5, clair ? 'sombre' : 'clair');
  t.accentTexte = ajuster(v.accentTexte || v.accent || h.accent, t.douce, 4.5, clair ? 'sombre' : 'clair');
  t.focus = ajuster(v.accent || h.accent, t.fond, 3, clair ? 'sombre' : 'clair');
  if (contraste(t.accent, t.fond) < 3) t.accent = ajuster(t.accent, t.fond, 3, clair ? 'sombre' : 'clair');
  t.surAccent = meilleureEncre(t.accent, '#FFFFFF', '#161616');
  t.accent = ajuster(t.accent, t.surAccent, 4.5, t.surAccent === '#FFFFFF' ? 'sombre' : 'clair');
  // ce qui dépend des fonds de l'hôte est recalé sur eux
  const sens = clair ? 'sombre' : 'clair';
  t.secondaireTexte = ajuster(t.secondaireTexte, t.douce, 4.5, sens);
  t.donnees = t.donnees.map(c => ajuster(c, t.surface, 3, sens));
  const [qL, qC, qH] = versOklch(t.accent), d = t.surAccent === '#FFFFFF' ? -0.06 : 0.06;
  t.accentSurvol = oklch(clamp(qL + (qL + d > 0.97 || qL + d < 0.08 ? -d : d), 0, 1), qC, qH);
  return t;
}
