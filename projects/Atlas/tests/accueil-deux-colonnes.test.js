import test from 'node:test';
import assert from 'node:assert/strict';
import { filtrerScenes, FILTRES_LARGES, lirePrefsListe } from '../lib/hote.js';
import { libererScenePreparee, modificationsEnAttente, ETATS } from '../lib/hors-ligne.js';

const scenes = [
  { id: 'a', nom: 'A', acces: 'owners' }, { id: 'b', nom: 'B', acces: 'editors' }, { id: 'c', nom: 'C', acces: 'viewers' },
];

test('les filtres larges : Modifiables = propriétaire ou éditeur, Lecture = lecteur', () => {
  assert.deepEqual(FILTRES_LARGES.map((f) => f.id), ['tous', 'modifiables', 'lecture', 'hors-ligne']);
  assert.deepEqual(filtrerScenes(scenes, { acces: 'modifiables' }).map((s) => s.id), ['a', 'b']);
  assert.deepEqual(filtrerScenes(scenes, { acces: 'lecture' }).map((s) => s.id), ['c']);
  const st = { getItem: () => JSON.stringify({ tri: 'recent', acces: 'modifiables' }) };
  assert.equal(lirePrefsListe(st).acces, 'modifiables');
});

function faux(donnees) {
  const supprimes = [];
  return { supprimes, list: async (t) => donnees[t] || [], delete: async (t, k) => { supprimes.push(`${t}:${k}`); } };
}

test('libérer une scène préparée sans client efface ses tables, ses photos et son marqueur', async () => {
  const st = faux({});
  const etat = { doc: 'https://g.fr|d1', tables: [{ nom: 'T1' }], photos: { ids: [7] } };
  assert.equal(await libererScenePreparee(st, etat), true);
  assert.deepEqual(st.supprimes, ['cache:https://g.fr|d1|table:T1', 'cache:https://g.fr|d1|tables', 'divers:pjreel:https://g.fr|d1|7', 'divers:pret:https://g.fr|d1']);
  assert.equal(await libererScenePreparee(st, null), false);
});

test('les modifications en attente se comptent par instance, toutes scènes confondues', async () => {
  const st = faux({ file: [
    { doc: 'https://g.fr|d1', etat: ETATS.EN_ATTENTE }, { doc: 'https://g.fr|d2', etat: ETATS.EN_COURS },
    { doc: 'https://g.fr|d2', etat: ETATS.REFUSEE }, { doc: 'https://autre.fr|d9', etat: ETATS.EN_ATTENTE },
  ] });
  assert.equal(await modificationsEnAttente(st, 'https://g.fr'), 2);
  assert.equal(await modificationsEnAttente({ list: async () => { throw new Error('x'); } }, 'https://g.fr'), 0);
});
