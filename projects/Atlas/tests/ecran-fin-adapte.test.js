import test from 'node:test';
import assert from 'node:assert/strict';
import { adapterEcranDeFin } from '../lib/saisie-objet.js';

function faux() {
  const t = { textContent: 'Votre réponse est enregistrée' };
  const s = { retire: false, remove() { this.retire = true; } };
  return { t, s, racine: { querySelector: (q) => (q === '.fr-form__success-titre' ? t : q === '.fr-form__success-suite' ? s : null) } };
}

test("l'ecran de fin dit « Objet créé » et n'offre plus « Remplir une autre réponse »", () => {
  const { t, s, racine } = faux();
  assert.deepEqual(adapterEcranDeFin(racine), { titre: true, bouton: true });
  assert.equal(t.textContent, 'Objet créé');
  assert.equal(s.retire, true);
});

test("sans ecran de fin dans le conteneur (la saisie suivante est deja montee), rien n'est touche", () => {
  assert.deepEqual(adapterEcranDeFin({ querySelector: () => null }), { titre: false, bouton: false });
  assert.deepEqual(adapterEcranDeFin(null), { titre: false, bouton: false });
});
