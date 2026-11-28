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

import { adapterFinModification } from '../lib/saisie-objet.js';

function fauxModif({ message = 'Merci, votre réponse a bien été envoyée.' } = {}) {
  const titre = { textContent: 'Votre réponse est enregistrée' };
  const msg = { textContent: message, retire: false, remove() { this.retire = true; } };
  const entete = { retire: false, remove() { this.retire = true; } };
  const quand = { textContent: 'Reçue le 28 novembre 2026 à 23 h 01.' };
  const table = { '.fr-form__success-titre': titre, '.fr-alert--success p': msg, '.fr-form__success-form': entete, '.fr-form__success-quand': quand };
  return { titre, msg, entete, quand, racine: { querySelector: (q) => table[q] || null } };
}

test('la correction d’un objet dit ce qui s’est passé, au lieu des mots d’un questionnaire', () => {
  const f = fauxModif();
  const fait = adapterFinModification(f.racine, { quand: new Date(2026, 10, 28, 23, 1) });
  assert.deepEqual(fait, { titre: true, message: true, entete: true, heure: true });
  assert.equal(f.titre.textContent, 'Modifications enregistrées');
  // L'en-tête de la fiche dit déjà l'objet et la couche : la phrase par défaut du moteur part, sans les répéter.
  assert.equal(f.msg.retire, true);
  assert.equal(f.entete.retire, true);
  assert.equal(f.quand.textContent, 'Enregistré à 23 h 01.');
});

test('le message écrit par l’auteur du formulaire reste', () => {
  const f = fauxModif({ message: 'Merci pour votre contribution !' });
  adapterFinModification(f.racine, { quand: new Date(2026, 10, 28, 9, 5) });
  assert.equal(f.msg.retire, false);
  assert.equal(f.msg.textContent, 'Merci pour votre contribution !');
  assert.equal(f.quand.textContent, 'Enregistré à 9 h 05.');
});

test('sans écran de fin dans le conteneur, rien n’est touché', () => {
  assert.deepEqual(adapterFinModification({ querySelector: () => null }), { titre: false, message: false, entete: false, heure: false });
  assert.deepEqual(adapterFinModification(null), { titre: false, message: false, entete: false, heure: false });
});

import { readFileSync } from 'node:fs';
test('la fiche d’un objet corrigé branche l’écran de fin retouché et ses deux gestes', () => {
  const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');
  assert.match(app, /if \(formulaire\.surLaCouche\) pont\.surEnvoi = \(\{ enfile \} = \{\}\) => finCorrectionObjet\(hote, layer, props, \{ enfile \}\);/);
  assert.match(app, /window\.FormEngine\.mount\(bloc, formDef, pont\);/);
  const i = app.indexOf('function finCorrectionObjet(');
  const corps = app.slice(i, app.indexOf('\n}\n', i));
  assert.match(corps, /adapterFinModification\(hote\);/);
  assert.ok(corps.includes('data-fin="encore"') && corps.includes('data-fin="fermer"'));
});

test('l’écran de fin a son style : bloc neutre, carte verte avec pastille de validation, titre en encre, détail lisible', () => {
  const css = readFileSync(new URL('../lib/formulaire-atlas.css', import.meta.url), 'utf8');
  assert.match(css, /#insp-body \.fr-form__success \{[^}]*background: none;[^}]*color: var\(--ink\);/s);
  assert.match(css, /#insp-body \.fr-form__success \.fr-alert--success::before \{\s*content: '\\2713';/);
  assert.match(css, /\.fr-form__success-titre \{[^}]*color: var\(--ink\);/s);
  // L'ancienne règle teintait tout le bloc en vert, texte compris : plus de `.fr-form__success` dans la règle verte d'origine.
  assert.ok(!/#insp-body \.fr-alert--success,\s*#insp-body \.fr-form__success \{/.test(css));
  const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');
  assert.ok(app.includes('class="btn btn-dark" data-fin="encore"'), 'le premier geste est mis en avant');
});

test('créer un objet en exploitation : la fiche écrit selon la même règle que celle qui l’a ouverte', () => {
  const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');
  assert.match(app, /peutEcrire: \(\) => creationPossible\(layer, contexteCreation\(layer\)\)\.ok,\n\s*signaler: \(msg, ok\) => showToast\(msg, ok \? 'success' : 'error'\),\n\s*apresEcriture: \(rowId\) => \{ apresCreationObjet\(layer, rowId\); \},/);
  const i = app.indexOf('async enregistrerSaisieObjet()');
  assert.ok(app.slice(i, i + 700).includes('creationPossible(layer, contexteCreation(layer)).ok'), 'le repli sans moteur suit la même règle');
});

test('le menu principal de l’application est un panneau ancré sous l’en-tête (maquette « toutes tailles »), avec sa croix', () => {
  const hote = readFileSync(new URL('../lib/hote-ui.js', import.meta.url), 'utf8');
  assert.match(hote, /\.hote\.hote-panneau \.hote-boite \{ position: absolute; top: var\(--header-h, 52px\); right: 0; width: min\(320px, 100%\);/);
  assert.match(hote, /voile\.className = 'hote hote-panneau';/);
  assert.match(hote, /<h2>Menu principal<\/h2><button type="button" class="hote-fermer" id="m-x" aria-label="Fermer le menu">\$\{IC\.fermer\}/);
  assert.match(hote, /boite\.querySelector\('#m-x'\)\.onclick = fermer;/);
  assert.match(hote, /if \(ev\.target === voile\) fermer\(\);/);
  assert.match(hote, /\.hote-fermer \{ width: 44px; height: 44px;/);
});
