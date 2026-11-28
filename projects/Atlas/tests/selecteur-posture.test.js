import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIBELLES } from '../lib/posture.js';
import { POSTURES_PUBLIQUES } from '../lib/vocabulaire.js';

const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');

test('les libelles de posture sont les mots publics du vocabulaire, noms internes inchanges', () => {
  assert.deepEqual(Object.keys(LIBELLES), ['preparer', 'exploiter', 'lecture']);
  for (const p of Object.keys(LIBELLES)) assert.equal(LIBELLES[p].nom, POSTURES_PUBLIQUES[p]);
  assert.deepEqual(Object.values(LIBELLES).map((l) => l.nom), ['Modifier', 'Relever', 'Consulter']);
});

test("le menu principal offre le choix de posture dans toutes les postures, pas seulement en lecture", () => {
  assert.ok(app.includes('const bascule = peutChangerDePosture();'));
  assert.ok(!app.includes('const bascule = CONFIG.viewMode && peutChangerDePosture();'));
});

test("un seul chemin : l'en-tete, la carte et le menu ouvrent le meme choix", () => {
  assert.ok(app.includes("$('btn-posture')?.addEventListener('click', (e) => basculerLectureEditionSession(e.currentTarget));"));
  assert.ok(app.includes("action: () => basculerLectureEditionSession(null)"));
});
