import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index_v7.html', import.meta.url), 'utf8');

test("la pile du bas est definie une fois, sur le cadre de la carte ou --bande-attrib est mesuree", () => {
  assert.match(html, /body\.mobile-layout \.map-frame \{ --pile-bas: calc\(var\(--pile-socle\) \+ 10px \+ var\(--bande-attrib\) \+ 10px\); \}/);
  assert.match(html, /body\.mobile-layout \{ --pile-socle: calc\(64px/);
  assert.match(html, /body\.view-mode\.mobile-layout \{ --pile-socle: calc\(12px/);
});

test("la legende et la bulle du recit lisent --pile-bas : plus de somme recopiee qui oublierait l'attribution", () => {
  assert.equal((html.match(/calc\((?:64|12)px \+ env\(safe-area-inset-bottom, 0px\) \+ 10px \+ var\(--bande-attrib\)/g) || []).length, 0);
  assert.match(html, /body\.mobile-layout \.legend \{ bottom: var\(--pile-bas\);/);
  assert.match(html, /body\.mobile-layout #story-present \{\s*bottom: var\(--pile-bas\);/);
});
