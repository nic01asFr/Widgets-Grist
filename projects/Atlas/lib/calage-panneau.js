/**
 * Panneau « Caler une image » : l'image à gauche, la carte à droite.
 *
 * Le geste : cliquer un repère sur l'image, puis le même repère sur la carte.
 * Après deux repères l'image apparaît en aperçu sur la carte ; chaque repère
 * de plus affine le calage et son écart s'affiche en mètres. La logique est
 * dans lib/calage-seance.js, la géométrie du zoom dans lib/calage-zoom.js ; ce
 * module dessine et relaye les gestes.
 *
 * Avant tout repère, on peut placer l'image à la main sur la carte (glisser, tirer un coin
 * pour l'agrandir et la tourner), puis orienter la carte dans le sens de l'image.
 *
 * Sur l'image : molette ou pincement pour zoomer autour du curseur, glisser
 * pour déplacer, une loupe pour viser au pixel près, repères déplaçables.
 * Sur la carte : vue à plat (2D) verrouillée pendant le calage, réticule à la
 * place du curseur, marqueurs déplaçables.
 *
 * Il ne connaît pas le document : à la validation il rend la couche
 * (lib/couche-image.js) à celui qui l'a ouvert.
 */
import { SeanceCalage } from './calage-seance.js?v=20261216c';
import { coucheImageCalee, sourceImage } from './couche-image.js?v=20261216c';
import {
  metresParPixelEcran, capPourOrienter, capLePlusCourt, placementParDefaut, coinsDuPlacement,
  deplacerPlacement, tirerCoin, pointsDuPlacement,
} from './calage-placement.js?v=20261216c';
import { echelleAjustee, pixelSousLeCurseur, zoomerAutour, distance, fondDeLoupe } from './calage-zoom.js?v=20261216c';

export const VERSION = '0.4.0';

const ID_APERCU = 'calage-apercu';
const RAYON_LOUPE = 56;
const GROSSISSEMENT_LOUPE = 4;
/** Seuil, en pixels écran, au-delà duquel un appui qui bouge est un déplacement et non un clic. */
const SEUIL_GLISSER = 5;

