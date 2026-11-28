import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index_v7.html', import.meta.url), 'utf8');

test("l'action destructive d'une couche prend le jeton rouge --danger, pas la couleur d'accent du thème", () => {
  assert.match(html, /--danger: #[0-9a-f]{6};/i);
  assert.ok(html.includes('.menu-couche-item.danger { color: var(--danger'));
  assert.ok(!html.includes('.menu-couche-item.danger { color: var(--accent)'));
});
