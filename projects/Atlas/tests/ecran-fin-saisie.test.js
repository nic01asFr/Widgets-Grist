import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');

test("a l'ecran de fin d'une saisie, le bandeau perime part et la feuille se replie", () => {
  const debut = app.indexOf('function apresEnvoiFicheSaisie()');
  assert.ok(debut > 0);
  const corps = app.slice(debut, app.indexOf('function fermerFicheMobile()', debut));
  assert.ok(corps.includes("$('saisie-rappel')?.remove()"));
  assert.ok(corps.includes("poserFiche('compacte')"));
});

test("le pont de creation d'objet branche cet ecran de fin sur l'envoi du moteur", () => {
  const i = app.indexOf('pontCreation.surEnvoi = () => apresEnvoiFicheSaisie();');
  assert.ok(i > 0);
  assert.ok(app.slice(i, i + 200).includes('window.FormEngine.mount(bloc, formDef, pontCreation)'));
});