const CSS = `
.cal-panneau { position: fixed; z-index: 9000; left: 12px; top: 64px; bottom: 12px; width: min(420px, calc(100vw - 24px)); box-sizing: border-box;
  display: flex; flex-direction: column; gap: 10px; padding: 14px; overflow: auto; border-radius: 14px;
  background: var(--surface, #fff); color: var(--ink, #1F1B14); box-shadow: 0 8px 30px rgba(0,0,0,.28); font-family: var(--sans, system-ui, sans-serif); font-size: .88rem; }
.cal-panneau h2 { margin: 0; font-size: 1rem; font-weight: 600; }
.cal-panneau .cal-nom { width: 100%; box-sizing: border-box; padding: 7px 9px; font: inherit; border: 1px solid var(--hairline-strong, #C9C0A8); border-radius: 8px; background: var(--surface, #fff); color: inherit; }
.cal-consigne { margin: 0; padding: 8px 10px; border-radius: 8px; background: var(--surface-2, #F2EEE3); line-height: 1.4; }
.cal-consigne[data-attente="carte"] { background: var(--accent, #C44536); color: #fff; }
.cal-barre { display: flex; gap: 6px; align-items: center; }
.cal-barre .cal-niveau { min-width: 3.2em; text-align: center; font-variant-numeric: tabular-nums; color: var(--muted, #5A5F70); }
.cal-barre .cal-aide { flex: 1; text-align: right; font-size: .76rem; color: var(--muted, #5A5F70); line-height: 1.25; }
.cal-barre button, .cal-pied button, .cal-pt button { font: inherit; cursor: pointer; border-radius: 8px; border: 1px solid var(--hairline-strong, #C9C0A8); background: var(--surface, #fff); color: inherit; padding: 5px 10px; min-height: 32px; }
.cal-image { position: relative; flex: 1 1 220px; min-height: 180px; overflow: auto; border: 1px solid var(--hairline-strong, #C9C0A8); border-radius: 8px; background: #8883;
  touch-action: none; cursor: crosshair; outline: none; overscroll-behavior: contain; }
.cal-image:focus-visible { outline: 2px solid var(--accent, #C44536); outline-offset: 1px; }
.cal-image.glisse { cursor: grabbing; }
.cal-image.carte { cursor: not-allowed; }
.cal-image-interne { position: relative; display: inline-block; line-height: 0; vertical-align: top; }
.cal-image img { display: block; max-width: none; user-select: none; -webkit-user-drag: none; pointer-events: none; }
.cal-rep { position: absolute; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 50%; border: 2px solid #fff; background: var(--accent, #C44536); color: #fff;
  font: 600 11px/18px var(--sans, system-ui, sans-serif); text-align: center; box-shadow: 0 0 0 1px rgba(0,0,0,.5); cursor: move; touch-action: none; }
.cal-rep.attente { background: #fff; color: var(--accent, #C44536); border-color: var(--accent, #C44536); cursor: crosshair; pointer-events: none; }
.cal-loupe { position: fixed; z-index: 9100; width: ${RAYON_LOUPE * 2}px; height: ${RAYON_LOUPE * 2}px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 0 1px rgba(0,0,0,.6), 0 6px 18px rgba(0,0,0,.35);
  background-color: #fff; background-repeat: no-repeat; pointer-events: none; display: none; }
.cal-loupe::before, .cal-loupe::after { content: ''; position: absolute; background: var(--accent, #C44536); }
.cal-loupe::before { left: 50%; top: 8px; bottom: 8px; width: 1px; margin-left: -.5px; }
.cal-loupe::after { top: 50%; left: 8px; right: 8px; height: 1px; margin-top: -.5px; }
.cal-points { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; }
.cal-pt { display: flex; align-items: center; gap: 8px; }
.cal-pt .cal-pt-n { flex: none; width: 20px; height: 20px; border-radius: 50%; background: var(--accent, #C44536); color: #fff; font-size: 11px; line-height: 20px; text-align: center; }
.cal-pt .cal-pt-e { flex: 1; font-variant-numeric: tabular-nums; }
.cal-pt .cal-pt-e.fort { color: var(--danger, #B3261E); font-weight: 600; }
.cal-reglages { display: grid; grid-template-columns: auto 1fr; gap: 6px 10px; align-items: center; }
.cal-reglages select { width: 100%; font: inherit; }
.cal-reglages input[type=range].rng { width: 100%; margin: 0; }
.cal-bilan { margin: 0; padding: 6px 10px; border-radius: 8px; font-variant-numeric: tabular-nums; }
.cal-bilan[data-qualite="bon"] { background: #2e7d3220; }
.cal-bilan[data-qualite="moyen"] { background: #ed910020; }
.cal-bilan[data-qualite="mauvais"] { background: #b3261e22; }
.cal-pied { display: flex; gap: 8px; justify-content: flex-end; }
.cal-pied .cal-ok { background: var(--ink, #1F1B14); border-color: var(--ink, #1F1B14); color: var(--surface, #fff); font-weight: 600; }
.cal-pied button:disabled { opacity: .4; cursor: not-allowed; }
.cal-panneau button:focus-visible { outline: 2px solid var(--accent, #C44536); outline-offset: 2px; }
.cal-marqueur { width: 22px; height: 22px; border-radius: 50%; border: 2px solid #fff; background: var(--accent, #C44536); color: #fff;
  font: 600 11px/18px system-ui, sans-serif; text-align: center; box-shadow: 0 0 0 1px rgba(0,0,0,.5); cursor: move; }
.cal-reticule { position: absolute; z-index: 5; left: 0; top: 0; width: 0; height: 0; pointer-events: none; display: none; }
.cal-reticule i { position: absolute; background: var(--accent, #C44536); box-shadow: 0 0 0 1px #fff; }
.cal-reticule i:nth-child(1) { left: -22px; top: 0; width: 14px; height: 1px; }
.cal-reticule i:nth-child(2) { left: 8px; top: 0; width: 14px; height: 1px; }
.cal-reticule i:nth-child(3) { left: 0; top: -22px; width: 1px; height: 14px; }
.cal-reticule i:nth-child(4) { left: 0; top: 8px; width: 1px; height: 14px; }
.cal-confirm { margin: 0; padding: 8px 10px; border-radius: 8px; background: #b3261e18; border: 1px solid #b3261e55; line-height: 1.4; display: none; }
.cal-confirm .cal-confirm-boutons { display: flex; gap: 8px; margin-top: 6px; }
.cal-confirm button { font: inherit; cursor: pointer; border-radius: 8px; border: 1px solid var(--hairline-strong, #C9C0A8); background: var(--surface, #fff); color: inherit; padding: 5px 10px; min-height: 32px; }
.cal-ecarts { position: absolute; z-index: 4; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
.cal-ecarts line { stroke: var(--accent, #C44536); stroke-width: 2; }
.cal-ecarts .cal-pointe { fill: var(--accent, #C44536); }
.cal-ecarts text { font: 600 11px system-ui, sans-serif; fill: var(--accent, #C44536); paint-order: stroke; stroke: #fff; stroke-width: 3px; stroke-linejoin: round; }
.cal-ecarts .cal-fantome { fill: rgba(255,255,255,.35); stroke: var(--accent, #C44536); stroke-width: 2; stroke-dasharray: 4 3; }
.cal-marqueur.provisoire, .cal-rep.provisoire { opacity: .55; border-style: dashed; }
.cal-outils { display: flex; gap: 8px; flex-wrap: wrap; }
.cal-outils button { font: inherit; cursor: pointer; border-radius: 8px; border: 1px solid var(--hairline-strong, #C9C0A8); background: var(--surface, #fff); color: inherit; padding: 5px 10px; min-height: 32px; }
.cal-image.placement { cursor: default; opacity: .9; }
.cal-poignees { position: absolute; z-index: 4; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; display: none; }
.cal-poignees polygon { fill: rgba(196,69,54,.06); stroke: var(--accent, #C44536); stroke-width: 2; stroke-dasharray: 6 4; }
.cal-poignees circle { fill: #fff; stroke: var(--accent, #C44536); stroke-width: 2.5; }
@media (max-width: 600px) { .cal-panneau { top: auto; left: 0; right: 0; bottom: 0; width: 100%; max-height: 66vh; border-radius: 14px 14px 0 0; } }
`;

function el(doc, tag, attrs = {}, enfants = []) {
  const e = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'texte') e.textContent = v;
    else if (k === 'class') e.className = v;
    else e.setAttribute(k, v);
  }
  for (const c of [].concat(enfants)) e.append(c);
  return e;
}

function formatMetres(m) {
  if (m == null) return '—';
  return m < 10 ? `${m.toFixed(2).replace('.', ',')} m` : `${Math.round(m)} m`;
}

/**
 * Ouvre le panneau.
 *
 * @param {object} o
 * @param {object} o.map            carte MapLibre
 * @param {object} o.maplibregl     bibliothèque (pour les marqueurs)
 * @param {{url:string, largeur:number, hauteur:number, nom:string}} o.image
 * @param {Array}  [o.points]       points déjà posés (recalage)
 * @param {string} [o.modele]
 * @param {number} [o.opacite]
 * @param {(couche:object)=>void} o.surPoser     appelé avec la couche à ajouter
 * @param {()=>void} [o.surAnnuler]
 * @param {Document} [o.document]
 * @returns {{fermer:()=>void, seance:SeanceCalage}}
 */
