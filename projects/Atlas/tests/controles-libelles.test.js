import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');

test("chaque ligne de contrôle dit qu'elle publie une pastille pour les lecteurs", () => {
  assert.ok(app.includes("const TEXTE_PUBLIE_PASTILLE = 'Publie une pastille pour les lecteurs.';"));
  assert.equal(app.split('${TEXTE_PUBLIE_PASTILLE}').length - 1, 2, 'contrôles de l\'environnement et des données');
});

test("« Tout afficher » et « Tout masquer » ont le même style, sans état gras sur l'un seul", () => {
  const i = app.indexOf('A.toggleAllLayers(true)');
  const zone = app.slice(i - 120, i + 330);
  assert.ok(!zone.includes('aria-pressed'));
});
