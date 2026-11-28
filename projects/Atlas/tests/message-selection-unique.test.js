import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');

test("toucher un objet ne lance pas en plus le message « Mode sélection »", () => {
  assert.ok(app.includes("if (idx == null) showToast(`Mode sélection : ${layer?.name || ''}`, 'info');"));
});
