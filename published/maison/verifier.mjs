#!/usr/bin/env node
// Vérifie mécaniquement les planchers du design system maison dans un dossier ou un fichier.
// Usage : node scripts/verifier.mjs <chemin>... [--ignorer <motif>]...
// Sort 1 et liste chaque écart (fichier:ligne : règle) s'il y en a, 0 sinon.
//
// Règles :
//   couleur-en-dur   une couleur #hex, rgb() ou hsl() écrite dans une propriété, hors repli de var(--x, #...)
//                    et hors définition de variable (--nom: #...), qui est la façon de poser un jeton
//   texte-sous-14px  font-size inférieur à 14 px (px ou rem, base 16)
//   emoji            un emoji dans l'interface ou le texte
//   boite-native     confirm() / alert() / prompt() : utiliser m-dialogue ou la confirmation de l'hôte
// Une ligne qui porte « ds-permis » (en commentaire) est ignorée : à réserver aux cas justifiés.

import { readFileSync, statSync, readdirSync } from 'node:fs';
import { join, extname, relative } from 'node:path';

const EXTENSIONS = new Set(['.css', '.html', '.htm', '.js', '.mjs', '.jsx', '.ts', '.tsx', '.vue', '.svelte']);
const DOSSIERS_IGNORES = new Set(['node_modules', '.git', 'dist', 'build', 'vendor', '.venv', 'venv', '__pycache__']);
const EMOJI = /\p{Extended_Pictographic}/u;
const COULEUR = /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|\brgba?\(\s*\d|\bhsla?\(\s*\d/g;
const TAILLE = /font-size\s*:\s*([\d.]+)(px|rem)\b/g;
const BOITE = /(?<![\w.$])(?:window\.)?(confirm|alert|prompt)\s*\(\s*[^)\s]/;

export function verifierTexte(texte, nom = '') {
  const ecarts = [];
  const lignes = texte.split('\n');
  const estCss = /\.css$/.test(nom);
  lignes.forEach((ligne, i) => {
    if (ligne.includes('ds-permis')) return;
    const n = i + 1;
    // Couleurs : on retire les replis de var() et les définitions de variables avant de chercher.
    let reste = ligne;
    for (let k = 0; k < 4; k++) reste = reste.replace(/var\(\s*--[\w-]+\s*,[^()]*(\([^()]*\))?[^()]*\)/g, 'var()');
    reste = reste.replace(/--[\w-]+\s*:\s*[^;{}]*/g, '');
    // Un dièse dans une adresse ou un sélecteur d'identifiant n'est pas une couleur.
    reste = reste.replace(/(href|src|url)\s*=?\s*\(?["'][^"']*["']/g, '').replace(/url\([^)]*\)/g, '');
    if (!estCss) {
      // Hors CSS, on ne regarde que ce qui ressemble à du style : propriété CSS ou attribut de couleur.
      const style = /(color|background|border|fill|stroke|outline|shadow|style)\s*[:=]/i.test(reste);
      if (!style) reste = '';
    }
    const couleurs = reste.match(COULEUR);
    if (couleurs) ecarts.push({ n, regle: 'couleur-en-dur', detail: couleurs.join(' ') });
    for (const [, v, u] of ligne.matchAll(TAILLE)) {
      const px = parseFloat(v) * (u === 'rem' ? 16 : 1);
      if (px > 0 && px < 14) ecarts.push({ n, regle: 'texte-sous-14px', detail: `font-size:${v}${u}` });
    }
    if (EMOJI.test(ligne)) ecarts.push({ n, regle: 'emoji', detail: ligne.match(EMOJI)[0] });
    if (!estCss && BOITE.test(ligne)) ecarts.push({ n, regle: 'boite-native', detail: ligne.match(BOITE)[1] + '()' });
  });
  return ecarts;
}

function* fichiers(chemin, ignorer) {
  const st = statSync(chemin);
  if (st.isFile()) { if (EXTENSIONS.has(extname(chemin))) yield chemin; return; }
  for (const e of readdirSync(chemin, { withFileTypes: true })) {
    if (e.name.startsWith('.') || DOSSIERS_IGNORES.has(e.name)) continue;
    const p = join(chemin, e.name);
    if (ignorer.some(m => p.includes(m))) continue;
    if (e.isDirectory()) yield* fichiers(p, ignorer);
    else if (EXTENSIONS.has(extname(e.name))) yield p;
  }
}

export function verifierChemins(chemins, ignorer = []) {
  const tout = [];
  for (const c of chemins) for (const f of fichiers(c, ignorer)) {
    for (const e of verifierTexte(readFileSync(f, 'utf8'), f)) tout.push({ fichier: f, ...e });
  }
  return tout;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2), chemins = [], ignorer = [];
  for (let i = 0; i < args.length; i++) args[i] === '--ignorer' ? ignorer.push(args[++i]) : chemins.push(args[i]);
  if (!chemins.length) { console.error('Usage : node scripts/verifier.mjs <chemin>... [--ignorer <motif>]'); process.exit(2); }
  const ecarts = verifierChemins(chemins, ignorer);
  for (const e of ecarts) console.log(`${relative(process.cwd(), e.fichier)}:${e.n} : ${e.regle} (${e.detail})`);
  console.log(ecarts.length ? `${ecarts.length} écart(s).` : 'Aucun écart.');
  process.exit(ecarts.length ? 1 : 0);
}
