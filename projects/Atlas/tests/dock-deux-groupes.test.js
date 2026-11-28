import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupeDePastille, GROUPES_DOCK, PASTILLES } from '../lib/modele-entrees.js';

const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index_v7.html', import.meta.url), 'utf8');

test('le groupe d’une pastille : les champs filtrent, l’environnement règle la carte, les actions lancent', () => {
  assert.equal(groupeDePastille({ kind: 'data' }), 'champs');
  assert.equal(groupeDePastille({ kind: 'sun' }), 'environnement');
  assert.equal(groupeDePastille({ kind: 'env' }), 'environnement');
  for (const kind of ['action', 'releve', 'contexte', 'tournee']) assert.equal(groupeDePastille({ kind }), 'actions');
  assert.deepEqual([...GROUPES_DOCK], ['champs', 'environnement', 'actions']);
});

test('le modèle et le code donnent le même groupe à chaque pastille', () => {
  const kindDe = { sun: 'sun', view3d: 'env', basemap: 'env', data: 'data', contexte: 'contexte', tournee: 'tournee', releve: 'releve', recit: 'action' };
  for (const p of PASTILLES.filter((x) => x.groupe !== 'rond')) assert.equal(groupeDePastille({ kind: kindDe[p.id] }), p.groupe, p.id);
});

test('le dock rend trois groupes, sans séparateur ni rangée qui défile', () => {
  const i = app.indexOf('function refreshControlsDock()');
  const corps = app.slice(i, app.indexOf('\n}\n', i));
  assert.ok(corps.includes('GROUPES_DOCK'));
  assert.ok(corps.includes('class="dock-gp"'));
  assert.ok(!corps.includes('dock-sep'), 'plus de séparateur : les groupes font le travail');
});

test('chaque pastille réglable porte un nom court, et le contexte et la tournée disent leur valeur', () => {
  const i = app.indexOf('function listDockPills()');
  const corps = app.slice(i, app.indexOf('\nfunction basemapChoicesForDock', i));
  for (const nom of ["label: 'Soleil', court: 'Soleil'", "label: '2D / 3D', court: '2D / 3D'", "label: 'Fonds', court: 'Fonds'"]) assert.ok(corps.includes(nom), nom);
  assert.match(corps, /valeur: courant \? courant\.titre : ''/);
  assert.match(corps, /valeur: av \?/);
});

test('sur téléphone les pastilles sont des tuiles : une rangée par groupe, le mot court, la valeur dessous', () => {
  assert.match(html, /body\.mobile-layout \.dock-gp \{ display: grid; grid-template-columns: repeat\(var\(--n, 4\)/);
  assert.match(html, /body\.mobile-layout \.dock-fab-lib \.lg \{ display: none; \}/);
  assert.match(html, /body\.mobile-layout \.dock-fab-val \{ display: block;/);
  assert.ok(!html.includes('.dock-fabs { max-width: calc(100cqw - 98px)'), 'la rangée qui défile est retirée');
});

test('le dock est en haut à gauche, la boussole à droite : la barre de sélection se pose dessous, aussi sur téléphone', () => {
  assert.match(html, /\.map-controls-dock \{\s*position: absolute; top: 10px; left: 10px;/);
  assert.match(html, /body\.mobile-layout:has\(\.map-controls-dock\.has-pills\) \.selection-bar\.open \{ top: var\(--sel-top, 78px\); \}/);
});

test('un contrôle ouvert garde les pastilles et pose son panneau dessous, comme un tiroir', () => {
  assert.match(html, /\.map-controls-dock:not\(\.collapsed\) \.dock-fabs \{ display: flex; \}/);
  assert.match(html, /\.map-controls-dock \{ flex-direction: column; gap: 6px; \}/);
  assert.match(html, /@keyframes dock-tiroir/);
  assert.match(html, /prefers-reduced-motion: reduce\) \{ \.map-controls-dock:not\(\.collapsed\) \.dock-panel \{ animation: none; \}/);
  // la pastille ouverte se marque, et Replier redessine les pastilles
  assert.match(app, /b\.classList\.toggle\('active', b\.dataset\.pill === _openDockPill/);
  assert.match(app, /\$\('dock-collapse'\)\?\.addEventListener\('click', \(\) => \{ apply\(true\); refreshControlsDock\(\); \}\)/);
});

test('une plage « entre » est un seul trait à deux poignées, dont le trait plein suit les bornes', () => {
  const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../index_v7.html', import.meta.url), 'utf8');
  assert.match(app, /<div class="rng-double" style="--a:[^"]*--b:[^"]*">\$\{curseur\('min'\)\}\$\{curseur\('max', true\)\}<\/div>/);
  assert.match(app, /bloc\.style\.setProperty\('--a'/);
  assert.match(html, /\.rng-double::after \{ left: var\(--a\); width: calc\(var\(--b\) - var\(--a\)\)/);
  assert.match(html, /\.rng-double input\[type=range\]\.rng::-webkit-slider-thumb \{ pointer-events: auto;/);
});

test('quand le dock passe sur plusieurs lignes, chaque ligne se remplit : pas de vide à droite d’une pastille seule', () => {
  const html = readFileSync(new URL('../index_v7.html', import.meta.url), 'utf8');
  assert.match(html, /body:not\(\.mobile-layout\) \.dock-gp \{ flex: 1 1 auto; \}/);
  assert.match(html, /body:not\(\.mobile-layout\) \.dock-gp \.dock-fab \{ flex: 1 1 auto; justify-content: center; \}/);
});

test('trois composants séparés, dans le même style de pastille : champs, environnement, actions', () => {
  const i = app.indexOf('function htmlPastille(');
  const corps = app.slice(i, app.indexOf('\n}\n', i));
  assert.match(corps, /groupe === 'actions' \? p\.label : \(p\.court \|\| p\.label\)/);
  assert.ok(!html.includes('.dock-gp[data-gp="actions"] .dock-fab.avec-lib'), 'pas de dessin propre aux actions : même style');
  assert.match(html, /\.dock-gp \+ \.dock-gp \{ padding-left: 8px; border-left: 1px solid var\(--hairline-strong\); \}/);
  assert.match(html, /body\.mobile-layout \.dock-gp \+ \.dock-gp \{ padding: 4px 0 0; margin-top: 4px; border-left: 0; border-top: 1px solid var\(--hairline-strong\); \}/);
});
