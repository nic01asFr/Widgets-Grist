/**
 * Moteur commun des vitrines de nic01asFr, sur le thème maison.
 *
 * Toutes les vitrines reprennent leur propre contenu dans les mêmes composants et le même ordre de lecture,
 * fixé par le registre du service (métier, technique, produit). Le contenu vit dans `site/vitrine.json` de chaque
 * dépôt ; ce module le met en page, en français et en anglais, et refuse de publier une page hors des règles :
 * chiffres différents du code, ton personnel, langue manquante, couleur en dur, texte sous 14 px, emoji, lien mort.
 *
 * Ce fichier est une copie à l'identique dans chaque dépôt (dossier `site/maison/`) : il ne se modifie pas sur place.
 * Usage depuis un dépôt :   import { construire } from './maison/vitrine.mjs'; construire({ site: <dossier site> });
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deriver } from './couleurs.mjs';
import { verifierTexte } from './verifier.mjs';

export const VERSION = '1.0.0';
const ICI = path.dirname(fileURLToPath(import.meta.url));
const ORIGINE = 'https://nic01asfr.github.io';
const LANGUES = ['fr', 'en'];
const MARQUE_BLEU = '#3E5DE7', MARQUE_ROUGE = '#C83F49';

// Hôtes : produits tiers que certains services prolongent. Couleur relevée dans leur code source.
// Pour la vitrine d'un service hébergé, la couleur du service devient la principale ; le bleu reste dans le logo.
export const HOTES = {
  n8n: { nom: 'n8n', couleur: '#FA94AD' },
  blender: { nom: 'Blender', couleur: '#E87D0D' },
  onyxia: { nom: 'Onyxia (SSPCloud)', couleur: '#3758FB' },
  grist: { nom: 'Grist', couleur: '#16B378' },
  qgis: { nom: 'QGIS', couleur: '#589632' },
};

// Emplacements communs et leur libellé.
export const EMPLACEMENTS = {
  fr: { publics: 'Pour qui', promesse: 'Ce que ça change', apercu: 'À quoi ça ressemble', capacites: 'Ce qu’il permet', parcours: 'Le parcours', usages: 'Quand ça compte', comparer: 'Comparer', demarrer: 'Démarrer', journal: 'Nouveautés', savoir: 'À savoir', autres: '' },
  en: { publics: 'Who it is for', promesse: 'What it changes', apercu: 'What it looks like', capacites: 'What it does', parcours: 'How it works', usages: 'When it matters', comparer: 'Compare', demarrer: 'Get started', journal: 'What’s new', savoir: 'Good to know', autres: '' },
};

// Le registre fixe l'ordre de lecture et ce qu'on attend de la page.
export const REGISTRES = {
  metier: { ordre: ['publics', 'promesse', 'apercu', 'usages', 'capacites', 'comparer', 'parcours', 'autres', 'demarrer', 'journal', 'savoir'], attendus: ['promesse', 'apercu', 'usages', 'capacites', 'demarrer', 'savoir'] },
  technique: { ordre: ['promesse', 'capacites', 'apercu', 'demarrer', 'parcours', 'usages', 'comparer', 'autres', 'journal', 'savoir'], attendus: ['promesse', 'capacites', 'demarrer', 'parcours', 'usages', 'savoir'] },
  produit: { ordre: ['promesse', 'apercu', 'capacites', 'usages', 'parcours', 'autres', 'demarrer', 'journal', 'savoir'], attendus: ['promesse', 'apercu', 'capacites', 'usages', 'demarrer', 'savoir'] },
};

const UI = {
  fr: { hub: 'Tous les projets de nic01asFr', autre: 'English', code: 'Code source', licence: 'Licence', agents: 'Pour les agents', sansLicence: 'licence non précisée dans le dépôt', fiche: 'Fiche sur le hub', menu: 'Sur cette page', pied: 'Cette page présente le service ; la documentation technique vit dans le dépôt.', maj: 'Page relue le', aller: 'Aller au contenu', nav: 'Navigation de la page', chiffres: 'relus dans le code' },
  en: { hub: 'All projects by nic01asFr', autre: 'Français', code: 'Source code', licence: 'Licence', agents: 'For agents', sansLicence: 'licence not stated in the repository', fiche: 'Record on the hub', menu: 'On this page', pied: 'This page presents the service; the technical documentation lives in the repository.', maj: 'Page checked on', aller: 'Skip to content', nav: 'Page navigation', chiffres: 'read from the code' },
};

const CHAMPS = ['moteur', 'slug', 'nom', 'depot', 'base', 'registre', 'hote', 'licence', 'techs', 'maj', 'sortie', 'conserver', 'inventaire', 'image', 'fr', 'en'];
const CHAMPS_LANGUE = ['titre', 'description', 'sur', 'h1', 'chapo', 'actions', 'sections'];
const BLOCS = ['slot', 'titre', 'sur', 'texte', 'points', 'cartes', 'etapes', 'tableau', 'galerie', 'code', 'faq', 'chiffres', 'liens', 'journal'];

export const echapper = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ───────── Fiche ─────────
export function charger(site) {
  const fichier = path.join(site, 'vitrine.json');
  const v = JSON.parse(fs.readFileSync(fichier, 'utf8'));
  const err = m => { throw new Error(`vitrine.json : ${m}`); };
  for (const k of Object.keys(v)) if (!CHAMPS.includes(k)) err(`champ inconnu : ${k}`);
  for (const k of ['moteur', 'slug', 'nom', 'depot', 'base', 'registre', 'maj', 'fr', 'en']) if (v[k] == null) err(`champ requis manquant : ${k}`);
  if (v.moteur !== 1) err('moteur : 1 attendu');
  if (!REGISTRES[v.registre]) err(`registre inconnu : ${v.registre} (metier, technique, produit)`);
  if (v.hote != null && !HOTES[v.hote]) err(`hôte inconnu : ${v.hote}`);
  if (!/^\/[^/]+(\/[^/]+)*\/$/.test(v.base)) err('base de la forme /Depot/ attendue');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.maj)) err('maj : date AAAA-MM-JJ attendue');
  for (const k of v.techs || []) if (!ETIQUETTES()[k]) err(`étiquette inconnue : ${k}`);
  for (const l of LANGUES) {
    const t = v[l];
    for (const k of Object.keys(t)) if (!CHAMPS_LANGUE.includes(k)) err(`champ inconnu : ${l}.${k}`);
    for (const k of ['titre', 'description', 'h1', 'chapo', 'actions', 'sections']) if (t[k] == null) err(`champ requis manquant : ${l}.${k}`);
    if (t.titre.length > 70) err(`${l}.titre dépasse 70 caractères (${t.titre.length})`);
    if (t.description.length > 160 || t.description.length < 50) err(`${l}.description hors 50–160 caractères (${t.description.length})`);
    if (!t.actions.length) err(`${l}.actions : au moins une action`);
    t.sections.forEach((s, i) => {
      for (const k of Object.keys(s)) if (!BLOCS.includes(k)) err(`${l}.sections[${i}] : bloc inconnu ${k}`);
      if (!(s.slot in EMPLACEMENTS.fr)) err(`${l}.sections[${i}] : emplacement inconnu ${s.slot}`);
      if (!s.titre) err(`${l}.sections[${i}] : titre manquant`);
    });
  }
  // Les deux langues ont la même structure.
  const forme = t => t.sections.map(s => s.slot + ':' + BLOCS.filter(b => s[b] != null && b !== 'titre' && b !== 'sur').map(b => b + (Array.isArray(s[b]) ? s[b].length : '')).join(',')).join('|') + '#' + t.actions.length;
  if (forme(v.fr) !== forme(v.en)) err('les versions fr et en n’ont pas la même structure (sections, blocs, nombre d’éléments)');
  return v;
}

let _etiquettes;
function ETIQUETTES() { return (_etiquettes ||= JSON.parse(fs.readFileSync(path.join(ICI, 'etiquettes.json'), 'utf8'))); }

/** Recompte dans le code chaque nombre annoncé ; échoue s'il a dérivé. Renvoie { cle: valeur }. */
export function inventaire(v, racine) {
  const res = {};
  for (const i of v.inventaire || []) {
    const f = path.join(racine, i.fichier);
    if (!fs.existsSync(f)) throw new Error(`inventaire : fichier introuvable : ${i.fichier}`);
    let texte = fs.readFileSync(f, 'utf8');
    if (i.apres) { const k = texte.indexOf(i.apres); if (k < 0) throw new Error(`inventaire : repère « ${i.apres} » absent de ${i.fichier}`); texte = texte.slice(k); }
    if (i.avant) { const k = texte.indexOf(i.avant); if (k < 0) throw new Error(`inventaire : repère « ${i.avant} » absent de ${i.fichier}`); texte = texte.slice(0, k); }
    const n = i.json ? i.json.split('.').reduce((o, k) => o?.[k], JSON.parse(texte))?.length : (texte.match(new RegExp(i.motif, 'gm')) || []).length;
    if (n !== i.attendu) throw new Error(`inventaire : ${i.fichier} compte ${n}, la fiche annonce ${i.attendu} (${i.cle}). Mettre la fiche à jour.`);
    res[i.cle] = String(n);
  }
  return res;
}

