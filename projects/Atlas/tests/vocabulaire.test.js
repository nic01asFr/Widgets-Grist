import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TERMES, POSTURES_PUBLIQUES, ecartsDeVocabulaire } from '../lib/vocabulaire.js';
import { LIBELLES, raisonAucunFormulairePropose } from '../lib/posture.js';
import { pourLeDoigt } from '../lib/feuille-mobile.js';

const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');

function bloc(nom) {
  const d = app.indexOf(`const ${nom} = {`);
  assert.ok(d > 0, `${nom} introuvable`);
  return app.slice(d, app.indexOf('\n};', d));
}

test('le detecteur voit « cliquez », le tutoiement et les termes ecartes', () => {
  assert.equal(ecartsDeVocabulaire('Touchez la carte.').length, 0);
  assert.ok(ecartsDeVocabulaire('Cliquez ici').length > 0);
  assert.ok(ecartsDeVocabulaire('Tu peux choisir').length > 0);
  assert.ok(ecartsDeVocabulaire('Une entité de la couche').length > 0);
});

test('les textes affiches sur telephone respectent le vocabulaire', () => {
  const textes = [
    bloc('CONSIGNES_SAISIE_DOIGT'), bloc('CONSIGNES_MODIFICATION_DOIGT'),
    raisonAucunFormulairePropose(true), pourLeDoigt('Cliquez sur la carte', true),
    ...Object.values(LIBELLES).flatMap((l) => [l.nom, l.aide, l.badge]),
  ];
  for (const t of textes) assert.deepEqual(ecartsDeVocabulaire(t), [], t);
});

test('un seul terme par notion, et trois mots publics de posture distincts', () => {
  assert.equal(TERMES.relever, 'Relever');
  assert.equal(new Set(Object.values(POSTURES_PUBLIQUES)).size, 3);
  assert.deepEqual(Object.keys(POSTURES_PUBLIQUES), ['preparer', 'exploiter', 'lecture']);
});

test("l'invite d'une scene sans nom dit « scène »", () => {
  assert.ok(app.includes("v || 'Nouvelle scène'"));
});
