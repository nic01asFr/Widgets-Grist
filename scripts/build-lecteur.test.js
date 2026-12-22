'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const zlib = require('node:zlib');
const { assembler } = require('./build-lecteur.js');

const html = assembler();

test('le lecteur s’assemble sans marque restante', () => {
  assert.doesNotMatch(html, /@@(inclure|fichier|police|exemple)/);
});

test('chaque script du lecteur se compile', () => {
  const scripts = [...html.matchAll(/^<script( id="[^"]*")?>\n([\s\S]*?)\n<\/script>$/gm)];
  assert.ok(scripts.length >= 4, `${scripts.length} scripts trouvés`);
  for (const s of scripts) new vm.Script(s[2]);
});

test('le moteur de formules embarqué se décompresse', () => {
  const b64 = html.match(/id="asset-gristcalc">([A-Za-z0-9+/=]+)</)[1];
  assert.match(zlib.gunzipSync(Buffer.from(b64, 'base64')).toString('utf8'), /moteur de formules/i);
});

test('aucune référence à une application dédiée', () => {
  assert.doesNotMatch(html.replace(/[A-Za-z0-9+/=]{2000,}/g, ''), /surfac2e|SURFAC²E|CRESO/i);
});
