import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index_v7.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');

test('« Supprimer la couche » demande une confirmation avant d\'agir', () => {
  const i = app.indexOf('async deleteLayer(id, e) {');
  assert.ok(i > 0);
  const corps = app.slice(i, i + 1000);
  // Une couche PostgreSQL « en direct » se RETIRE de la carte (la table n'est pas touchée) : sa confirmation le dit autrement.
  assert.ok(corps.includes('confirmerDialogue(l._pgLive'));
  assert.ok(corps.includes("titre: 'Retirer la couche de la carte ?'") && corps.includes("titre: 'Supprimer la couche ?'"));
  assert.match(corps, /danger: true \}\)\)\) return;\s*removeLayerGfx\(l\);/);
});

test('l\'action destructive est séparée des autres et haute au doigt', () => {
  assert.match(html, /\.menu-couche-item \+ \.menu-couche-item\.danger \{[^}]*border-top: 1px solid var\(--hairline\)/);
  assert.match(html, /@media \(pointer: coarse\) \{ \.menu-couche-item \{ min-height: 48px; \} \}/);
});
