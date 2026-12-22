#!/usr/bin/env node
/**
 * Compose les vignettes des widgets à partir de leurs vues.
 *
 *   node scripts/composer-apercus.mjs            # toutes
 *   node scripts/composer-apercus.mjs taskflow   # une seule
 *
 * Source : site/apercus.json. Pour chaque widget, published/w/<widget>/vignette.jpg : la carte de
 * l'accueil et l'image de partage (og:image). Sans légende : réduite à la taille d'une carte, une
 * légende dans l'image n'était plus qu'une tache, et elle aurait demandé une image par langue ; les
 * légendes sont écrites sur la page, sous l'aperçu. Puis site/assets/widgets.jpg, la vue principale
 * des cinq légendée de leur nom (assez grand pour être lu), en tête de l'accueil et sur la fiche du hub.
 *
 * Deux formes :
 *  - « principale » : la vue principale à gauche, deux vues secondaires à droite ;
 *  - « mosaique »   : toutes les vues, les deux premières en grand (TaskFlow : une suite de vues).
 * Avec « vignette: seule », la vignette montre la seule vue principale, sans marge (le lecteur : son écran d'accueil).
 *
 * La composition est une page HTML dans le design system maison (mêmes jetons, mêmes polices que
 * la vitrine), rendue par Playwright. Playwright n'est pas une dépendance du dépôt : ce script se
 * lance à la main, quand une vue change, et ses sorties sont versionnées.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIE = path.join(RACINE, 'published');
const SPEC = JSON.parse(fs.readFileSync(path.join(RACINE, 'site', 'apercus.json'), 'utf8'));
const LARGEUR = 1800;
const HAUTEUR = 945; // 1,9:1, le format des images de partage
const ORDRE = ['atlas', 'taskflow', 'grist_forms', 'qgis2grist', 'artefactory'];

function playwright() {
  const req = createRequire(import.meta.url);
  try { return req('playwright'); } catch { /* pas dans le dépôt */ }
  try { return req(path.join(execSync('npm root -g').toString().trim(), 'playwright')); } catch { /* ni en global */ }
  console.error('Playwright introuvable : npm i -g playwright && npx playwright install chromium');
  process.exit(1);
}

const echapper = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const url = (f) => pathToFileURL(f).href;

const STYLE = `
* { box-sizing: border-box; margin: 0; }
html, body { width: ${LARGEUR}px; height: ${HAUTEUR}px; overflow: hidden; }
body { background: var(--kit-fond); font-family: 'Atkinson Hyperlegible', system-ui, sans-serif; }
.cadre { position: absolute; inset: 40px; display: grid; gap: 24px; }
.principale { grid-template-columns: 1.75fr 1fr; grid-template-rows: 1fr 1fr; }
.principale > :first-child { grid-row: 1 / 3; }
.mosaique { grid-template-columns: repeat(10, 1fr); grid-template-rows: 1.5fr 1fr; }
.mosaique > :nth-child(-n + 2) { grid-column: span 5; }
.mosaique > :nth-child(n + 3) { grid-column: span 2; }
.cinq { grid-template-columns: repeat(6, 1fr); grid-template-rows: 1fr 1fr; }
.cinq > :nth-child(-n + 2) { grid-column: span 3; }
.cinq > :nth-child(n + 3) { grid-column: span 2; }
figure { position: relative; overflow: hidden; min-width: 0; min-height: 0; background: var(--kit-surface);
  border: 1px solid var(--kit-bord); border-radius: var(--rayon-grand); box-shadow: 0 6px 24px color-mix(in srgb, var(--kit-texte) 12%, transparent); }
figure > img { width: 100%; height: 100%; object-fit: cover; display: block; }
figure.portrait { background: var(--kit-accent-fond); display: flex; align-items: center; justify-content: center; padding: 20px; }
figure.portrait > img { width: auto; height: 100%; object-fit: contain; border-radius: var(--rayon-grand); border: 1px solid var(--kit-bord);
  box-shadow: 0 6px 18px color-mix(in srgb, var(--kit-texte) 18%, transparent); }
figcaption { position: absolute; left: 14px; bottom: 14px; max-width: calc(100% - 28px); background: var(--kit-surface); color: var(--kit-texte);
  border: 1px solid var(--kit-bord); border-radius: var(--rayon-pastille); padding: 6px 16px; font-weight: 700; font-size: 28px; line-height: 1.25;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mosaique > :nth-child(n + 3) figcaption, .cinq > :nth-child(n + 3) figcaption { font-size: 24px; left: 10px; bottom: 10px; padding: 4px 12px; }
.seule { inset: 0; grid-template: 1fr / 1fr; }
.seule > figure { border: 0; border-radius: 0; box-shadow: none; }
`;

