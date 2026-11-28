import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');

function corps(signature) {
  const d = app.indexOf(signature);
  assert.ok(d > 0, signature);
  return app.slice(d, app.indexOf('\n}\n', d));
}

// 4a : ce que l'application garde apres une ecriture reussie, et qui pourrait etre rejoue.
for (const f of ['async function apresCreationObjet(', 'async function apresCreationLiee(']) {
  test(`${f.trim()} ne garde ni la saisie, ni sa forme tracee, ni le mode de creation`, () => {
    const c = corps(f);
    assert.ok(c.includes('arreterTrace(_saisieObjet);'), 'forme en cours de trace');
    assert.ok(c.includes('_saisieObjet = null;'), 'saisie (point pose, cellules, jeton)');
    assert.ok(c.includes('effacerSaisie();'), 'point dessine sur la carte');
    assert.ok(c.includes("document.body.classList.remove('mode-creation');"), 'mode de creation');
    assert.ok(c.includes("map.getCanvas().style.cursor = '';"), 'curseur de pose');
  });
}

test("une nouvelle saisie ne reprend rien de la precedente : geometrie vide, cellules vides, jeton neuf", () => {
  const d = app.indexOf('nouvelObjet(layerId, {');
  const c = app.slice(d, d + 1600);
  assert.ok(c.includes('geometrie: null, creation: { cellules: null }'));
  assert.ok(c.includes('jeton: String(Date.now())'));
  assert.ok(c.includes('_derniereCreation = null;'));
});

test("le pont d'une ligne liee ne retient la derniere saisie qu'apres l'ecriture reussie", () => {
  const c = corps('async function apresCreationLiee(');
  assert.ok(c.indexOf('retenirSaisie(formulaire, data)') < c.indexOf('_saisieObjet = null;'));
});
