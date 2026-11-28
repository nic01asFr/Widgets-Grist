import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { origineGrist } from '../lib/charte/origine-grist.js';

const src = readFileSync(new URL('../lib/hote-ui.js', import.meta.url), 'utf8');

test("l'accueil n'a plus de repli creme ni terre cuite : il suit la charte d'origine de la carte", async () => {
  const { cssSuivantOrigine } = await import('../lib/hote-ui.js');
  const v = origineGrist().variables;
  const css = cssSuivantOrigine('.a { background: var(--bg, #F4EFE3); color: var(--accent, #C44536); border: 1px solid var(--accent2, #2E4E54); font-family: var(--serif, Georgia, serif); }', v);
  assert.ok(css.includes(`var(--bg, ${v['--bg']})`));
  assert.ok(css.includes(`var(--accent, ${v['--accent']})`));
  assert.ok(css.includes('var(--accent2, #2E4E54)'), "un jeton inconnu de l'origine garde son repli");
  assert.ok(!/F4EFE3|C44536/i.test(css));
});

test("le CSS de l'accueil passe par cette chaine, aux trois endroits ou il est pose", () => {
  assert.equal(src.split('style.textContent = CSS;').length - 1, 3);
  assert.ok(src.includes('const CSS = cssSuivantOrigine(CSS_BRUT'));
});