export function ouvrirCalage(o) {
  const doc = o.document || document;
  const { map, maplibregl, image } = o;
  const seance = new SeanceCalage({ largeur: image.largeur, hauteur: image.hauteur, modele: o.modele || 'similitude', points: o.points || [] });
  let opacite = Number.isFinite(o.opacite) ? o.opacite : 0.8;
  let nom = image.nom || 'Image calée';
  let marqueurs = [];
  let ecouteCarte = null;
  let ferme = false;
  // Placement à la main (avant tout repère) : null une fois validé ou écarté.
  let placement = null;
  // Clic sur la carte plus loin que prévu : il attend un mot de la personne avant de devenir un repère.
  let aConfirmer = null;
  let dernierRecentrage = null;
  // Taille affichée de l'image (pixels écran) : le zoom est un facteur de l'ajustement à la zone.
  let affichee = { largeur: image.largeur, hauteur: image.hauteur };

  const style = el(doc, 'style', { texte: CSS });
  const racine = el(doc, 'div', { class: 'cal-panneau', role: 'dialog', 'aria-label': 'Caler une image' });
  doc.head.append(style);
  doc.body.append(racine);

  const titre = el(doc, 'h2', { texte: 'Caler une image sur la carte' });
  const champNom = el(doc, 'input', { class: 'cal-nom', type: 'text', value: nom, 'aria-label': 'Nom de la couche' });
  const consigne = el(doc, 'p', { class: 'cal-consigne' });
  const zoomMoins = el(doc, 'button', { type: 'button', texte: '−', title: 'Éloigner (ou molette)', 'aria-label': "Éloigner l'image" });
  const zoomPlus = el(doc, 'button', { type: 'button', texte: '+', title: 'Agrandir (ou molette)', 'aria-label': "Agrandir l'image" });
  const ajuster = el(doc, 'button', { type: 'button', texte: 'Ajuster', title: "Voir toute l'image" });
  const niveau = el(doc, 'span', { class: 'cal-niveau', 'aria-live': 'polite' });
  const aide = el(doc, 'span', { class: 'cal-aide', texte: 'Molette : zoom · Glisser : déplacer' });
  const barre = el(doc, 'div', { class: 'cal-barre' }, [zoomMoins, niveau, zoomPlus, ajuster, aide]);
  const img = el(doc, 'img', { alt: "Image à caler", draggable: 'false' });
  img.src = image.url;
  const couche = el(doc, 'div', { class: 'cal-image-interne' }, [img]);
  const zoneImage = el(doc, 'div', { class: 'cal-image', tabindex: '0', role: 'group', 'aria-label': "Image à caler : cliquez un repère, molette pour zoomer, glisser pour déplacer" }, [couche]);
  const loupe = el(doc, 'div', { class: 'cal-loupe', 'aria-hidden': 'true' });
  loupe.style.backgroundImage = `url("${image.url}")`;
  doc.body.append(loupe);
  const orienter = el(doc, 'button', { type: 'button', texte: "Orienter la carte comme l'image", title: "Tourne la carte pour que l'image soit droite à l'écran" });
  const outils = el(doc, 'div', { class: 'cal-outils' }, [orienter]);
  const confirmTexte = el(doc, 'span');
  const confirmGarder = el(doc, 'button', { type: 'button', texte: 'Garder quand même' });
  const confirmCorriger = el(doc, 'button', { type: 'button', texte: 'Corriger' });
  const confirm = el(doc, 'p', { class: 'cal-confirm', role: 'alert' }, [confirmTexte, el(doc, 'span', { class: 'cal-confirm-boutons' }, [confirmGarder, confirmCorriger])]);
  const liste = el(doc, 'ul', { class: 'cal-points' });
  const choixModele = el(doc, 'select', { 'aria-label': 'Type de calage' }, [
    el(doc, 'option', { value: 'similitude', texte: 'Plan à l’échelle (sans déformation)' }),
    el(doc, 'option', { value: 'affine', texte: 'Scan déformé (étirement permis)' }),
  ]);
  choixModele.value = seance.modele;
  const curseur = el(doc, 'input', { type: 'range', class: 'rng acc', min: '0', max: '100', step: '1', value: String(Math.round(opacite * 100)), 'aria-label': 'Opacité de l’aperçu', title: 'Double-clic : 80 %' });
  const reglages = el(doc, 'div', { class: 'cal-reglages' }, [
    el(doc, 'span', { texte: 'Calage' }), choixModele,
    el(doc, 'span', { texte: 'Opacité' }), curseur,
  ]);
  const bilan = el(doc, 'p', { class: 'cal-bilan' });
  const annuler = el(doc, 'button', { type: 'button', texte: 'Annuler' });
  const sansPlacement = el(doc, 'button', { type: 'button', texte: 'Sans placement', title: 'Passer directement aux repères' });
  const poser = el(doc, 'button', { type: 'button', class: 'cal-ok', texte: "Poser l'image" });
  const pied = el(doc, 'div', { class: 'cal-pied' }, [annuler, sansPlacement, poser]);
  racine.append(titre, champNom, consigne, confirm, outils, barre, zoneImage, liste, reglages, bilan, pied);

  // ---------------------------------------------------------------- zoom de l'image

  const echelleDeBase = () => echelleAjustee(Math.max(1, zoneImage.clientWidth - 4), Math.max(1, zoneImage.clientHeight - 4), image.largeur, image.hauteur);
  const bornesAffichage = () => {
    const e = echelleDeBase();
    return { min: image.largeur * e * 0.5, max: image.largeur * e * 16 };
  };
  function appliquerTaille() {
    img.style.width = `${Math.round(affichee.largeur)}px`;
    img.style.height = `${Math.round(affichee.hauteur)}px`;
    const rel = affichee.largeur / (image.largeur * echelleDeBase());
    niveau.textContent = `×${(Math.round(rel * 10) / 10).toString().replace('.', ',')}`;
  }
  function etatZoom() {
    return { largeur: affichee.largeur, hauteur: affichee.hauteur, defilementX: zoneImage.scrollLeft, defilementY: zoneImage.scrollTop };
  }
  /** Zoome autour d'un point de la zone (coordonnées dans la zone). */
  function zoomer(facteur, centre) {
    const zr = zoneImage.getBoundingClientRect();
    const c = centre || { x: zr.width / 2, y: zr.height / 2 };
    const r = zoomerAutour(etatZoom(), facteur, c, bornesAffichage());
    affichee = { largeur: r.largeur, hauteur: r.hauteur };
    appliquerTaille();
    zoneImage.scrollLeft = r.defilementX;
    zoneImage.scrollTop = r.defilementY;
  }
  function ajusterVue() {
    const e = echelleDeBase();
    affichee = { largeur: image.largeur * e, hauteur: image.hauteur * e };
    appliquerTaille();
    zoneImage.scrollLeft = 0;
    zoneImage.scrollTop = 0;
  }

  // ---------------------------------------------------------------- repères sur l'image

  /** Les repères sont dans le conteneur au plus près de l'image (`inline-block`) : leur pourcentage suit le zoom. */
  function dessinerReperes() {
    couche.querySelectorAll('.cal-rep').forEach((n) => n.remove());
    const v = seance.vue();
    v.points.forEach((p, i) => {
      const r = el(doc, 'span', { class: `cal-rep${p.provisoire ? ' provisoire' : ''}`, texte: String(i + 1), title: p.provisoire ? 'Repère provisoire : glisser pour le déplacer' : 'Glisser pour déplacer ce repère', 'data-indice': String(i) });
      r.style.left = `${(p.px / image.largeur) * 100}%`;
      r.style.top = `${(p.py / image.hauteur) * 100}%`;
      couche.append(r);
    });
    if (v.pixelEnAttente) {
      const r = el(doc, 'span', { class: 'cal-rep attente', texte: '?' });
      r.style.left = `${(v.pixelEnAttente.px / image.largeur) * 100}%`;
      r.style.top = `${(v.pixelEnAttente.py / image.hauteur) * 100}%`;
      couche.append(r);
    }
  }

  function pixelDe(e) {
    return pixelSousLeCurseur(img.getBoundingClientRect(), e.clientX, e.clientY, image.largeur, image.hauteur);
  }

  // Gestes sur l'image : un appui qui ne bouge pas pose un repère, un appui qui glisse déplace la vue,
  // un appui sur un repère le déplace, deux doigts zooment.
  const contacts = new Map();
  let geste = null; // { type: 'attente' | 'repere' | 'pincement', ... }
  let pincement = null;

  function centreDansZone(cx, cy) {
    const zr = zoneImage.getBoundingClientRect();
    return { x: cx - zr.left, y: cy - zr.top };
  }

  zoneImage.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (zoneImage.setPointerCapture) { try { zoneImage.setPointerCapture(e.pointerId); } catch (_) { /* contact déjà relâché */ } }
    contacts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (contacts.size === 2) {
      const [a, b] = [...contacts.values()];
      pincement = { d: distance(a, b) };
      geste = { type: 'pincement' };
      return;
    }
    const cible = e.target.closest && e.target.closest('.cal-rep[data-indice]');
    if (cible) {
      geste = { type: 'repere', indice: Number(cible.dataset.indice), depart: { x: e.clientX, y: e.clientY }, bouge: false };
      e.preventDefault();
      return;
    }
    geste = { type: 'attente', depart: { x: e.clientX, y: e.clientY }, defilement: { x: zoneImage.scrollLeft, y: zoneImage.scrollTop }, glisse: false };
  });

  zoneImage.addEventListener('pointermove', (e) => {
    if (contacts.has(e.pointerId)) contacts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (geste && geste.type === 'pincement' && contacts.size >= 2) {
      const [a, b] = [...contacts.values()];
      const d = distance(a, b);
      if (pincement.d > 0 && d > 0) {
        zoomer(d / pincement.d, centreDansZone((a.x + b.x) / 2, (a.y + b.y) / 2));
        pincement.d = d;
      }
      return;
    }
    if (geste && geste.type === 'repere') {
      const p = pixelDe(e);
      if (p && (geste.bouge || Math.hypot(e.clientX - geste.depart.x, e.clientY - geste.depart.y) > 2)) {
        geste.bouge = true;
        seance.deplacerSurImage(geste.indice, p.px, p.py);
        rendre({ garderEcoute: true, garderReperes: true });
        const repere = couche.querySelector(`.cal-rep[data-indice="${geste.indice}"]`);
        if (repere) { repere.style.left = `${(p.px / image.largeur) * 100}%`; repere.style.top = `${(p.py / image.hauteur) * 100}%`; }
        montrerLoupe(e);
      }
      return;
    }
    if (geste && geste.type === 'attente') {
      const dx = e.clientX - geste.depart.x;
      const dy = e.clientY - geste.depart.y;
      if (!geste.glisse && Math.hypot(dx, dy) > SEUIL_GLISSER) { geste.glisse = true; zoneImage.classList.add('glisse'); cacherLoupe(); }
      if (geste.glisse) {
        zoneImage.scrollLeft = geste.defilement.x - dx;
        zoneImage.scrollTop = geste.defilement.y - dy;
        return;
      }
    }
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') montrerLoupe(e);
  });

  function finGeste(e) {
    contacts.delete(e.pointerId);
    const g = geste;
    if (contacts.size < 2) pincement = null;
    if (!g) return;
    if (g.type === 'pincement') { if (contacts.size === 0) geste = null; return; }
    geste = null;
    zoneImage.classList.remove('glisse');
    if (e.type === 'pointercancel') return;
    if (g.type === 'repere') { rendre(); return; }
    if (g.type === 'attente' && !g.glisse && !placement) {
      const p = pixelDe(e);
      if (p && seance.poserSurImage(p.px, p.py)) { cacherLoupe(); rendre(); }
    }
  }
  zoneImage.addEventListener('pointerup', finGeste);
  zoneImage.addEventListener('pointercancel', finGeste);
  zoneImage.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') cacherLoupe(); });

  zoneImage.addEventListener('wheel', (e) => {
    e.preventDefault();
    // Molette (lignes ou pixels) et pincement du pavé tactile (ctrl + petits deltas) : même formule douce.
    const k = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : (e.ctrlKey ? 0.01 : 0.0016)));
    zoomer(k, centreDansZone(e.clientX, e.clientY));
    montrerLoupe(e);
  }, { passive: false });

  zoneImage.addEventListener('keydown', (e) => {
    const pas = 40;
    if (e.key === '+' || e.key === '=') { zoomer(1.25); e.preventDefault(); }
    else if (e.key === '-' || e.key === '_') { zoomer(1 / 1.25); e.preventDefault(); }
    else if (e.key === '0') { ajusterVue(); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { zoneImage.scrollLeft -= pas; e.preventDefault(); }
    else if (e.key === 'ArrowRight') { zoneImage.scrollLeft += pas; e.preventDefault(); }
    else if (e.key === 'ArrowUp') { zoneImage.scrollTop -= pas; e.preventDefault(); }
    else if (e.key === 'ArrowDown') { zoneImage.scrollTop += pas; e.preventDefault(); }
  });

  // ---------------------------------------------------------------- loupe de visée

  function montrerLoupe(e) {
    if (seance.attente !== 'image' && !(geste && geste.type === 'repere')) { cacherLoupe(); return; }
    const r = img.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (x < 0 || y < 0 || x > r.width || y > r.height) { cacherLoupe(); return; }
    const f = fondDeLoupe({ affichee: { largeur: r.width, hauteur: r.height }, x, y, grossissement: GROSSISSEMENT_LOUPE, rayon: RAYON_LOUPE });
    loupe.style.backgroundSize = f.taille;
    loupe.style.backgroundPosition = f.position;
    // Posée au-dessus-droite du curseur pour ne pas le masquer ; rabattue si elle sortirait de la fenêtre.
    const vue = doc.defaultView || window;
    let gauche = e.clientX + 24;
    let haut = e.clientY - RAYON_LOUPE * 2 - 18;
    if (gauche + RAYON_LOUPE * 2 > vue.innerWidth) gauche = e.clientX - RAYON_LOUPE * 2 - 24;
    if (haut < 4) haut = e.clientY + 24;
    loupe.style.left = `${gauche}px`;
    loupe.style.top = `${haut}px`;
    loupe.style.display = 'block';
  }
  function cacherLoupe() { loupe.style.display = 'none'; }

  // ---------------------------------------------------------------- carte : 2D, réticule, marqueurs

  const reticule = el(doc, 'div', { class: 'cal-reticule', 'aria-hidden': 'true' }, [el(doc, 'i'), el(doc, 'i'), el(doc, 'i'), el(doc, 'i')]);
  const conteneurCarte = typeof map.getContainer === 'function' ? map.getContainer() : null;
  if (conteneurCarte) conteneurCarte.append(reticule);
  const surSouris = (e) => {
    const r = conteneurCarte.getBoundingClientRect();
    reticule.style.left = `${e.clientX - r.left}px`;
    reticule.style.top = `${e.clientY - r.top}px`;
    reticule.style.display = 'block';
  };
  const surSortie = () => { reticule.style.display = 'none'; };

  // La vue est à plat tant que dure le calage : sous inclinaison ou rotation, un repère visé n'est plus juste.
  const avant2D = {
    padding: typeof map.getPadding === 'function' ? map.getPadding() : null,
    rotation: !!(map.dragRotate && map.dragRotate.isEnabled && map.dragRotate.isEnabled()),
    touch: !!(map.touchZoomRotate && map.touchZoomRotate.isEnabled && map.touchZoomRotate.isEnabled()),
  };
  if (typeof map.getPitch === 'function' && map.getPitch() > 0) map.easeTo({ pitch: 0, duration: 300 });
  if (avant2D.rotation) map.dragRotate.disable();
  if (map.touchZoomRotate && map.touchZoomRotate.disableRotation) map.touchZoomRotate.disableRotation();
  const remettreAPlat = () => { if (!ferme && typeof map.getPitch === 'function' && map.getPitch() > 0.5) map.easeTo({ pitch: 0, duration: 150 }); };
  map.on('pitchend', remettreAPlat);
  // Le panneau recouvre la gauche de la carte : on décale la zone utile pour que ce qu'on vise reste visible.
  const largeFenetre = (doc.defaultView && doc.defaultView.innerWidth) || 1024;
  if (avant2D.padding && largeFenetre > 600) map.easeTo({ padding: { ...avant2D.padding, left: Math.min(racine.offsetWidth + 24, largeFenetre * 0.6) }, duration: 300 });

  function dessinerMarqueursCarte() {
    marqueurs.forEach((m) => m.remove());
    marqueurs = [];
    if (!maplibregl || !maplibregl.Marker) return;
    seance.vue().points.forEach((p, i) => {
      const n = el(doc, 'div', { class: `cal-marqueur${p.provisoire ? ' provisoire' : ''}`, texte: String(i + 1), title: p.provisoire ? 'Repère provisoire : glisser pour le déplacer' : 'Glisser pour déplacer ce repère' });
      const m = new maplibregl.Marker({ element: n, draggable: true }).setLngLat([p.lon, p.lat]).addTo(map);
      m.on('dragend', () => { const ll = m.getLngLat(); seance.deplacerSurCarte(i, ll.lng, ll.lat); rendre(); });
      marqueurs.push(m);
    });
  }

  function apercu(v) {
    const retirer = () => {
      if (map.getLayer(ID_APERCU)) map.removeLayer(ID_APERCU);
      if (map.getSource(ID_APERCU)) map.removeSource(ID_APERCU);
    };
    const coins = placement ? coinsDuPlacement(placement, image.largeur, image.hauteur) : (v.calage ? v.calage.coins : null);
    if (!coins) { retirer(); return; }
    const src = sourceImage({ _imageCalee: { url: image.url, coins } });
    if (!src) { retirer(); return; }
    const existante = map.getSource(ID_APERCU);
    if (existante && typeof existante.setCoordinates === 'function') {
      // Seuls les coins changent : on ne recharge pas l'image à chaque déplacement.
      existante.setCoordinates(src.coordinates);
    } else {
      map.addSource(ID_APERCU, src);
      map.addLayer({ id: ID_APERCU, type: 'raster', source: ID_APERCU, paint: { 'raster-opacity': opacite, 'raster-fade-duration': 0 } });
    }
    if (map.getLayer(ID_APERCU)) map.setPaintProperty(ID_APERCU, 'raster-opacity', opacite);
  }

  // ---------------------------------------------------------------- placement à la main

  const SVG = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'cal-poignees');
  svg.setAttribute('aria-hidden', 'true');
  const cadre = doc.createElementNS(SVG, 'polygon');
  svg.append(cadre);
  const poignees = [0, 1, 2, 3].map(() => { const c = doc.createElementNS(SVG, 'circle'); c.setAttribute('r', '9'); svg.append(c); return c; });
  if (conteneurCarte) conteneurCarte.append(svg);
  // Flèches d'écart : de chaque repère posé vers l'endroit où l'image le place, et fantôme de la position prévue.
  const svgEcarts = doc.createElementNS(SVG, 'svg');
  svgEcarts.setAttribute('class', 'cal-ecarts');
  svgEcarts.setAttribute('aria-hidden', 'true');
  if (conteneurCarte) conteneurCarte.append(svgEcarts);
  let ecranCoins = [[0, 0], [0, 0], [0, 0], [0, 0]];
  let tirage = null;

  if (!(o.points && o.points.length) && conteneurCarte) {
    const c = map.getCenter();
    const vueL = conteneurCarte.clientWidth - (largeFenetre > 600 ? Math.min(racine.offsetWidth + 24, largeFenetre * 0.6) : 0);
    placement = placementParDefaut({
      centre: [c.lng, c.lat], mppEcran: metresParPixelEcran(c.lat, map.getZoom()), cap: map.getBearing(),
      largeur: image.largeur, hauteur: image.hauteur, zoneL: Math.max(200, vueL), zoneH: Math.max(200, conteneurCarte.clientHeight),
    });
  }

  const ligne = (x1, y1, x2, y2) => { const l = doc.createElementNS(SVG, 'line'); l.setAttribute('x1', x1); l.setAttribute('y1', y1); l.setAttribute('x2', x2); l.setAttribute('y2', y2); return l; };
  function dessinerEcarts() {
    svgEcarts.replaceChildren();
    const v = seance.vue();
    if (placement || !v.calage) return;
    // Écarts des repères posés : où l'image les place, par rapport à où on les a cliqués.
    v.points.forEach((p) => {
      if (!p.prevu || !(p.ecartMetres >= 0.5)) return;
      const a = map.project([p.lon, p.lat]);
      const b = map.project([p.prevu.lon, p.prevu.lat]);
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d < 4) return;
      svgEcarts.append(ligne(a.x, a.y, b.x, b.y));
      const pointe = doc.createElementNS(SVG, 'circle');
      pointe.setAttribute('class', 'cal-pointe'); pointe.setAttribute('cx', b.x); pointe.setAttribute('cy', b.y); pointe.setAttribute('r', '3.5');
      svgEcarts.append(pointe);
      const t = doc.createElementNS(SVG, 'text');
      t.setAttribute('x', b.x + 8); t.setAttribute('y', b.y - 6);
      t.textContent = `${p.ecartMetres < 10 ? p.ecartMetres.toFixed(1).replace('.', ',') : Math.round(p.ecartMetres)} m`;
      svgEcarts.append(t);
    });
    // Position prévue pour le repère d'image en attente.
    if (v.prevision) {
      const q = map.project([v.prevision.lon, v.prevision.lat]);
      const f = doc.createElementNS(SVG, 'circle');
      f.setAttribute('class', 'cal-fantome'); f.setAttribute('cx', q.x); f.setAttribute('cy', q.y); f.setAttribute('r', '13');
      svgEcarts.append(f);
      const t = doc.createElementNS(SVG, 'text');
      t.setAttribute('x', q.x + 17); t.setAttribute('y', q.y + 4); t.textContent = 'prévu';
      svgEcarts.append(t);
    }
    if (aConfirmer) {
      const q = map.project([aConfirmer.lon, aConfirmer.lat]);
      const f = doc.createElementNS(SVG, 'circle');
      f.setAttribute('class', 'cal-fantome'); f.setAttribute('cx', q.x); f.setAttribute('cy', q.y); f.setAttribute('r', '7');
      svgEcarts.append(f);
    }
  }

  function dessinerPoignees() {
    if (!placement) { svg.style.display = 'none'; return; }
    ecranCoins = coinsDuPlacement(placement, image.largeur, image.hauteur).map(([lo, la]) => { const p = map.project([lo, la]); return [p.x, p.y]; });
    cadre.setAttribute('points', ecranCoins.map((c) => c.join(',')).join(' '));
    poignees.forEach((c, i) => { c.setAttribute('cx', ecranCoins[i][0]); c.setAttribute('cy', ecranCoins[i][1]); });
    svg.style.display = 'block';
  }

  function dansPolygone(x, y, poly) {
    let dedans = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i];
      const [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedans = !dedans;
    }
    return dedans;
  }
  /** Ce qui est sous le pointeur : une poignée de coin, le corps de l'image, ou rien. */
  function cibleSurCarte(cx, cy) {
    if (!placement || !conteneurCarte) return null;
    const r = conteneurCarte.getBoundingClientRect();
    const x = cx - r.left;
    const y = cy - r.top;
    for (let i = 0; i < 4; i++) if (Math.hypot(x - ecranCoins[i][0], y - ecranCoins[i][1]) <= 16) return { type: 'coin', indice: i };
    return dansPolygone(x, y, ecranCoins) ? { type: 'corps' } : null;
  }
  // En capture, avant la carte : sinon un glisser sur l'image déplacerait le fond au lieu de l'image.
  const priseCarte = (e) => {
    if (e.type === 'pointerdown' && e.pointerType === 'mouse' && e.button !== 0) return;
    const pt = e.touches && e.touches[0] ? e.touches[0] : e;
    const t = cibleSurCarte(pt.clientX, pt.clientY);
    if (!t) return;
    e.stopPropagation();
    e.preventDefault();
    if (e.type !== 'pointerdown') return;
    const c0 = map.project(placement.centre);
    tirage = { ...t, id: e.pointerId, x0: e.clientX, y0: e.clientY, centre0: [c0.x, c0.y], depart: placement };
    if (conteneurCarte.setPointerCapture) { try { conteneurCarte.setPointerCapture(e.pointerId); } catch (_) { /* contact déjà relâché */ } }
  };
  const mouvementCarte = (e) => {
    if (!placement) return;
    if (tirage) {
      if (e.pointerId !== tirage.id) return;
      const r = conteneurCarte.getBoundingClientRect();
      if (tirage.type === 'corps') {
        const ll = map.unproject([tirage.centre0[0] + (e.clientX - tirage.x0), tirage.centre0[1] + (e.clientY - tirage.y0)]);
        placement = deplacerPlacement(tirage.depart, ll.lng, ll.lat);
      } else {
        placement = tirerCoin({
          placement: tirage.depart, indiceCoin: tirage.indice, ecranCentre: tirage.centre0,
          ecranPointeur: [e.clientX - r.left, e.clientY - r.top], cap: map.getBearing(),
          mppEcran: metresParPixelEcran(tirage.depart.centre[1], map.getZoom()), largeur: image.largeur, hauteur: image.hauteur,
        });
      }
      dessinerPoignees();
      apercu(seance.vue());
      majOrienter();
      majBilanPlacement();
      return;
    }
    if (e.pointerType === 'touch') return;
    const t = cibleSurCarte(e.clientX, e.clientY);
    map.getCanvas().style.cursor = t ? (t.type === 'coin' ? 'nwse-resize' : 'move') : '';
  };
  const finTirage = (e) => { if (tirage && e.pointerId === tirage.id) tirage = null; };
  if (conteneurCarte) {
    conteneurCarte.addEventListener('pointerdown', priseCarte, true);
    conteneurCarte.addEventListener('mousedown', priseCarte, true);
    conteneurCarte.addEventListener('touchstart', priseCarte, { capture: true, passive: false });
    conteneurCarte.addEventListener('pointermove', mouvementCarte);
    conteneurCarte.addEventListener('pointerup', finTirage);
    conteneurCarte.addEventListener('pointercancel', finTirage);
  }

  /** Rotation connue du calage (placement ou calage calculé), ou null. */
  function rotationCourante() {
    if (placement) return placement.rotation;
    const v = seance.vue();
    return v.calage ? v.calage.rotation : null;
  }
  function majOrienter() {
    const rot = rotationCourante();
    orienter.style.display = rot === null ? 'none' : '';
    if (rot === null) return;
    const aligne = Math.abs(capLePlusCourt(map.getBearing() - capPourOrienter(rot))) < 1.5;
    orienter.textContent = aligne ? 'Nord en haut' : "Orienter la carte comme l'image";
  }
  orienter.addEventListener('click', () => {
    const rot = rotationCourante();
    if (rot === null) return;
    const aligne = Math.abs(capLePlusCourt(map.getBearing() - capPourOrienter(rot))) < 1.5;
    const b = map.getBearing();
    map.easeTo({ bearing: b + capLePlusCourt((aligne ? 0 : capPourOrienter(rot)) - b), duration: 500 });
  });
  const surMouvement = () => { dessinerPoignees(); dessinerEcarts(); majOrienter(); };
  map.on('move', surMouvement);
  function majBilanPlacement() {
    if (!placement) return;
    const e = Math.round(placement.echelle * 100) / 100;
    bilan.textContent = `Placement approximatif : ${String(e).replace('.', ',')} m par pixel · rotation ${Math.round(placement.rotation)}° · rien n'est encore vérifié.`;
    bilan.dataset.qualite = '';
  }

  function ecouterCarte(actif) {
    if (ecouteCarte) { map.off('click', ecouteCarte); ecouteCarte = null; }
    if (conteneurCarte) {
      conteneurCarte.removeEventListener('mousemove', surSouris);
      conteneurCarte.removeEventListener('mouseleave', surSortie);
    }
    reticule.style.display = 'none';
    map.getCanvas().style.cursor = actif ? 'none' : '';
    if (!actif) return;
    // Le curseur de la carte laisse la place au réticule (plus fin, visible sur tous les fonds).
    if (conteneurCarte) {
      conteneurCarte.addEventListener('mousemove', surSouris);
      conteneurCarte.addEventListener('mouseleave', surSortie);
    }
    ecouteCarte = (e) => {
      if (e.originalEvent && e.originalEvent.stopPropagation) e.originalEvent.stopPropagation();
      const verif = seance.verifierSurCarte(e.lngLat.lng, e.lngLat.lat);
      if (verif && verif.grave) {
        // Beaucoup plus loin que prévu : on demande avant de laisser ce repère déformer l'image.
        aConfirmer = { lon: e.lngLat.lng, lat: e.lngLat.lat };
        const m = verif.metres < 10 ? verif.metres.toFixed(1).replace('.', ',') : Math.round(verif.metres);
        confirmTexte.textContent = `Ce point est à ${m} m de la position prévue par le calage (cercle « prévu »). Mal placé ?`;
        rendre({ garderEcoute: true });
        return;
      }
      aConfirmer = null;
      if (seance.poserSurCarte(e.lngLat.lng, e.lngLat.lat)) rendre();
    };
    map.on('click', ecouteCarte);
  }

  // ---------------------------------------------------------------- rendu

  function rendre({ garderEcoute = false, garderReperes = false } = {}) {
    if (ferme) return;
    const v = seance.vue();
    if (v.attente !== 'carte') aConfirmer = null;
    consigne.textContent = v.message;
    consigne.dataset.attente = v.attente;
    zoneImage.classList.toggle('carte', v.attente === 'carte');
    liste.replaceChildren(...v.points.map((p) => {
      const fort = p.ecartMetres != null && v.calage && v.calage.echelle > 0 && p.ecartMetres / v.calage.echelle > 10;
      const enLigne = el(doc, 'li', { class: 'cal-pt' }, [
        el(doc, 'span', { class: 'cal-pt-n', texte: String(p.indice + 1) }),
        el(doc, 'span', { class: `cal-pt-e${fort ? ' fort' : ''}`, texte: p.ecartMetres == null ? 'écart : à calculer' : `écart ${formatMetres(p.ecartMetres)}` }),
      ]);
      const reprendre = el(doc, 'button', { type: 'button', texte: 'Replacer', title: 'Garder le repère de l’image et le replacer sur la carte' });
      reprendre.addEventListener('click', () => { seance.reprendre(p.indice); rendre(); });
      const retirer = el(doc, 'button', { type: 'button', texte: 'Retirer', 'aria-label': `Retirer le repère ${p.indice + 1}` });
      retirer.addEventListener('click', () => { seance.retirer(p.indice); rendre(); });
      enLigne.append(reprendre, retirer);
      return enLigne;
    }));
    if (v.calage) {
      const px = v.ecartPx == null ? '' : ` (${v.ecartPx.toFixed(1).replace('.', ',')} px de l’image)`;
      const juge = v.qualite == null ? 'écart non jugeable avec ce nombre de repères' : `écart moyen ${formatMetres(v.calage.rmse)}, pire ${formatMetres(v.calage.pire)}${px}`;
      bilan.textContent = `${String(Math.round(v.calage.echelle * 100) / 100).replace('.', ',')} m par pixel · rotation ${Math.round(v.calage.rotation)}° · ${juge}`;
      bilan.dataset.qualite = v.qualite || '';
    } else {
      bilan.textContent = v.erreur ? v.erreur.message : '';
      bilan.dataset.qualite = v.erreur ? 'mauvais' : '';
    }
    if (placement) {
      consigne.textContent = "Placez l'image à la main : glissez-la sur la carte, tirez un coin pour l'agrandir et la tourner, zoomez la carte pour affiner. Vous poserez ensuite des repères pour la vérifier.";
      consigne.dataset.attente = 'image';
      majBilanPlacement();
    } else if (v.attente !== 'carte' && v.points.length > 0 && v.points.every((p) => p.provisoire)) {
      consigne.textContent = 'Placement gardé : les repères 1 et 2 sont provisoires. Posez-en d\'autres sur des détails nets pour vérifier le calage.';
    }
    zoneImage.classList.toggle('placement', !!placement);
    liste.style.display = placement ? 'none' : '';
    sansPlacement.style.display = placement ? '' : 'none';
    poser.textContent = placement ? 'Valider le placement' : "Poser l'image";
    poser.disabled = placement ? false : !v.peutPoser;
    dessinerPoignees();
    dessinerEcarts();
    majOrienter();
    confirm.style.display = aConfirmer ? 'block' : 'none';
    // Le point prévu est hors de la vue : on y amène la carte, sans zoomer, pour que le clic soit à portée.
    const cle = v.pixelEnAttente && v.prevision ? `${v.pixelEnAttente.px},${v.pixelEnAttente.py}` : null;
    if (cle && cle !== dernierRecentrage && conteneurCarte) {
      const q = map.project([v.prevision.lon, v.prevision.lat]);
      const gauche = avant2D.padding ? map.getPadding().left : 0;
      if (q.x < gauche + 24 || q.x > conteneurCarte.clientWidth - 24 || q.y < 24 || q.y > conteneurCarte.clientHeight - 24) {
        map.easeTo({ center: [v.prevision.lon, v.prevision.lat], duration: 400 });
      }
    }
    dernierRecentrage = cle;
    // Pendant qu'on glisse un repère, on ne le recrée pas : il perdrait la prise du pointeur.
    if (!garderReperes) dessinerReperes();
    dessinerMarqueursCarte();
    apercu(v);
    if (!garderEcoute) ecouterCarte(v.attente === 'carte');
  }

  function fermer() {
    if (ferme) return;
    ferme = true;
    ecouterCarte(false);
    map.off('pitchend', remettreAPlat);
    marqueurs.forEach((m) => m.remove());
    if (map.getLayer(ID_APERCU)) map.removeLayer(ID_APERCU);
    if (map.getSource(ID_APERCU)) map.removeSource(ID_APERCU);
    if (avant2D.padding) map.easeTo({ padding: avant2D.padding, duration: 300 });
    if (avant2D.rotation && map.dragRotate) map.dragRotate.enable();
    if (avant2D.touch && map.touchZoomRotate && map.touchZoomRotate.enableRotation) map.touchZoomRotate.enableRotation();
    reticule.remove();
    map.off('move', surMouvement);
    if (conteneurCarte) {
      conteneurCarte.removeEventListener('pointerdown', priseCarte, true);
      conteneurCarte.removeEventListener('mousedown', priseCarte, true);
      conteneurCarte.removeEventListener('touchstart', priseCarte, true);
      conteneurCarte.removeEventListener('pointermove', mouvementCarte);
      conteneurCarte.removeEventListener('pointerup', finTirage);
      conteneurCarte.removeEventListener('pointercancel', finTirage);
    }
    svg.remove();
    svgEcarts.remove();
    loupe.remove();
    racine.remove();
    style.remove();
    doc.removeEventListener('keydown', surTouche);
  }

  function surTouche(e) {
    if (e.key !== 'Escape') return;
    if (seance.attente === 'carte') { seance.annulerEnAttente(); rendre(); return; }
    fermer();
    if (o.surAnnuler) o.surAnnuler();
  }

  zoomPlus.addEventListener('click', () => zoomer(1.4));
  zoomMoins.addEventListener('click', () => zoomer(1 / 1.4));
  ajuster.addEventListener('click', ajusterVue);
  choixModele.addEventListener('change', () => { seance.changerModele(choixModele.value); rendre(); });
  curseur.addEventListener('input', () => { opacite = Number(curseur.value) / 100; rendre({ garderEcoute: true }); });
  curseur.addEventListener('dblclick', () => { opacite = 0.8; curseur.value = '80'; rendre({ garderEcoute: true }); });
  champNom.addEventListener('input', () => { nom = champNom.value; });
  annuler.addEventListener('click', () => { fermer(); if (o.surAnnuler) o.surAnnuler(); });
  confirmGarder.addEventListener('click', () => {
    const c = aConfirmer;
    aConfirmer = null;
    if (c && seance.poserSurCarte(c.lon, c.lat)) rendre(); else rendre();
  });
  confirmCorriger.addEventListener('click', () => { aConfirmer = null; rendre(); });
  sansPlacement.addEventListener('click', () => { placement = null; rendre(); });
  poser.addEventListener('click', () => {
    if (placement) {
      seance.amorcer(pointsDuPlacement(placement, image.largeur, image.hauteur));
      placement = null;
      rendre();
      return;
    }
    const r = coucheImageCalee({
      nom: nom.trim() || 'Image calée', url: image.url, largeur: image.largeur, hauteur: image.hauteur,
      points: seance.points, modele: seance.modele, opacite,
    });
    if (!r.ok) { bilan.textContent = r.message; bilan.dataset.qualite = 'mauvais'; return; }
    fermer();
    o.surPoser(r.couche);
  });
  doc.addEventListener('keydown', surTouche);
  const surChargement = () => { ajusterVue(); dessinerReperes(); };
  img.addEventListener('load', surChargement);

  rendre();
  if (img.complete && img.naturalWidth) surChargement();
  else ajusterVue();
  return { fermer, seance };
}
