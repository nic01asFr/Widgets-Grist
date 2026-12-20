#!/usr/bin/env node
/**
 * L'accueil de la vitrine (published/index.html et published/en/) : contenu dans site/vitrine.json, mise en page
 * par le moteur commun des vitrines de nic01asFr (site/maison/, copie à l'identique du dossier ds/ du hub : ne pas
 * modifier sur place). Les pages de chaque widget (published/w/) restent produites par scripts/generate-vitrine.js,
 * qui réécrit ensuite llms.txt et sitemap.xml pour y lister les widgets.
 *
 * Le dossier published/ porte les widgets eux-mêmes : il n'est jamais vidé. Le moteur n'y écrit que index.html, en/,
 * llms.txt, sitemap.xml, apercu.json, og.png, maison/ et assets/.
 * Usage : node site/generate.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { construire } from './maison/vitrine.mjs';

const site = path.dirname(fileURLToPath(import.meta.url));
const sortie = path.join(site, '..', 'published');
const r = construire({ site, sortie, nettoyer: false });

// Le code de propriété de la console de recherche, posé sur la page d'accueil (published/verification.json).
const verif = path.join(sortie, 'verification.json');
if (fs.existsSync(verif)) {
  const code = JSON.parse(fs.readFileSync(verif, 'utf8')).google;
  const f = path.join(sortie, 'index.html');
  if (code) fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('<meta charset="utf-8">', `<meta charset="utf-8"><meta name="google-site-verification" content="${code}">`));
}
console.log(`[vitrine] ${r.fichiers.length} fichiers écrits dans published/`);
if (r.manque.length) console.log(`[vitrine] emplacements attendus absents : ${r.manque.join(', ')}`);
