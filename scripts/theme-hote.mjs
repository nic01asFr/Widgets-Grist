// Écrit published/maison/hote.css : le thème maison avec Grist en couleur principale (hôte des widgets).
// published/maison/ est une copie à l'identique du dossier ds/ du hub (nic01asfr.github.io) ; elle ne se modifie
// jamais à la main. Usage : node scripts/theme-hote.mjs
import fs from 'node:fs';
import { themeHote } from '../published/maison/vitrine.mjs';
const sortie = new URL('../published/maison/hote.css', import.meta.url);
fs.writeFileSync(sortie, `/* Généré par scripts/theme-hote.mjs : ne pas modifier à la main. */\n${themeHote('grist')}\n`);
console.log('thème hôte écrit :', sortie.pathname);