function page(classe, tuiles) {
  const maison = path.join(PUBLIE, 'maison');
  return `<!DOCTYPE html><html lang="fr" data-pack="maison" data-mode="clair"><head><meta charset="utf-8">
<link rel="stylesheet" href="${url(path.join(maison, 'maison.css'))}"><link rel="stylesheet" href="${url(path.join(maison, 'hote.css'))}">
<style>${STYLE}</style></head><body><div class="cadre ${classe}">
${tuiles.map((t) => `<figure class="${t.portrait ? 'portrait' : ''}"><img src="${url(t.fichier)}" style="object-position:${t.cadrage || '50% 50%'}" alt="">${t.legende ? `<figcaption>${echapper(t.legende)}</figcaption>` : ''}</figure>`).join('\n')}
</div></body></html>`;
}

async function rendre(navigateur, html, sortie) {
  const tmp = path.join(os.tmpdir(), `apercu-${process.pid}-${Math.random().toString(36).slice(2)}.html`);
  fs.writeFileSync(tmp, html);
  const p = await navigateur.newPage({ viewport: { width: LARGEUR, height: HAUTEUR }, deviceScaleFactor: 1 });
  await p.goto(url(tmp));
  await p.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); });
  const casses = await p.evaluate(() => [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src));
  if (casses.length) throw new Error(`Image introuvable : ${casses.join(', ')}`);
  await p.screenshot({ path: sortie, type: 'jpeg', quality: 86 });
  await p.close();
  fs.unlinkSync(tmp);
}

export function tuilesDe(id, langue) {
  const w = SPEC.widgets[id];
  if (!w) throw new Error(`Pas de vues pour ${id} dans site/apercus.json`);
  return w.vues.map((v) => ({ ...v, fichier: path.join(PUBLIE, 'w', id, v.image), legende: v.legende[langue] }));
}

async function main() {
  const demandes = process.argv.slice(2);
  const ids = demandes.length ? demandes : Object.keys(SPEC.widgets);
  const { chromium } = playwright();
  const navigateur = await chromium.launch();
  try {
    for (const id of ids) {
      const seule = SPEC.widgets[id].vignette === 'seule';
      const tuiles = tuilesDe(id, 'fr').slice(0, seule ? 1 : undefined).map((t) => ({ ...t, legende: '' }));
      await rendre(navigateur, page(seule ? 'seule' : SPEC.widgets[id].forme, tuiles), path.join(PUBLIE, 'w', id, 'vignette.jpg'));
      console.log(`w/${id}/vignette.jpg`);
    }
    // La mosaïque des cinq : la vue principale de chacun, légendée de son nom. Les vignettes elles-mêmes,
    // réduites ici, ne montraient plus que des légendes illisibles.
    const cinq = ORDRE.filter((id) => SPEC.widgets[id]).map((id) => ({ ...tuilesDe(id, 'fr')[0], legende: SPEC.widgets[id].nom }));
    const sortie = path.join(RACINE, 'site', 'assets', 'widgets.jpg');
    await rendre(navigateur, page('cinq', cinq), sortie);
    console.log(path.relative(RACINE, sortie));
  } finally {
    await navigateur.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
