import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index_v7.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');

test("l'etat « propre » dit « Enregistré à hh:mm » ; sur telephone le picto seul, le texte se lit au toucher", () => {
  assert.ok(app.includes("propre: 'Enregistré' + heure"));
  assert.ok(!/\.enreg-etat\[data-etat="propre"\] \.enreg-lib \{ display: none; \}/.test(html));
  assert.ok(html.includes('body.mobile-layout .enreg-etat .enreg-lib { display: none; }'));
  assert.ok(app.includes("class=\"enreg-etat-ligne\""), 'le panneau d’enregistrement redit l’état');
});

test("le nom de la scene prend la place disponible au lieu d'un plafond fixe de 8 rem", () => {
  assert.ok(!html.includes('body.mobile-layout .brand-project { max-width: 8rem;'));
  assert.match(html, /body\.mobile-layout \.brand-project \{ flex: 1 1 auto; min-width: 4rem;/);
});
