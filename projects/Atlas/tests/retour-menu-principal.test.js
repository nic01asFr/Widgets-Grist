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
