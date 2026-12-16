/**
 * Panneau « Caler une image » : l'image à gauche, la carte à droite.
 *
 * Le geste : cliquer un repère sur l'image, puis le même repère sur la carte.
 * Après deux repères l'image apparaît en aperçu sur la carte ; chaque repère
 * de plus affine le calage et son écart s'affiche en mètres. La logique est
 * dans lib/calage-seance.js ; ce module ne fait que dessiner et relayer les
 * clics.
 *
 * Il ne connaît pas le document : à la validation il rend la couche
 * (lib/couche-image.js) à celui qui l'a ouvert.
 */
import { SeanceCalage } from './calage-seance.js?v=20261216a';
import { coucheImageCalee, sourceImage } from './couche-image.js?v=20261216a';

export const VERSION = '0.1.0';

const ID_APERCU = 'calage-apercu';

const CSS = `
.cal-panneau { position: fixed; z-index: 9000; left: 12px; top: 64px; bottom: 12px; width: min(400px, calc(100vw - 24px)); box-sizing: border-box;
  display: flex; flex-direction: column; gap: 10px; padding: 14px; overflow: auto; border-radius: 14px;
  background: var(--surface, #fff); color: var(--ink, #1F1B14); box-shadow: 0 8px 30px rgba(0,0,0,.28); font-family: var(--sans, system-ui, sans-serif); font-size: .88rem; }
.cal-panneau h2 { margin: 0; font-size: 1rem; font-weight: 600; }
.cal-panneau .cal-nom { width: 100%; box-sizing: border-box; padding: 7px 9px; font: inherit; border: 1px solid var(--hairline-strong, #C9C0A8); border-radius: 8px; background: var(--surface, #fff); color: inherit; }
.cal-consigne { margin: 0; padding: 8px 10px; border-radius: 8px; background: var(--surface-2, #F2EEE3); line-height: 1.4; }
.cal-consigne[data-attente="carte"] { background: var(--accent, #C44536); color: #fff; }
.cal-barre { display: flex; gap: 6px; align-items: center; }
.cal-barre button, .cal-pied button, .cal-pt button { font: inherit; cursor: pointer; border-radius: 8px; border: 1px solid var(--hairline-strong, #C9C0A8); background: var(--surface, #fff); color: inherit; padding: 5px 10px; min-height: 32px; }
.cal-image { position: relative; flex: 1 1 200px; min-height: 160px; overflow: auto; border: 1px solid var(--hairline-strong, #C9C0A8); border-radius: 8px; background: #8883; touch-action: pan-x pan-y; }
.cal-image-interne { position: relative; display: block; line-height: 0; }
.cal-image img { display: block; max-width: none; cursor: crosshair; user-select: none; -webkit-user-drag: none; }
.cal-rep { position: absolute; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 50%; border: 2px solid #fff; background: var(--accent, #C44536); color: #fff;
  font: 600 11px/18px var(--sans, system-ui, sans-serif); text-align: center; box-shadow: 0 0 0 1px rgba(0,0,0,.5); pointer-events: none; }
.cal-rep.attente { background: #fff; color: var(--accent, #C44536); border-color: var(--accent, #C44536); }
.cal-points { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; }
.cal-pt { display: flex; align-items: center; gap: 8px; }
.cal-pt .cal-pt-n { flex: none; width: 20px; height: 20px; border-radius: 50%; background: var(--accent, #C44536); color: #fff; font-size: 11px; line-height: 20px; text-align: center; }
.cal-pt .cal-pt-e { flex: 1; font-variant-numeric: tabular-nums; }
.cal-pt .cal-pt-e.fort { color: var(--danger, #B3261E); font-weight: 600; }
.cal-reglages { display: grid; grid-template-columns: auto 1fr; gap: 6px 10px; align-items: center; }
.cal-reglages select, .cal-reglages input[type=range] { width: 100%; font: inherit; }
.cal-bilan { margin: 0; padding: 6px 10px; border-radius: 8px; font-variant-numeric: tabular-nums; }
.cal-bilan[data-qualite="bon"] { background: #2e7d3220; }
.cal-bilan[data-qualite="moyen"] { background: #ed910020; }
.cal-bilan[data-qualite="mauvais"] { background: #b3261e22; }
.cal-pied { display: flex; gap: 8px; justify-content: flex-end; }
.cal-pied .cal-ok { background: var(--ink, #1F1B14); border-color: var(--ink, #1F1B14); color: var(--surface, #fff); font-weight: 600; }
.cal-pied button:disabled { opacity: .4; cursor: not-allowed; }
.cal-panneau button:focus-visible { outline: 2px solid var(--accent, #C44536); outline-offset: 2px; }
.cal-marqueur { width: 22px; height: 22px; border-radius: 50%; border: 2px solid #fff; background: var(--accent, #C44536); color: #fff;
  font: 600 11px/18px system-ui, sans-serif; text-align: center; box-shadow: 0 0 0 1px rgba(0,0,0,.5); }
@media (max-width: 600px) { .cal-panneau { top: auto; left: 0; right: 0; bottom: 0; width: 100%; max-height: 62vh; border-radius: 14px 14px 0 0; } }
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
  let zoomImage = 1;
  let nom = image.nom || 'Image calée';
  let marqueurs = [];
  let ecouteCarte = null;
  let ferme = false;

  const style = el(doc, 'style', { texte: CSS });
  const racine = el(doc, 'div', { class: 'cal-panneau', role: 'dialog', 'aria-label': 'Caler une image' });
  doc.head.append(style);
  doc.body.append(racine);

  const titre = el(doc, 'h2', { texte: 'Caler une image sur la carte' });
  const champNom = el(doc, 'input', { class: 'cal-nom', type: 'text', value: nom, 'aria-label': 'Nom de la couche' });
  const consigne = el(doc, 'p', { class: 'cal-consigne' });
  const zoomMoins = el(doc, 'button', { type: 'button', texte: 'Image −', title: "Réduire l'image" });
  const zoomPlus = el(doc, 'button', { type: 'button', texte: 'Image +', title: "Agrandir l'image pour viser plus juste" });
  const barre = el(doc, 'div', { class: 'cal-barre' }, [zoomMoins, zoomPlus]);
  const img = el(doc, 'img', { alt: "Image à caler : cliquez sur un repère", draggable: 'false' });
  img.src = image.url;
  const couche = el(doc, 'div', { class: 'cal-image-interne' }, [img]);
  const zoneImage = el(doc, 'div', { class: 'cal-image' }, [couche]);
  const liste = el(doc, 'ul', { class: 'cal-points' });
  const choixModele = el(doc, 'select', { 'aria-label': 'Type de calage' }, [
    el(doc, 'option', { value: 'similitude', texte: 'Plan à l’échelle (sans déformation)' }),
    el(doc, 'option', { value: 'affine', texte: 'Scan déformé (étirement permis)' }),
  ]);
  choixModele.value = seance.modele;
  const curseur = el(doc, 'input', { type: 'range', min: '0', max: '100', value: String(Math.round(opacite * 100)), 'aria-label': 'Opacité' });
  const reglages = el(doc, 'div', { class: 'cal-reglages' }, [
    el(doc, 'span', { texte: 'Calage' }), choixModele,
    el(doc, 'span', { texte: 'Opacité' }), curseur,
  ]);
  const bilan = el(doc, 'p', { class: 'cal-bilan' });
  const annuler = el(doc, 'button', { type: 'button', texte: 'Annuler' });
  const poser = el(doc, 'button', { type: 'button', class: 'cal-ok', texte: "Poser l'image" });
  const pied = el(doc, 'div', { class: 'cal-pied' }, [annuler, poser]);
  racine.append(titre, champNom, consigne, barre, zoneImage, liste, reglages, bilan, pied);

  function dimensionnerImage() {
    const base = Math.max(160, zoneImage.clientWidth - 4);
    img.style.width = `${Math.round(base * zoomImage)}px`;
    img.style.height = 'auto';
    dessinerReperes();
  }

  /** Les repères sur l'image, en pourcentage : ils suivent le zoom sans recalcul. */
  function dessinerReperes() {
    couche.querySelectorAll('.cal-rep').forEach((n) => n.remove());
    const v = seance.vue();
    v.points.forEach((p, i) => {
      const r = el(doc, 'span', { class: 'cal-rep', texte: String(i + 1) });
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

  function dessinerMarqueursCarte() {
    marqueurs.forEach((m) => m.remove());
    marqueurs = [];
    if (!maplibregl || !maplibregl.Marker) return;
    seance.vue().points.forEach((p, i) => {
      const n = el(doc, 'div', { class: 'cal-marqueur', texte: String(i + 1) });
      marqueurs.push(new maplibregl.Marker({ element: n }).setLngLat([p.lon, p.lat]).addTo(map));
    });
  }

  function apercu(v) {
    const retirer = () => {
      if (map.getLayer(ID_APERCU)) map.removeLayer(ID_APERCU);
      if (map.getSource(ID_APERCU)) map.removeSource(ID_APERCU);
    };
    if (!v.calage) { retirer(); return; }
    const src = sourceImage({ _imageCalee: { url: image.url, coins: v.calage.coins } });
    if (!src) { retirer(); return; }
    const existante = map.getSource(ID_APERCU);
    if (existante && typeof existante.updateImage === 'function') {
      existante.updateImage({ url: src.url, coordinates: src.coordinates });
    } else {
      map.addSource(ID_APERCU, src);
      map.addLayer({ id: ID_APERCU, type: 'raster', source: ID_APERCU, paint: { 'raster-opacity': opacite, 'raster-fade-duration': 0 } });
    }
    if (map.getLayer(ID_APERCU)) map.setPaintProperty(ID_APERCU, 'raster-opacity', opacite);
  }

  function ecouterCarte(actif) {
    if (ecouteCarte) { map.off('click', ecouteCarte); ecouteCarte = null; }
    map.getCanvas().style.cursor = actif ? 'crosshair' : '';
    if (!actif) return;
    ecouteCarte = (e) => {
      if (e.originalEvent && e.originalEvent.stopPropagation) e.originalEvent.stopPropagation();
      if (seance.poserSurCarte(e.lngLat.lng, e.lngLat.lat)) rendre();
    };
    map.on('click', ecouteCarte);
  }

  function rendre() {
    if (ferme) return;
    const v = seance.vue();
    consigne.textContent = v.message;
    consigne.dataset.attente = v.attente;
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
    poser.disabled = !v.peutPoser;
    dessinerReperes();
    dessinerMarqueursCarte();
    apercu(v);
    ecouterCarte(v.attente === 'carte');
  }

  function fermer() {
    if (ferme) return;
    ferme = true;
    ecouterCarte(false);
    marqueurs.forEach((m) => m.remove());
    if (map.getLayer(ID_APERCU)) map.removeLayer(ID_APERCU);
    if (map.getSource(ID_APERCU)) map.removeSource(ID_APERCU);
    if (margeAvant) map.easeTo({ padding: margeAvant, duration: 300 });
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

  img.addEventListener('click', (e) => {
    const r = img.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return;
    const px = ((e.clientX - r.left) / r.width) * image.largeur;
    const py = ((e.clientY - r.top) / r.height) * image.hauteur;
    if (seance.poserSurImage(px, py)) rendre();
  });
  zoomPlus.addEventListener('click', () => { zoomImage = Math.min(6, zoomImage * 1.5); dimensionnerImage(); });
  zoomMoins.addEventListener('click', () => { zoomImage = Math.max(0.5, zoomImage / 1.5); dimensionnerImage(); });
  choixModele.addEventListener('change', () => { seance.changerModele(choixModele.value); rendre(); });
  curseur.addEventListener('input', () => { opacite = Number(curseur.value) / 100; rendre(); });
  champNom.addEventListener('input', () => { nom = champNom.value; });
  annuler.addEventListener('click', () => { fermer(); if (o.surAnnuler) o.surAnnuler(); });
  poser.addEventListener('click', () => {
    const r = coucheImageCalee({
      nom: nom.trim() || 'Image calée', url: image.url, largeur: image.largeur, hauteur: image.hauteur,
      points: seance.points, modele: seance.modele, opacite,
    });
    if (!r.ok) { bilan.textContent = r.message; bilan.dataset.qualite = 'mauvais'; return; }
    fermer();
    o.surPoser(r.couche);
  });
  doc.addEventListener('keydown', surTouche);
  img.addEventListener('load', dimensionnerImage);

  // Un plan se cale vu d'en haut : sous 55° d'inclinaison, les repères se placent de travers.
  if (typeof map.getPitch === 'function' && map.getPitch() > 0) map.easeTo({ pitch: 0, duration: 300 });
  // Le panneau recouvre la gauche de la carte : on décale la zone utile pour que ce qu'on vise reste visible.
  const margeAvant = typeof map.getPadding === 'function' ? map.getPadding() : null;
  const largeFenetre = (doc.defaultView && doc.defaultView.innerWidth) || 1024;
  if (margeAvant && largeFenetre > 600) map.easeTo({ padding: { ...margeAvant, left: Math.min(racine.offsetWidth + 24, largeFenetre * 0.6) }, duration: 300 });

  rendre();
  if (img.complete) dimensionnerImage();
  return { fermer, seance };
}
