import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');

test('le retour d’Android ferme le menu principal avant tout le reste', () => {
  const i = app.indexOf('function fermablesRetour()');
  const corps = app.slice(i, app.indexOf('\n}\n', i));
  const iMenu = corps.indexOf("id: 'menu-principal'");
  assert.ok(iMenu > 0, 'le menu principal est une couche fermable');
  assert.ok(iMenu < corps.indexOf("id: 'menu-posture'"), 'il est au-dessus des autres menus');
  assert.match(corps, /document\.querySelector\('\.hote\.hote-panneau'\)/);
  assert.match(corps, /#m-x'\)\?\.click\(\)/);
});

test('le menu principal dit le nom que l’en-tête affiche', () => {
  assert.match(app, /scene: \{ nom: STATE\.projectName \|\| \$\('project-name'\)\?\.textContent\?\.trim\(\) \|\| 'Scène en cours' \}/);
});

test('le menu principal donne le mode en trois boutons (maquette « Depuis la carte »), sans ligne « Revenir à la carte »', () => {
  const hote = readFileSync(new URL('../lib/hote-ui.js', import.meta.url), 'utf8');
  assert.match(hote, /<div class="hote-etiquette">Mode<\/div><div class="hote-seg" role="group" aria-label="Mode">/);
  assert.match(hote, /edition\.choisir\(b\.dataset\.posture\)/);
  assert.ok(!hote.includes('id="m-fermer"'), 'la croix ferme le menu');
  assert.match(hote, /<span>Toutes les scènes\$\{modifie/);
  assert.match(hote, /!\(scene\?\.nom && s\.nom === scene\.nom\)/);
  assert.match(app, /postures: POSTURES\.map\(\(p\) => \(\{ id: p, nom: LIBELLES\[p\]\.nom, offerte: posturesDisponibles\(\)\.includes\(p\), courante: p === postureDepuis\(CONFIG\) \}\)\)/);
  assert.match(app, /choisir: \(p\) => \{ appliquerPosture\(p, \{ memoriser: true \}\)/);
});

test('l’accueil des scènes : trois onglets en barre du bas, deux colonnes dès 601 px, compte avec clé masquée et déconnexion', async () => {
  const { readFileSync } = await import('node:fs');
  const hote = readFileSync(new URL('../lib/hote-ui.js', import.meta.url), 'utf8');
  for (const o of ['scenes', 'appareil', 'compte']) assert.ok(hote.includes(`['${o}',`) || hote.includes(`id="p-${o}"`), o);
  assert.ok(hote.includes('class="hote-tabbar"') && hote.includes('@media (min-width: 601px)') && hote.includes('id="h-apercu"'));
  assert.match(hote, /'••••••••' \+ echapper\(String\(config\.jeton\)\.slice\(-4\)\)/);
  assert.ok(hote.includes('id="h-deco"') && hote.includes('id="h-changer2"'));
  assert.ok(hote.includes('atlas_posture|${scene.id}'), 'le mode choisi est retenu à la clé que l’application relit');
});

test('les scènes récentes ne masquent pas un autre document de même titre, et la présentation du récit referme la feuille', async () => {
  const { readFileSync } = await import('node:fs');
  const hote = readFileSync(new URL('../lib/hote-ui.js', import.meta.url), 'utf8');
  assert.match(hote, /\(courante \|\| !\(scene\?\.nom && s\.nom === scene\.nom\)\)/);
  const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');
  const i = app.indexOf('function enterStoryPresentation(');
  assert.ok(app.slice(i, i + 1600).includes('closeModulePanel();'));
});
