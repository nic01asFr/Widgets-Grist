#!/usr/bin/env node
/**
 * Assemble le lecteur .grist en un seul fichier : projects/lecteur_grist/src/ → published/lecteur/index.html.
 *
 * Le fichier produit n'est pas versionné (environ 12 Mo) : la publication le construit.
 *
 *   node scripts/build-lecteur.js                 écrit published/lecteur/index.html
 *   node scripts/build-lecteur.js chemin.html     écrit ailleurs
 *
 * Trois marques dans les sources : @@inclure fichier@@ (ligne seule), @@fichier nom@@ (ligne seule, un binaire
 * compressé de src/assets), @@police nom@@ et @@exemple@@ (en cours de ligne).
 */
'use strict';
const fs = require('fs');
const path = require('path');

const RACINE = path.join(__dirname, '..');
const SRC = path.join(RACINE, 'projects', 'lecteur_grist', 'src');
const POLICES = path.join(RACINE, 'site', 'maison');
const SORTIE = path.join(RACINE, 'published', 'lecteur', 'index.html');

const lire = (f) => fs.readFileSync(f, 'utf8');
const base64 = (f) => fs.readFileSync(f).toString('base64');
const sansFinDeLigne = (t) => (t.endsWith('\n') ? t.slice(0, -1) : t);

function assembler() {
  let html = lire(path.join(SRC, 'page.html'))
    .replace(/^@@inclure (\S+)@@$/gm, (_, f) => sansFinDeLigne(lire(path.join(SRC, f))))
    .replace(/^@@fichier ([a-z]+)@@$/gm, (_, nom) => `<script type="text/plain" id="asset-${nom}">${base64(path.join(SRC, 'assets', `${nom}.gz`))}</script>`);
  html = html
    .replace(/@@police ([\w.-]+)@@/g, (_, f) => `data:font/woff2;base64,${base64(path.join(POLICES, f))}`)
    .replace('"@@exemple@@"', () => `"${base64(path.join(SRC, 'exemple', 'taskflow.grist'))}"`);
  const reste = html.match(/^@@(inclure|fichier) .*@@$/m);
  if (reste) throw new Error(`marque non remplacée : ${reste[0]}`);
  return html;
}

if (require.main === module) {
  const sortie = process.argv[2] ? path.resolve(process.argv[2]) : SORTIE;
  fs.mkdirSync(path.dirname(sortie), { recursive: true });
  const html = assembler();
  fs.writeFileSync(sortie, html);
  console.log(`Lecteur — ${(Buffer.byteLength(html) / 1048576).toFixed(1)} Mo : ${path.relative(RACINE, sortie)}`);
}

module.exports = { assembler };
