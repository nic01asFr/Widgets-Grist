import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index_v7.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');

test('la liste des étapes est une liste, et l’édition d’une étape a son propre éditeur', () => {
  assert.match(app, /<div class="etape-liste" role="list">/);
  assert.match(app, /onclick="A\.etapeOuvrir\(\$\{i\}\)"/);
  assert.match(app, /function htmlEditeurEtape\(i, s\)/);
  // Plus de champ de titre de 130 px ni de zone de texte de deux lignes dans la liste.
  assert.ok(!app.includes('style="font-weight:600;padding:4px 6px" value="${echapper(s.title'), 'plus de titre éditable dans la ligne');
  assert.match(html, /\.etape-texte \{ min-height: 150px;/);
});

test('l’éditeur dit tout ce que le panneau gauche disait : titre, texte, vue, contexte, ordre, suppression', () => {
  const i = app.indexOf('function htmlEditeurEtape(');
  const corps = app.slice(i, app.indexOf('\n}\n', i));
  for (const motif of ["A.storySet(${i},'title'", "A.storySet(${i},'text'", 'A.storyRecapture(${i})', 'A.storyPlay(${i})', 'A.storyContexte(${i}', 'htmlRelevesContexte(i, s)', 'htmlTourneeContexte(i, s)', 'A.storyMove(${i},-1)', 'A.storyMove(${i},1)', 'A.storyDelete(${i})', 'metaPastilles(s)']) {
    assert.ok(corps.includes(motif), `éditeur : ${motif}`);
  }
});

test('à droite en L, sous la ligne choisie en S et en M : une seule feuille à la fois quand la place manque', () => {
  const i = app.indexOf('function editeurEtapeADroite()');
  const corps = app.slice(i, app.indexOf('\n}\n', i));
  assert.match(corps, /!surTelephone\(\)/);
  assert.match(corps, /DISPOSITIONS\.M\.min/);
  assert.match(app, /const dansLaListe = choisie && !editeurEtapeADroite\(\);/);
  // La fiche d'un objet garde la priorité sur l'éditeur d'étape.
  const r = app.indexOf('function renderInspector()');
  const corpsR = app.slice(r, app.indexOf('\n}\n', r));
  assert.ok(corpsR.indexOf('STATE.selection.mode && STATE.selection.features.length > 0') < corpsR.indexOf('renderEtapeInspector()'));
  assert.match(corpsR, /STATE\.currentModule === 'recit' && !CONFIG\.viewMode && _etapeSel/);
});

test('l’étape choisie est un objet : un déplacement ou une suppression ne la perd pas, et le titre se met à jour sans refaire le rendu', () => {
  assert.match(app, /STATE\.story\.indexOf\(_etapeSel\)/);
  assert.match(app, /document\.querySelectorAll\(`\[data-etape-titre="\$\{i\}"\]`\)/);
  assert.match(app, /if \(_etapeSel\) \{ _etapeSel = null; if \(STATE\.currentModule === 'recit'\) renderRecit\(\); \}/);
  assert.match(app, /body\.innerHTML = html;\n    majEditeurEtape\(\);/);
});

test('l’ordre se règle dans la liste : flèches sur chaque ligne et glisser-déposer à la souris', () => {
  assert.match(app, /A\.storyMove\(\$\{i\},-1\)" title="Monter"/);
  assert.match(app, /A\.storyMove\(\$\{i\},1\)" title="Descendre"/);
  assert.match(app, /draggable="true" ondragstart="A\.etapeGlisserDebut\(event,\$\{i\}\)"/);
  assert.match(app, /for \(let k = de; k !== j; k \+= pas\) A\.storyMove\(k, pas\);/);
  assert.match(html, /\.etape-ligne\[draggable=true\] \{ cursor: grab; \}/);
});

test('la fiche simple d’un objet reste entière dans la carte, comme la bulle configurée (tournée en lecture)', () => {
  const i = app.indexOf('function showViewFeaturePopup(');
  const corps = app.slice(i, app.indexOf('\n}\n', i));
  assert.match(corps, /garderBulleVisible\(fiche\.getElement\(\)\)/);
  assert.match(corps, /if \(map\.isMoving\(\)\) map\.once\('moveend', garder\)/);
  const j = app.indexOf('function garderBulleVisible(');
  assert.ok(app.slice(j, j + 1500).includes("el.querySelector('.atlas-bulle, .atlas-popup')"), 'la fiche simple se raccourcit aussi');
  assert.match(html, /\.atlas-popup \{ overflow-y: auto;/);
});

test('le panneau ouvert d’une pastille s’arrête au-dessus de la légende au lieu de la recouvrir', () => {
  const i = app.indexOf('function bornerPanneauDock()');
  const corps = app.slice(i, app.indexOf('\n}\n', i));
  assert.match(corps, /panel\.style\.setProperty\('--haut-panneau', Math\.max\(160, dispo\) \+ 'px'\)/);
  assert.match(corps, /rl\.right <= rp\.left \|\| rl\.left >= rp\.right/);
  const j = app.indexOf('function renderDockSlotHost()');
  const rendu = app.slice(j, app.indexOf('\n}\n', j));
  assert.ok(rendu.includes('bornerPanneauDock();') && rendu.includes('suivreBornePanneauDock();'));
  assert.match(app, /new ResizeObserver\(\(\) => bornerPanneauDock\(\)\)\.observe\(leg\)/);
});

test('la croix de la fiche simple est un rond de 30 px avec une zone de 44 px au doigt', () => {
  assert.match(html, /\.atlas-view-popup \.maplibregl-popup-close-button \{\s*top: 6px; right: 6px; width: 30px; height: 30px;/);
  assert.match(html, /popup-close-button::after \{ content: ''; position: absolute; inset: -7px; \}/);
});

test('un contexte actif retire la pastille « Lire le récit » : un cadrage de travail n’est pas une visite', () => {
  assert.match(app, /contexteActif: !!_contexteCle,/);
  assert.match(app, /if \(STATE\.currentModule === 'recit'\) renderRecit\(\);\n    \},\n    storyReleve/);
});