// Remplace {{cle}} par le chiffre relu dans le code, partout dans une valeur.
function injecter(o, chiffres) {
  if (typeof o === 'string') return o.replace(/\{\{(\w+)\}\}/g, (m, k) => { if (!(k in chiffres)) throw new Error(`vitrine.json : {{${k}}} sans inventaire`); return chiffres[k]; });
  if (Array.isArray(o)) return o.map(x => injecter(x, chiffres));
  if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, injecter(x, chiffres)]));
  return o;
}

// Typographie française : espaces insécables devant « : ; ? ! » et dans les guillemets, hors code et adresses.
function typo(o, cle = '') {
  if (typeof o === 'string') return ['href', 'src', 'slot'].includes(cle) ? o : o.replace(/« /g, '«\u00a0').replace(/ »/g, '\u00a0»').replace(/ ([:;?!])(?=\s|$)/g, '\u202f$1');
  if (Array.isArray(o)) return o.map(x => typo(x, cle));
  if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, k === 'code' ? x : typo(x, k)]));
  return o;
}

// Ton impersonnel : ni « je », ni « tu », ni « vous » (ni leurs formes anglaises), hors citations entre guillemets.
const PERSONNEL = { fr: /(?<![\p{L}’'-])(je|tu|toi|ton|ta|tes|vous|votre|vos|moi|mon|ma|mes)(?![\p{L}-])|(?<![\p{L}])j[’'](?=\p{L})/iu, en: /(?<![\p{L}’'-])(I|you|your|yours|me|my|mine)(?![\p{L}’'-])/u };
function textes(o, acc = []) {
  if (typeof o === 'string') acc.push(o); else if (Array.isArray(o)) o.forEach(x => textes(x, acc));
  else if (o && typeof o === 'object') for (const [k, x] of Object.entries(o)) if (!['src', 'href', 'slot', 'code'].includes(k)) textes(x, acc);
  return acc;
}
export function verifierTon(v) {
  const ecarts = [];
  for (const l of LANGUES) for (const s of textes(v[l])) {
    const sansCitations = s.replace(/«[^»]*»|“[^”]*”|"[^"]*"/g, '');
    const m = sansCitations.match(PERSONNEL[l]);
    if (m) ecarts.push(`${l} : « ${m[0]} » dans « ${s.slice(0, 80)} »`);
  }
  return ecarts;
}

// ───────── Thème ─────────
// Service à soi : le thème maison tel quel. Service hébergé : la couleur du service en principale, dérivée en clair et
// en sombre avec les mêmes seuils de contraste ; le logo garde le bleu, son coin prend la couleur du service.
export function themeHote(hote) {
  if (!hote) return `:root{--marque-coin:${MARQUE_ROUGE}}`;
  const h = HOTES[hote];
  const vars = t => [
    ['fond', t.fond], ['surface', t.surface], ['surface-2', t.accentDoux], ['accent-fond', t.accentDoux], ['texte', t.encre], ['texte-2', t.second],
    ['bord', t.ligne], ['bord-champ', t.ligneForte], ['accent', t.accentTexte], ['action', t.accent], ['action-texte', t.surAccent],
    ['action-survol', t.accentSurvol], ['action-actif', t.accentSurvol],
  ].map(([k, x]) => `--kit-${k}:${x}`).join(';') + `;--v-douce:${t.douce}`;
  const opt = { accent: h.couleur, secondaire: MARQUE_BLEU, temperature: 'chaud', neutresDe: MARQUE_BLEU };
  const c = deriver(opt, 'clair'), s = deriver(opt, 'sombre');
  const sel = ':root[data-pack="maison"]';
  return `:root{--marque-coin:${h.couleur}}${sel}:not([data-mode]),${sel}[data-mode="clair"]{${vars(c)}}`
    + `@media (prefers-color-scheme: dark){${sel}:not([data-mode]){${vars(s)}}}${sel}[data-mode="sombre"]{${vars(s)}}`;
}

const CSS = `
:root{--v-douce:var(--kit-surface-2);--marque-principale:${MARQUE_BLEU};--fs-affiche:40px;--v-page:72rem;--v-lecture:42rem;color-scheme:light dark}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:var(--kit-fond);color:var(--kit-texte);font-family:var(--ff-texte);font-size:var(--fs-2);line-height:1.6;-webkit-font-smoothing:antialiased}
h1,h2,h3{font-family:var(--ff-titre);line-height:1.2;margin:0;text-wrap:balance;color:var(--kit-texte)}
a{color:var(--kit-accent);text-underline-offset:3px}
a:focus-visible,button:focus-visible,summary:focus-visible{outline:var(--trait-focus) solid var(--kit-focus);outline-offset:2px;box-shadow:0 0 0 var(--trait-epais) var(--kit-fond)}
.v-aller{position:absolute;left:-999px;top:8px;z-index:9;background:var(--kit-action);color:var(--kit-action-texte);padding:0 var(--espace-4);min-height:44px;display:inline-flex;align-items:center;border-radius:var(--rayon-moyen)}.v-aller:focus{left:8px}
.v-l{max-width:var(--v-page);margin:0 auto;padding:0 var(--espace-5)}
.v-entete{position:sticky;top:0;z-index:5;background:var(--kit-fond);border-bottom:1px solid var(--kit-bord)}
.v-entete .v-l{display:flex;align-items:center;gap:var(--espace-3);min-height:64px;flex-wrap:wrap}
.v-marque{display:inline-flex;align-items:center;gap:var(--espace-2);min-height:44px;font-family:var(--ff-titre);font-weight:700;font-size:var(--fs-3);color:var(--kit-texte);text-decoration:none}
.v-nom{display:inline-flex;align-items:center;gap:var(--espace-2);padding-left:var(--espace-3);border-left:1px solid var(--kit-bord);font-family:var(--ff-titre);font-weight:700;font-size:var(--fs-3)}
.v-nom .v-tk{border:0;padding:0;background:none;color:var(--kit-texte-2)}
.v-menu{display:flex;gap:var(--espace-1);margin-left:auto;flex-wrap:wrap;align-items:center}
.v-menu a{display:inline-flex;align-items:center;min-height:44px;padding:0 var(--espace-3);color:var(--kit-texte-2);text-decoration:none;font-size:var(--fs-1);font-weight:700;border-radius:var(--rayon-moyen)}
.v-menu a:hover{color:var(--kit-texte);background:var(--v-douce)}
.v-langue{display:inline-flex;align-items:center;min-height:44px;padding:0 var(--espace-3);border:1px solid var(--kit-bord);border-radius:var(--rayon-moyen);color:var(--kit-texte);text-decoration:none;font-size:var(--fs-1);font-weight:700}.v-langue:hover{border-color:var(--kit-accent)}
.v-heros{padding:clamp(40px,7vw,88px) 0 var(--espace-6)}
.v-heros .v-l{display:grid;gap:var(--espace-6);align-items:center}
.v-heros.v-avec-image .v-l{grid-template-columns:minmax(0,1fr) minmax(0,1.1fr)}
.v-sur{font-size:var(--fs-1);font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--kit-accent);margin:0 0 var(--espace-4)}
.v-heros h1{font-size:var(--fs-affiche);letter-spacing:-.02em;line-height:1.1;margin:0 0 var(--espace-4)}
.v-chapo{font-size:var(--fs-3);line-height:1.5;color:var(--kit-texte-2);max-width:var(--v-lecture);margin:0}
.v-tks{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 var(--espace-4)}
.v-tk{display:inline-flex;align-items:center;gap:6px;font-size:var(--fs-1);font-weight:700;line-height:1;padding:5px 10px 5px 8px;border:1px solid var(--kit-bord);border-radius:var(--rayon-pastille);color:var(--kit-texte-2);background:var(--kit-surface)}
.v-tk svg{flex:none}
.v-actions{display:flex;flex-wrap:wrap;gap:var(--espace-3);margin:var(--espace-5) 0 0}
.v-b1,.v-b2{display:inline-flex;align-items:center;gap:var(--espace-2);min-height:44px;padding:0 var(--espace-5);border-radius:var(--rayon-moyen);font-weight:700;text-decoration:none;border:1.5px solid transparent}
.v-b1{background:var(--kit-action);color:var(--kit-action-texte);border-color:var(--kit-action)}.v-b1:hover{background:var(--kit-action-survol);border-color:var(--kit-action-survol)}
.v-b2{background:var(--kit-surface);color:var(--kit-texte);border-color:var(--kit-bord-champ)}.v-b2:hover{border-color:var(--kit-accent)}
.v-image{margin:0}.v-image img,.v-galerie img{display:block;width:100%;height:auto;border:1px solid var(--kit-bord);border-radius:var(--rayon-grand)}
.v-image img{box-shadow:0 12px 32px var(--kit-ombre);width:auto;max-width:100%;max-height:640px;margin:0 auto}
.v-image figcaption,.v-galerie figcaption{font-size:var(--fs-1);color:var(--kit-texte-2);margin-top:var(--espace-2)}
.v-sec{border-top:1px solid var(--kit-bord);padding:var(--espace-6) 0 48px}
.v-sec h2{font-size:var(--fs-5);letter-spacing:-.01em;margin:0 0 var(--espace-4);max-width:32ch}
.v-sec h3{font-size:var(--fs-3);margin:0 0 var(--espace-2)}
.v-sec .v-rub{font-size:var(--fs-1);font-weight:700;color:var(--kit-accent);margin:0 0 var(--espace-2)}
.v-p{max-width:var(--v-lecture);margin:0 0 var(--espace-3)}
.v-cartes{display:grid;gap:var(--espace-4);grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr));margin-top:var(--espace-5)}
.v-carte{background:var(--kit-surface);border:1px solid var(--kit-bord);border-radius:var(--rayon-grand);padding:var(--espace-5)}
.v-carte p{margin:0;color:var(--kit-texte-2)}.v-carte img{display:block;width:100%;height:auto;border-radius:var(--rayon-moyen);border:1px solid var(--kit-bord);margin-bottom:var(--espace-3)}
.v-points{list-style:none;margin:var(--espace-4) 0 0;padding:0;display:grid;gap:var(--espace-3);max-width:48rem}
.v-points li{position:relative;padding-left:28px}.v-points li::before{content:"";position:absolute;left:3px;top:.45em;width:13px;height:7px;border-left:2.5px solid var(--kit-accent);border-bottom:2.5px solid var(--kit-accent);transform:rotate(-45deg)}
.v-points strong{display:block}.v-points span{color:var(--kit-texte-2)}
.v-etapes{list-style:none;counter-reset:e;margin:var(--espace-4) 0 0;padding:0;display:grid;gap:var(--espace-3);grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
.v-etapes li{counter-increment:e;position:relative;background:var(--kit-surface);border:1px solid var(--kit-bord);border-radius:var(--rayon-grand);padding:56px var(--espace-4) var(--espace-4)}
.v-etapes li::before{content:counter(e);position:absolute;left:var(--espace-4);top:var(--espace-4);width:28px;height:28px;border-radius:var(--rayon-pastille);display:grid;place-items:center;background:var(--kit-action);color:var(--kit-action-texte);font-weight:700;font-size:var(--fs-1)}
.v-etapes strong{display:block;margin-bottom:var(--espace-1)}.v-etapes span{color:var(--kit-texte-2)}
.v-chiffres{display:grid;gap:var(--espace-4);grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));margin-top:var(--espace-4)}
.v-chiffre{border-left:4px solid var(--kit-accent);padding:var(--espace-2) var(--espace-4)}
.v-chiffre b{display:block;font-family:var(--ff-titre);font-size:var(--fs-5);line-height:1.1;font-variant-numeric:tabular-nums}.v-chiffre span{color:var(--kit-texte-2);font-size:var(--fs-1)}
.v-tableau{overflow-x:auto;margin-top:var(--espace-4)}.v-tableau table{border-collapse:collapse;min-width:520px;font-size:var(--fs-1)}
.v-tableau th,.v-tableau td{text-align:left;vertical-align:top;padding:var(--espace-2) var(--espace-3);border-bottom:1px solid var(--kit-bord)}.v-tableau thead th{background:var(--v-douce)}
.v-galerie img{width:auto;max-width:100%;max-height:70vh}
.v-galerie{display:grid;gap:var(--espace-4);grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));margin-top:var(--espace-4)}.v-galerie figure{margin:0}
.v-code{margin-top:var(--espace-4)}.v-code p{margin:0 0 var(--espace-1);font-weight:700;font-size:var(--fs-1)}
.v-code pre{margin:0 0 var(--espace-3);background:var(--v-douce);border:1px solid var(--kit-bord);border-radius:var(--rayon-moyen);padding:var(--espace-3) var(--espace-4);overflow-x:auto;font-size:var(--fs-1);line-height:1.5}
code,pre{font-family:ui-monospace,"JetBrains Mono",SFMono-Regular,Menlo,Consolas,monospace}
.v-faq{margin-top:var(--espace-3);max-width:48rem}.v-faq details{border-bottom:1px solid var(--kit-bord)}
.v-faq summary{cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center;gap:var(--espace-4);min-height:44px;padding:var(--espace-3) 0;font-weight:700}
.v-faq summary::-webkit-details-marker{display:none}.v-faq summary::after{content:"+";color:var(--kit-accent);font-size:1.3em;line-height:1}.v-faq details[open] summary::after{content:"\\2013"}
.v-faq p{margin:0 0 var(--espace-4);color:var(--kit-texte-2)}
.v-liens{display:flex;flex-wrap:wrap;gap:var(--espace-3);margin-top:var(--espace-4)}
.v-journal{list-style:none;margin:var(--espace-3) 0 0;padding:0;max-width:48rem}.v-journal li{display:grid;grid-template-columns:7.5rem 1fr;gap:var(--espace-4);padding:var(--espace-3) 0;border-bottom:1px solid var(--kit-bord)}
.v-journal time{color:var(--kit-texte-2);font-weight:700;font-size:var(--fs-1);font-variant-numeric:tabular-nums;padding-top:2px}
.v-demarrer{background:var(--v-douce)}
.v-savoir .v-points li::before{border:0;width:10px;height:10px;top:.5em;border-radius:var(--rayon-petit);background:var(--kit-attention);transform:none}
.v-pied{border-top:1px solid var(--kit-bord);background:var(--kit-surface);padding:var(--espace-6) 0 56px;font-size:var(--fs-1);color:var(--kit-texte-2)}
.v-pied .v-l{display:grid;gap:var(--espace-5);grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
.v-pied h2{font-size:var(--fs-2);margin:0 0 var(--espace-2)}.v-pied p{margin:0 0 var(--espace-2)}.v-pied a{color:var(--kit-texte)}
.v-ext{display:inline-block;vertical-align:-2px;margin-left:2px}
.v-masque{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media(max-width:900px){.v-heros.v-avec-image .v-l{grid-template-columns:1fr}}
@media(max-width:640px){.v-entete .v-l{gap:0 var(--espace-3);padding-top:var(--espace-1)}.v-langue{margin-left:auto}.v-menu{order:3;width:100%;margin:0;flex-wrap:nowrap;overflow-x:auto}.v-menu a{padding:0 var(--espace-2);white-space:nowrap}.v-nom .v-tk{display:none}.v-l{padding:0 var(--espace-4)}.v-heros h1{font-size:32px}.v-journal li{grid-template-columns:1fr;gap:0}}
@media(prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}
`;

const MARQUE = '<svg viewBox="0 0 20 20" width="22" height="22" aria-hidden="true"><rect x="1" y="1" width="8" height="8" rx="1.5" fill="var(--marque-coin)"/><rect x="11" y="1" width="8" height="8" rx="1.5" fill="var(--marque-principale)"/><rect x="1" y="11" width="8" height="8" rx="1.5" fill="var(--marque-principale)"/><rect x="11" y="11" width="8" height="8" rx="1.5" fill="var(--marque-principale)" opacity=".55"/></svg>';
const EXT = '<svg class="v-ext" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3H3v10h10v-3M9 3h4v4M13 3 7 9"/></svg>';

function etiquette(k, avecNom = true) {
  const t = ETIQUETTES()[k];
  return `<span class="v-tk" title="${echapper(t.nom)}"><svg viewBox="${t.vb}" width="16" height="16" aria-hidden="true">${t.svg}</svg>${avecNom ? echapper(t.nom) : `<span class="v-masque">${echapper(t.nom)}</span>`}</span>`;
}

// ───────── Mise en page ─────────
const externe = h => /^https?:\/\//.test(h) && !h.startsWith(ORIGINE + '/');

function lienAction(a, classe, l) {
  return `<a class="${classe}" href="${echapper(a.href)}">${echapper(a.texte)}${externe(a.href) ? EXT : ''}</a>`;
}
function source(src, l) { return /^https?:/.test(src) ? src : (l === 'en' ? '../' : '') + src; }
function hrefLocal(h, l) { return /^(https?:|#|mailto:)/.test(h) ? h : (l === 'en' ? '../' : '') + h; }

function bloc(s, i, l) {
  const id = `s-${s.slot}-${i}`;
  const rub = (s.sur ?? EMPLACEMENTS[l][s.slot]) || '';
  const memes = rub.toLowerCase() === s.titre.toLowerCase();
  let h = `<section class="v-sec v-${s.slot}" id="${id}" aria-labelledby="${id}-t"><div class="v-l">${rub && !memes ? `<p class="v-rub">${echapper(rub)}</p>` : ''}<h2 id="${id}-t">${echapper(s.titre)}</h2>`;
  for (const p of s.texte || []) h += `<p class="v-p">${echapper(p)}</p>`;
  if (s.chiffres) h += `<div class="v-chiffres">${s.chiffres.map(c => `<p class="v-chiffre"><b>${echapper(c.valeur)}</b><span>${echapper(c.libelle)}</span></p>`).join('')}</div>`;
  if (s.points) h += `<ul class="v-points">${s.points.map(x => `<li>${x.titre ? `<strong>${echapper(x.titre)}</strong><span>${echapper(x.texte)}</span>` : echapper(x.texte)}</li>`).join('')}</ul>`;
  if (s.cartes) h += `<div class="v-cartes">${s.cartes.map(c => `<article class="v-carte">${c.image ? `<img src="${echapper(source(c.image.src, l))}" alt="${echapper(c.image.alt)}" loading="lazy" decoding="async">` : ''}<h3>${c.href ? `<a href="${echapper(hrefLocal(c.href, l))}">${echapper(c.titre)}</a>` : echapper(c.titre)}</h3>${c.texte ? `<p>${echapper(c.texte)}</p>` : ''}</article>`).join('')}</div>`;
  if (s.etapes) h += `<ol class="v-etapes">${s.etapes.map(x => `<li>${x.titre ? `<strong>${echapper(x.titre)}</strong>` : ''}<span>${echapper(x.texte)}</span></li>`).join('')}</ol>`;
  if (s.tableau) h += `<div class="v-tableau"><table><thead><tr>${s.tableau.colonnes.map(c => `<th scope="col">${echapper(c)}</th>`).join('')}</tr></thead><tbody>${s.tableau.lignes.map(r => `<tr>${r.map((c, j) => j ? `<td>${echapper(c)}</td>` : `<th scope="row">${echapper(c)}</th>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  if (s.galerie) h += `<div class="v-galerie">${s.galerie.map(g => `<figure><img src="${echapper(source(g.src, l))}" alt="${echapper(g.alt)}" loading="lazy" decoding="async">${g.legende ? `<figcaption>${echapper(g.legende)}</figcaption>` : ''}</figure>`).join('')}</div>`;
  if (s.code) h += `<div class="v-code">${s.code.map(c => `${c.titre ? `<p>${echapper(c.titre)}</p>` : ''}<pre><code>${echapper(c.texte)}</code></pre>`).join('')}</div>`;
  if (s.faq) h += `<div class="v-faq">${s.faq.map(f => `<details><summary>${echapper(f.q)}</summary><p>${echapper(f.r)}</p></details>`).join('')}</div>`;
  if (s.journal) h += `<ul class="v-journal">${s.journal.map(j => `<li><time datetime="${echapper(j.date)}">${echapper(j.date)}</time><span>${echapper(j.texte)}</span></li>`).join('')}</ul>`;
  if (s.liens) h += `<p class="v-liens">${s.liens.map((a, k) => lienAction(a, k ? 'v-b2' : 'v-b1', l)).join('')}</p>`;
  return h + '</div></section>';
}

function ordonner(v, l) {
  const R = REGISTRES[v.registre];
  const avec = v[l].sections.map((s, i) => ({ s, i }));
  return R.ordre.flatMap(slot => avec.filter(x => x.s.slot === slot));
}

function page(v, l) {
  const t = v[l], u = UI[l], autre = l === 'fr' ? 'en' : 'fr';
  const url = ORIGINE + v.base + (l === 'en' ? 'en/' : '');
  const hub = ORIGINE + '/' + (l === 'en' ? 'en/' : '');
  const fiche = `${hub}projets/#p-${v.slug}`;
  const ordre = ordonner(v, l);
  const vus = new Set();
  const nav = ordre.filter(({ s }) => EMPLACEMENTS[l][s.slot] && !vus.has(s.slot) && vus.add(s.slot)).slice(0, 5)
    .map(({ s, i }) => `<a href="#s-${s.slot}-${i}">${echapper(EMPLACEMENTS[l][s.slot])}</a>`).join('');
  const img = v.image ? `<figure class="v-image"><img src="${echapper(source(v.image.src, l))}" alt="${echapper(v.image.alt[l])}" decoding="async"${v.image.largeur ? ` width="${v.image.largeur}" height="${v.image.hauteur}"` : ''}>${v.image.legende ? `<figcaption>${echapper(v.image.legende[l])}</figcaption>` : ''}</figure>` : '';
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'SoftwareApplication', name: v.nom, description: t.description, url, inLanguage: l, applicationCategory: 'DeveloperApplication', operatingSystem: 'Linux', ...(v.licence ? { license: v.licence } : {}), codeRepository: `https://github.com/${v.depot}`, image: ORIGINE + v.base + 'og.png', isPartOf: { '@type': 'WebSite', name: 'nic01asFr', url: ORIGINE + '/' }, author: { '@type': 'Person', name: 'Nicolas', url: 'https://github.com/nic01asFr' } },
  ] };
  const urlAutre = ORIGINE + v.base + (autre === 'en' ? 'en/' : '');
  return `<!doctype html>
<html lang="${l}" data-pack="maison"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${echapper(t.titre)}</title><meta name="description" content="${echapper(t.description)}">
<link rel="canonical" href="${url}"><link rel="alternate" hreflang="fr" href="${ORIGINE + v.base}"><link rel="alternate" hreflang="en" href="${ORIGINE + v.base}en/"><link rel="alternate" hreflang="x-default" href="${ORIGINE + v.base}">
<meta property="og:type" content="website"><meta property="og:site_name" content="nic01asFr"><meta property="og:locale" content="${l === 'fr' ? 'fr_FR' : 'en_GB'}"><meta property="og:title" content="${echapper(t.titre)}"><meta property="og:description" content="${echapper(t.description)}"><meta property="og:url" content="${url}">
<meta property="og:image" content="${ORIGINE + v.base}og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${echapper(v.nom)}"><meta name="twitter:card" content="summary_large_image">
<meta name="color-scheme" content="light dark"><link rel="alternate" type="text/plain" href="${url}llms.txt" title="llms.txt">
<link rel="preload" href="${l === 'en' ? '../' : ''}maison/figtree-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="${l === 'en' ? '../' : ''}maison/atkinson-hyperlegible-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${l === 'en' ? '../' : ''}maison/maison.css"><style>${CSS}${themeHote(v.hote)}</style>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script></head>
<body><a class="v-aller" href="#contenu">${u.aller}</a>
<header class="v-entete"><div class="v-l"><a class="v-marque" href="${hub}" title="${echapper(u.hub)}">${MARQUE}<span>nic01asFr</span></a><span class="v-nom">${echapper(v.nom)}${(v.techs || []).map(k => etiquette(k, false)).join('')}</span>
<nav class="v-menu" aria-label="${u.nav}">${nav}</nav><a class="v-langue" href="${l === 'fr' ? 'en/' : '../'}" hreflang="${autre}" lang="${autre}">${u.autre}</a></div></header>
<main id="contenu">
<section class="v-heros${img ? ' v-avec-image' : ''}"><div class="v-l"><div>${t.sur ? `<p class="v-sur">${echapper(t.sur)}</p>` : ''}<h1>${echapper(t.h1)}</h1>${(v.techs || []).length ? `<p class="v-tks">${v.techs.map(k => etiquette(k)).join('')}</p>` : ''}<p class="v-chapo">${echapper(t.chapo)}</p>
<p class="v-actions">${t.actions.map((a, k) => lienAction({ ...a, href: hrefLocal(a.href, l) }, k ? 'v-b2' : 'v-b1', l)).join('')}</p></div>${img}</div></section>
${ordre.map(({ s, i }) => bloc(s, i, l)).join('\n')}
</main>
<footer class="v-pied"><div class="v-l">
<div><h2>${echapper(v.nom)}</h2><p>${echapper(u.pied)}</p><p><a href="https://github.com/${v.depot}">${u.code}${EXT}</a> · ${v.licence ? `${u.licence} ${echapper(v.licence)}` : u.sansLicence}</p></div>
<div><h2>nic01asFr</h2><p><a href="${hub}">${u.hub}</a></p><p><a href="${fiche}">${u.fiche}</a></p></div>
<div><h2>${u.agents}</h2><p><a href="llms.txt">llms.txt</a> · <a href="${l === 'en' ? '../' : ''}apercu.json">apercu.json</a></p><p>${u.maj} <time datetime="${v.maj}">${v.maj}</time></p></div>
</div></footer>
<script src="${ORIGINE}/reseau.js" data-projet="${echapper(v.slug)}" defer></script>
</body></html>
`;
}

function llms(v, l) {
  const t = v[l], url = ORIGINE + v.base + (l === 'en' ? 'en/' : '');
  const o = [`# ${v.nom}`, '', `> ${t.description}`, '', t.chapo, '', `- ${UI[l].code}: https://github.com/${v.depot}`, `- ${UI[l].licence}: ${v.licence || UI[l].sansLicence}`, `- Page: ${url}`, ''];
  for (const { s } of ordonner(v, l)) {
    o.push(`## ${s.titre}`, '');
    for (const p of s.texte || []) o.push(p, '');
    for (const c of s.chiffres || []) o.push(`- ${c.valeur} ${c.libelle}`);
    for (const x of [...(s.points || []), ...(s.etapes || [])]) o.push(`- ${x.titre ? x.titre + ' : ' : ''}${x.texte}`);
    for (const c of s.cartes || []) o.push(`- ${c.titre}${c.texte ? ' : ' + c.texte : ''}`);
    for (const c of s.code || []) o.push('', '```', c.texte, '```');
    for (const f of s.faq || []) o.push(`- ${f.q} ${f.r}`);
    for (const j of s.journal || []) o.push(`- ${j.date} : ${j.texte}`);
    for (const a of s.liens || []) o.push(`- [${a.texte}](${a.href})`);
    o.push('');
  }
  return o.join('\n').replace(/\n{3,}/g, '\n\n');
}

// ───────── Contrôles de sortie ─────────
function controlerSortie(fichiers, sortie) {
  const err = [];
  for (const [rel, c] of fichiers) {
    if (!rel.endsWith('.html')) continue;
    for (const e of verifierTexte(c, rel)) err.push(`${rel}:${e.n} : ${e.regle} (${e.detail})`);
    const ids = new Set([...c.matchAll(/ id="([^"]+)"/g)].map(m => m[1]));
    for (const m of c.matchAll(/href="#([^"]+)"/g)) if (!ids.has(m[1])) err.push(`${rel} : ancre #${m[1]} introuvable`);
    for (const m of c.matchAll(/(?:src|href)="((?!https?:|#|mailto:|data:)[^"]+)"/g)) {
      const cible = path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1].split('#')[0]));
      if (!fichiers.has(cible) && !fichiers.has(path.posix.join(cible, 'index.html')) && !fs.existsSync(path.join(sortie, cible))) err.push(`${rel} : lien mort ${m[1]}`);
    }
    if ((c.match(/<h1[ >]/g) || []).length !== 1) err.push(`${rel} : un seul h1 attendu`);
  }
  return err;
}

