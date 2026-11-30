import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MODULES, ACTIONS_PLUS, COMMANDES, PASTILLES, INTERRUPTEURS, PALETTE, PALETTE_CALCULEE, MENU_PRINCIPAL, ENTREES_PG, ATRANCHER,
  dispositionPourLargeur,
} from '../lib/modele-entrees.js';

const html = readFileSync(new URL('../index_v7.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');
const hoteUi = readFileSync(new URL('../lib/hote-ui.js', import.meta.url), 'utf8');

const tous = (texte, re) => [...texte.matchAll(re)].map((m) => m[1]);
const tousGroupes = (texte, re) => [...texte.matchAll(re)].map((m) => m.slice(1).find(Boolean));
const unique = (liste) => [...new Set(liste)];
/** Le corps HTML, sans le bloc de styles (les sélecteurs CSS citent aussi data-module). */
const corpsHtml = html.slice(html.indexOf('<body'));

/** Une entree du code sans place dans le modele : le message dit laquelle. */
function manquantes(vues, connues, famille) {
  const absentes = vues.filter((v) => !connues.includes(v));
  assert.deepEqual(absentes, [], `${famille} : entrée du code sans place dans lib/modele-entrees.js`);
}
/** Une entree du modele que le code n'a plus : le modele ne derive pas en silence. */
function perimees(connues, vues, famille) {
  const mortes = connues.filter((c) => !vues.includes(c));
  assert.deepEqual(mortes, [], `${famille} : entrée du modèle absente du code`);
}

test('les dispositions suivent la largeur du widget : S jusqu à 600, M de 601 à 1099, L à partir de 1100', () => {
  assert.equal(dispositionPourLargeur(390), 'S');
  assert.equal(dispositionPourLargeur(600), 'S');
  assert.equal(dispositionPourLargeur(601), 'M');
  assert.equal(dispositionPourLargeur(1099), 'M');
  assert.equal(dispositionPourLargeur(1100), 'L');
  assert.equal(dispositionPourLargeur(NaN), 'S');
});

test('chaque module du rail a sa place, et inversement', () => {
  const rail = unique(tous(corpsHtml, /<button class="rail-item"[^>]*data-module="([a-z]+)"/g));
  manquantes(rail, MODULES.map((m) => m.id), 'rail');
  perimees(MODULES.map((m) => m.id), rail, 'modules');
});

test('chaque onglet du téléphone et chaque ligne de « Plus » sont dans le modèle', () => {
  const onglets = tous(corpsHtml, /data-mobile-tab="([a-z]+)"/g);
  const ongletsModele = [...MODULES.filter((m) => m.s === 'onglet').map((m) => m.id), 'plus'];
  manquantes(onglets, ongletsModele, 'onglets S');
  perimees(ongletsModele, onglets, 'onglets S');

  const plus = tous(corpsHtml, /data-module-plus="([a-z]+)"/g);
  const plusModele = MODULES.filter((m) => m.s === 'plus').map((m) => m.id);
  manquantes(plus, plusModele, 'Plus (modules)');
  perimees(plusModele, plus, 'Plus (modules)');

  const actions = tous(corpsHtml, /data-action-plus="([a-z]+)"/g);
  manquantes(actions, ACTIONS_PLUS.map((a) => a.id), 'Plus (projet)');
  perimees(ACTIONS_PLUS.map((a) => a.id), actions, 'Plus (projet)');
});

test('les libellés du modèle sont ceux que le code écrit encore', () => {
  for (const m of MODULES) {
    const dansPlus = new RegExp(`data-module-plus="${m.id}">[^]*?<span>([^<]*)</span>`).exec(corpsHtml);
    const dansRail = new RegExp(`data-module="${m.id}">[^]*?<span>([^<]*)</span>\\s*</button>`).exec(corpsHtml);
    const libelles = [dansPlus?.[1], dansRail?.[1]].filter(Boolean).map((t) => t.replace('&amp;', '&').trim());
    // Les modules portent un libelle de rail (« Vues ») et un de Plus (« Vue & rendu ») : au moins un doit etre dit.
    assert.ok(libelles.length, `module ${m.id} : aucun libellé trouvé`);
  }
  for (const a of ACTIONS_PLUS) assert.ok(corpsHtml.includes(`<span>${a.texte}</span>`), `Plus › ${a.texte}`);
});

test('chaque commande de l’en-tête et de la carte a une place, ou une décision en attente', () => {
  const ids = unique(tousGroupes(corpsHtml, /<button[^>]*\bid="((?:btn|hote|sel|dock|insp)-[a-z-]+)"|<(?:div|span)[^>]*\bid="(user-badge|compass|cmdk-trigger|legend-head)"/g));
  const connus = COMMANDES.map((c) => c.id);
  // Éléments qui ne sont pas des commandes : contenants et lectures.
  const pasDesCommandes = ['hote-menu-vide'];
  manquantes(ids.filter((i) => !pasDesCommandes.includes(i)), connus, 'en-tête et carte');
  perimees(connus, ids, 'commandes');
  for (const c of COMMANDES) {
    if (c.aTrancher) continue;
    assert.ok(c.S === null ? c.raison || c.note : typeof c.S === 'string', `${c.id} : place sur S`);
    assert.ok(typeof c.M === 'string' && typeof c.L === 'string', `${c.id} : place sur M et L`);
  }
});

test('chaque pastille du dock est dans le modèle', () => {
  const debut = app.indexOf('function listDockPills()');
  const corps = app.slice(debut, app.indexOf('\n}\n', debut));
  const vues = unique(tous(corps, /\bid: '([a-z0-9-]+)'/g));
  // 'data' : les pastilles de contrôles publiés ont un identifiant calculé (dockPillId).
  const attendues = vues.includes('data') ? vues : [...vues, 'data'];
  manquantes(attendues, PASTILLES.map((p) => p.id), 'pastilles');
  perimees(PASTILLES.map((p) => p.id), attendues, 'pastilles');
  for (const p of PASTILLES) assert.ok(['champs', 'environnement', 'actions', 'rond'].includes(p.groupe), `${p.id} : groupe`);
  assert.deepEqual(PASTILLES.filter((p) => p.groupe === 'environnement').map((p) => p.id), ['sun', 'view3d', 'basemap']);
  assert.deepEqual(PASTILLES.filter((p) => p.groupe === 'champs').map((p) => p.id), ['data']);
  assert.deepEqual(PASTILLES.filter((p) => p.groupe === 'actions').map((p) => p.id), ['contexte', 'tournee', 'releve', 'recit']);
});

test('chaque interrupteur de rendu est dans le modèle', () => {
  const vus = unique(tous(app, /toggleSetting\('([A-Za-z0-9]+)'\)/g));
  manquantes(vus, INTERRUPTEURS.map((i) => i.id), 'interrupteurs');
  perimees(INTERRUPTEURS.map((i) => i.id), vus, 'interrupteurs');
});

test('chaque entrée fixe de la palette de commandes est dans le modèle', () => {
  const debut = app.indexOf('function buildCmdItems(q)');
  const corps = app.slice(debut, app.indexOf('const ql = q.toLowerCase();', debut));
  const libelles = unique(tous(corps, /\{ label: '([^']+)'/g));
  manquantes(libelles, PALETTE.map((p) => p.texte), 'palette');
  perimees(PALETTE.map((p) => p.texte), libelles, 'palette');
});

test('les entrées calculées de la palette existent encore dans le code', () => {
  const debut = app.indexOf('function buildCmdItems(q)');
  const fin = app.indexOf('function allerAObjet', debut);
  const zone = app.slice(debut, fin) + app.slice(app.indexOf('function entreesTrafic'), debut);
  const sources = readFileSync(new URL('../lib/sources-import.js', import.meta.url), 'utf8');
  for (const p of PALETTE_CALCULEE) assert.ok(zone.includes(p.motif) || sources.includes(p.motif), `palette calculée : « ${p.motif} »`);
});

test('chaque ligne du menu principal de l’application est dans le modèle', () => {
  const debut = hoteUi.indexOf('export function ouvrirMenuPrincipal');
  const corps = hoteUi.slice(debut, debut + 8000);
  const vus = unique(tous(corps, /<button id="(m-[a-z-]+)"/g));
  manquantes(vus, MENU_PRINCIPAL.map((m) => m.id), 'menu principal');
  perimees(MENU_PRINCIPAL.map((m) => m.id), vus, 'menu principal');
});

test('plus aucune entrée sans place : chacune a la sienne, ou une absence voulue qui se dit', () => {
  assert.deepEqual(ATRANCHER, [], 'une entrée « à trancher » de plus est un choix à faire, pas un état stable');
  for (const c of COMMANDES) assert.ok(c.S === null ? c.raison || c.note : typeof c.S === 'string', `${c.id} : place sur S`);
});

test('Annuler, Rétablir et Droits : dans l’en-tête sur téléphone et dans Plus › Projet', () => {
  for (const id of ['annuler', 'retablir', 'droits']) assert.ok(ACTIONS_PLUS.some((a) => a.id === id), id);
  assert.doesNotMatch(html, /body\.mobile-layout \.header-actions #btn-annuler,\s*body\.mobile-layout \.header-actions #btn-retablir \{ display: none; \}/);
  assert.doesNotMatch(html, /body\.mobile-layout \.avatar \{ display: none; \}/);
  assert.match(html, /body\.mobile-layout \.enreg-etat \.enreg-lib \{ display: none; \}/);
  assert.match(app, /function ouvrirPanneauDroits\(/);
  assert.match(app, /\$\('user-badge'\)\?\.addEventListener\('click'/);
  assert.match(app, /id: 'reset-vue',[^}]*epingle: true,/s);
});

test('sur téléphone : Exporter hors de l’en-tête, Annuler et Rétablir seulement quand ils servent', () => {
  assert.match(html, /body\.mobile-layout \.header-actions #btn-annuler:disabled,\s*body\.mobile-layout \.header-actions #btn-retablir:disabled,\s*body\.mobile-layout \.header-actions #btn-export \{ display: none; \}/);
  // chaque entrée garde une place : Exporter, Annuler, Rétablir sont dans Plus › Projet
  for (const id of ['exporter', 'annuler', 'retablir']) assert.ok(ACTIONS_PLUS.some((a) => a.id === id), id);
  const export_ = COMMANDES.find((c) => c.id === 'btn-export');
  assert.match(export_.S, /Plus › Projet/);
  // M et L ne changent pas : aucune règle ne retire ces boutons hors du téléphone
  assert.doesNotMatch(html, /@media \(min-width: 601px\)[^{]*\{[^}]*#btn-export \{ display: none/);
});

test('le seuil du téléphone suit la largeur du widget : 600 px, dans le modèle, le CSS et le JS', () => {
  assert.match(html, /@media \(max-width: 600px\) \{\s*:root \{ --rail-w: 0px; --inspector-w: 100%; \}/);
  assert.match(html, /@media \(min-width: 601px\) and \(max-width: 1099px\)/);
  assert.ok(!html.includes('@media (max-width: 720px)'), 'plus de coupure à 720 px');
  assert.match(app, /matchMedia\(`\(max-width: \$\{DISPOSITIONS\.S\.max\}px\)`\)\.matches/);
  assert.match(app, /matchMedia\(`\(max-width: \$\{DISPOSITIONS\.S\.max\}px\)`\)\.addEventListener\('change'/);
});

test('à la taille M, le panneau recouvre la carte et le dock se décale à sa droite', () => {
  assert.match(html, /\.module-panel\.open, \.inspector\.open \{ position: absolute; top: 0; bottom: 0; z-index: 25; \}/);
  assert.match(html, /body:has\(#module-panel\.open:not\(\.module-cede\)\) \.map-controls-dock \{ left: calc\(var\(--module-w\) \+ 10px\)/);
});

test('la recherche de la barre : une loupe et son texte, sans cadre ni raccourci écrit, jamais sur deux lignes', () => {
  const i = corpsHtml.indexOf('id="cmdk-trigger"');
  const bloc = corpsHtml.slice(i, corpsHtml.indexOf('</div>', i));
  assert.ok(!bloc.includes('⌘K') && !bloc.includes('class="kbd"'), 'aucun raccourci affiché');
  assert.match(html, /\.cmdk \{[^}]*border: 0;/);
  assert.match(html, /\.cmdk > span \{[^}]*white-space: nowrap;/);
  assert.match(html, /@container recherche \(max-width: 150px\) \{ \.cmdk > span \{ display: none; \} \}/);
  assert.ok(app.includes("addEventListener('click', openCmd)"), 'le clic ouvre la palette');
});

test('à la taille M, ce que le panneau et la fiche recouvrent entre dans la marge de la caméra', () => {
  const i = app.indexOf('function margesActuelles(');
  const corps = app.slice(i, app.indexOf('\n}\n', i));
  assert.match(corps, /getComputedStyle\(el\)\.position !== 'absolute'/);
  assert.match(corps, /left: \(m\.left \|\| 0\) \+ recouvre\('module-panel'\), right: \(m\.right \|\| 0\) \+ recouvre\('inspector'\)/);
  const j = app.indexOf('function resizeMapSoon()');
  assert.ok(app.slice(j, j + 900).includes('appliquerMarges()'), 'l’ouverture d’un panneau relance la marge');
});

test('à la taille M, la fiche ne recouvre ni la boussole ni les pastilles épinglées : ils se posent à sa gauche, le dock s’arrête avant', () => {
  assert.match(html, /body:has\(#inspector\.open\) \.compass, body:has\(#inspector\.open\) \.dock-epingle \{ right: calc\(var\(--inspector-w\) \+ 16px\); \}/);
  assert.match(html, /body:has\(#inspector\.open\) \.map-controls-dock \{ max-width: calc\(100% - var\(--inspector-w\) - 92px\); \}/);
  // Le dock laisse 12 px d'écart à la boussole (54 px + 16 de marge) : 92 px, pas 76.
  assert.match(html, /\.map-controls-dock \{[^}]*max-width: calc\(100% - 92px\)/);
  // Une seule feuille à la fois : le module cède à toute fiche qui le recouvrirait, symbolisation comprise.
  assert.match(app, /\(ficheObjet \|\| recouvre\) && !_moduleImpose/);
});

test('chaque entrée du connecteur PostgreSQL est dans le modèle et existe dans le code', () => {
  for (const e of ENTREES_PG) {
    const src = readFileSync(new URL('../' + e.source, import.meta.url), 'utf8');
    assert.ok(src.includes(e.texte), `${e.source} : « ${e.texte} »`);
  }
});
