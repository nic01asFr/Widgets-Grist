import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index_v7.html', import.meta.url), 'utf8');

test("un objet seul, sans tournee, n'affiche pas la barre de selection", () => {
  assert.ok(app.includes("$('selection-bar').classList.toggle('sel-seule', n === 1 && !ordreSel);"));
  assert.ok(html.includes('.selection-bar.sel-seule { display: none !important; }'));
});

test("la sortie reste possible sans la barre : fermer la fiche quitte la selection", () => {
  const i = app.indexOf('function closeInspectorByUser()');
  assert.ok(app.slice(i, i + 1200).includes('if (STATE.selection.mode) exitSelectionMode();'));
});