// ───────── Construction ─────────
/**
 * @param {object} o
 * @param {string} o.site     dossier qui contient vitrine.json (et assets/, og.png)
 * @param {string} [o.racine] racine du dépôt (pour l'inventaire) ; par défaut le parent de `site`
 * @param {string} [o.sortie] dossier de sortie ; par défaut `sortie` de la fiche, sinon site/dist
 * @param {boolean} [o.nettoyer]  vider le dossier de sortie avant d'écrire (non quand il est partagé, chart Helm…)
 * @param {boolean} [o.verifierSeulement]
 */
export function construire({ site, racine, sortie, nettoyer = true, verifierSeulement = false } = {}) {
  racine ||= path.dirname(site);
  const brut = charger(site);
  const chiffres = inventaire(brut, racine);
  const v = { ...brut, fr: typo(injecter(brut.fr, chiffres)), en: injecter(brut.en, chiffres) };
  const ton = verifierTon(v);
  if (ton.length) throw new Error('ton personnel :\n- ' + ton.join('\n- '));
  if (!fs.existsSync(path.join(site, 'og.png'))) throw new Error('site/og.png manquant (image de partage 1200 x 630)');
  if (v.image && !fs.existsSync(path.join(site, v.image.src))) throw new Error(`image principale introuvable : ${v.image.src}`);
  sortie ||= path.join(racine, v.sortie || path.join(path.relative(racine, site), 'dist'));
  const fichiers = new Map();
  fichiers.set('index.html', page(v, 'fr'));
  fichiers.set('en/index.html', page(v, 'en'));
  fichiers.set('llms.txt', llms(v, 'fr'));
  fichiers.set('en/llms.txt', llms(v, 'en'));
  const u = ORIGINE + v.base;
  fichiers.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n`
    + ['', 'en/'].map(p => `<url><loc>${u}${p}</loc><lastmod>${v.maj}</lastmod><xhtml:link rel="alternate" hreflang="fr" href="${u}"/><xhtml:link rel="alternate" hreflang="en" href="${u}en/"/></url>`).join('\n') + '\n</urlset>\n');
  fichiers.set('apercu.json', JSON.stringify({ moteur: VERSION, nom: v.nom, slug: v.slug, description: { fr: v.fr.description, en: v.en.description }, og: u + 'og.png',
    image: v.image ? { src: u + v.image.src, alt: v.image.alt } : null }, null, 2) + '\n');
  // Fichiers servis tels quels : thème et polices, images de la vitrine.
  const copies = [];
  for (const f of fs.readdirSync(ICI)) if (/\.(css|woff2|txt)$/.test(f)) copies.push([path.join(ICI, f), 'maison/' + f]);
  copies.push([path.join(site, 'og.png'), 'og.png']);
  const assets = path.join(site, 'assets');
  if (fs.existsSync(assets)) for (const f of fs.readdirSync(assets, { recursive: true })) { const p = path.join(assets, f); if (fs.statSync(p).isFile()) copies.push([p, 'assets/' + f.split(path.sep).join('/')]); }
  for (const [, rel] of copies) fichiers.set(rel, null);
  const err = controlerSortie(fichiers, sortie);
  if (err.length) throw new Error('contrôle de sortie :\n- ' + err.join('\n- '));
  // Ce que le registre attend et qui manque : signalé, pas inventé.
  const presents = new Set(v.fr.sections.map(s => s.slot));
  const manque = REGISTRES[v.registre].attendus.filter(s => !presents.has(s));
  if (verifierSeulement) return { manque, fichiers: [...fichiers.keys()] };
  // Le dossier de sortie est vidé, sauf ce que la fiche demande de garder (chart Helm, script d'installation…).
  if (nettoyer && fs.existsSync(sortie)) for (const f of fs.readdirSync(sortie)) if (!(v.conserver || []).includes(f)) fs.rmSync(path.join(sortie, f), { recursive: true, force: true });
  for (const [rel, c] of fichiers) if (c != null) { const f = path.join(sortie, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, c); }
  for (const [src, rel] of copies) { const f = path.join(sortie, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.copyFileSync(src, f); }
  return { manque, sortie, fichiers: [...fichiers.keys()] };
}
