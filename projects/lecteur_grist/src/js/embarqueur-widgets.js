window.EmbarqueurWidgets = (function () {
'use strict';
/* embarqueur-widgets.js : rendre autonomes les widgets personnalisés d'un
 * document Grist hébergés sur Internet.
 *
 * Module ES sans dépendance. Il tourne dans le navigateur (le lecteur, ouvert
 * en local avec le réseau) et dans Node (tests, outils/embarquer_widgets.py
 * qui s'en sert pour les hôtes sans CORS et pour le pack). Il ne touche ni au
 * DOM ni au document Grist : il reçoit des adresses, rend des objets.
 *
 * Pour un widget : télécharge la page et toutes ses ressources statiques
 * (scripts, feuilles de style et leurs @import / url(), polices, images,
 * modules ES et leurs imports), les écrit dans une seule page HTML qui tourne
 * sous la CSP des artefacts (`default-src 'none'; script-src 'unsafe-inline';
 * style-src 'unsafe-inline'; img-src data: blob:; font-src data:`) dans un
 * iframe srcdoc. La balise qui charge grist-plugin-api.js devient
 * `<script data-lecteur-grist-plugin-api><\/script>` : le lecteur y met son
 * remplaçant. Ce qui ne peut pas être embarqué (appels réseau dynamiques,
 * tuiles de carte, eval…) est listé dans `manquants`, sans échec.
 *
 * Le JavaScript téléchargé n'est jamais exécuté ici : il est lu comme du texte.
 * La page n'est pas reconstruite par un analyseur DOM : on la lit balise par
 * balise et on remplace des morceaux ; le reste du texte est gardé tel quel,
 * ce qui rend le résultat identique d'un environnement à l'autre (même html,
 * même sha256 pour les mêmes octets reçus).
 *
 * API (voir aussi readme.md) :
 *   embarquerWidget(url, options) -> Promise<{version, source, recupere_le,
 *       sha256, html, manquants, echecs_cors, ressources}>
 *   embarquerDocument(sections, options) -> Promise<{resultats, bilan}>
 *   lireSection(optionsJson) -> {vue, url, genre, detail, existant}
 *   ecrireSection(optionsJson, valeur) -> nouvelle chaîne options
 *   copieValable(optionsJson, sectionsParId) -> la copie hors ligne à utiliser, ou null
 * options : {fetch, plafonds: {tailleRessource, tailleWidget, nbRessources,
 *   delai, delaiWidget}, maintenant: () => Date, verifierHote: async (hote) => raison|null}
 */

const VERSION_FORMAT = 1;
const CLE = '_lecteur_hors_ligne';
const ATTR_PLUGIN_API = 'data-lecteur-grist-plugin-api';
const BALISE_PLUGIN_API = `<script ${ATTR_PLUGIN_API}><\/script>`;
const MO = 1024 * 1024;
const PLAFONDS_DEFAUT = Object.freeze({
  tailleRessource: 10 * MO,  // une ressource
  tailleWidget: 20 * MO,     // somme des octets reçus pour un widget
  nbRessources: 300,         // ressources par widget
  delai: 20000,              // ms par requête
  delaiWidget: 180000,       // ms pour un widget entier
  tailleDonnees: 25 * MO,    // données préchargées (paramètres, fetch littéraux), par widget
});
// Manquants qui ne font que signaler (une adresse citée dans le code n'est
// pas forcément chargée) ; les autres empêchent probablement une partie du
// widget de marcher hors ligne.
const MANQUANTS_INFORMATIFS = new Set(['adresse_dans_le_code', 'ressource_relative_dans_le_code',
  'plugin_api_absente']);
const ESPACES_DE_NOMS = ['http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xhtml', 'http://www.w3.org/1999/xlink',
  'http://www.w3.org/XML/1998/namespace', 'http://www.w3.org/2000/xmlns/', 'http://www.w3.org/1998/Math/MathML'];
const RE_PLUGIN_API = /grist-plugin-api(?:\.min)?\.js$/i;

// --------------------------------------------------------------------------
// Adresses
// --------------------------------------------------------------------------

class ErreurRecuperation extends Error {
  constructor(message, code) { super(message); this.code = code; }  // code : refus | plafond | http | cors | reseau | delai
}

function ipv4Interdite(o) {
  const [a, b] = o;
  if (a === 127) return 'boucle locale';
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return 'réseau privé';
  if (a === 169 && b === 254) return 'lien local (métadonnées du nuage comprises)';
  if (a === 0 || (a === 100 && b >= 64 && b <= 127) || a >= 224) return 'adresse non publique';
  return null;
}

/** Raison du refus d'un nom d'hôte, ou null. Sans DNS (le navigateur n'en
 *  donne pas) : on refuse les noms locaux et les adresses IP écrites telles
 *  quelles qui sont privées. La vérification après résolution DNS est faite
 *  par l'outil Python (et par `verifierHote` si on en fournit un). */
function hoteInterdit(hote) {
  let h = String(hote || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!h) return 'adresse sans hôte';
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return 'nom local';
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) return ipv4Interdite(v4.slice(1).map(Number));
  if (/^\d+$/.test(h) || /^0x[0-9a-f]+$/.test(h)) return 'adresse IP sous forme numérique';
  if (h.includes(':')) {
    if (h === '::' || h === '::1') return 'boucle locale';
    const mappe = h.match(/^::ffff:(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (mappe) return ipv4Interdite(mappe.slice(1).map(Number));
    if (/^::ffff:/.test(h)) return 'adresse non publique';
    if (/^f[cd]/.test(h)) return 'réseau privé';
    if (/^fe[89ab]/.test(h)) return 'lien local';
    if (/^ff/.test(h)) return 'adresse non publique';
  }
  return null;
}

/** Adresses jsDelivr qui servent le même fichier qu'une page GitHub. */
function miroirsGithub(url) {
  let u;
  try { u = new URL(url); } catch (e) { return []; }
  const m = u.hostname.match(/^([a-z0-9-]+)\.github\.io$/i);
  if (!m || u.protocol !== 'https:' || u.search) return [];
  const segments = u.pathname.split('/').filter(Boolean);
  let depot = `${m[1]}.github.io`;
  if (segments.length && !/\./.test(segments[0])) depot = segments.shift();
  let chemin = segments.join('/');
  if (!chemin || u.pathname.endsWith('/')) chemin += (chemin ? '/' : '') + 'index.html';
  else if (!/\.[a-z0-9]+$/i.test(segments[segments.length - 1])) chemin += '/index.html';
  // l'adresse GitHub du fichier réellement servi : base des adresses relatives
  const equivalent = `https://${u.hostname}/${depot === `${m[1]}.github.io` ? '' : depot + '/'}${chemin}`;
  return ['gh-pages', 'main', 'master'].map(b => ({ miroir: `https://cdn.jsdelivr.net/gh/${m[1]}/${depot}@${b}/${chemin}`, equivalent }));
}

function sansFragment(u) {
  const i = u.indexOf('#');
  const sans = i < 0 ? u : u.slice(0, i);
  return sans.endsWith('?') ? sans.slice(0, -1) : sans;  // « f.woff2?#iefix » : même fichier
}
function fragmentDe(u) { const i = u.indexOf('#'); return i < 0 ? '' : u.slice(i + 1); }

function absolue(ref, base) {
  ref = (ref || '').trim();
  if (!ref || /^(data:|#|blob:|about:|javascript:|mailto:)/i.test(ref)) return null;
  let u;
  try { u = new URL(ref, base); } catch (e) { return null; }
  return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
}

const MIMES = {
  js: 'application/javascript', mjs: 'application/javascript', css: 'text/css', json: 'application/json',
  html: 'text/html', htm: 'text/html', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  gif: 'image/gif', webp: 'image/webp', ico: 'image/vnd.microsoft.icon', avif: 'image/avif', bmp: 'image/bmp',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', eot: 'application/vnd.ms-fontobject',
  mp3: 'audio/mpeg', mp4: 'video/mp4', webm: 'video/webm', ogg: 'audio/ogg', wav: 'audio/wav', txt: 'text/plain',
  wasm: 'application/wasm',
};
function mimeDeChemin(u) {
  let chemin = '';
  try { chemin = new URL(u).pathname; } catch (e) { /* rien */ }
  const m = chemin.match(/\.([a-z0-9]+)$/i);
  return m ? (MIMES[m[1].toLowerCase()] || null) : null;
}

// --------------------------------------------------------------------------
// Octets
// --------------------------------------------------------------------------

function base64(octets) {
  let s = '';
  for (let i = 0; i < octets.length; i += 0x8000) s += String.fromCharCode.apply(null, octets.subarray(i, i + 0x8000));
  return btoa(s);
}
const utf8 = new TextEncoder();

function decoder(octets, charset) {
  if (octets[0] === 0xef && octets[1] === 0xbb && octets[2] === 0xbf) return new TextDecoder('utf-8').decode(octets.subarray(3));
  for (const c of [charset, 'utf-8']) {
    if (!c) continue;
    try { return new TextDecoder(c, { fatal: true }).decode(octets); } catch (e) { /* suivant */ }
  }
  return new TextDecoder('windows-1252').decode(octets);
}

/** SHA-256 en JavaScript : SubtleCrypto manque hors contexte sécurisé
 *  (page servie en http ailleurs que sur localhost) et dans les modules de
 *  Node 18. Même résultat que SubtleCrypto, un peu plus lent. */
const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);

function sha256Js(octets) {
  const l = octets.length;
  const n = ((l + 9 + 63) >> 6) << 6;
  const m = new Uint8Array(n);
  m.set(octets);
  m[l] = 0x80;
  const dv = new DataView(m.buffer);
  dv.setUint32(n - 8, Math.floor(l / 0x20000000));
  dv.setUint32(n - 4, (l << 3) >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x, k) => (x >>> k) | (x << (32 - k));
  for (let off = 0; off < n; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K256[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  return Array.from(h, x => x.toString(16).padStart(8, '0')).join('');
}

async function sha256Hex(texte) {
  const octets = utf8.encode(texte);
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (subtle) {
    const h = new Uint8Array(await subtle.digest('SHA-256', octets));
    return Array.from(h, b => b.toString(16).padStart(2, '0')).join('');
  }
  return sha256Js(octets);
}

// --------------------------------------------------------------------------
// Récupération : http(s) seulement, plafonds, CORS
// --------------------------------------------------------------------------

class Recuperateur {
  constructor({ fetch: f, plafonds, verifierHote, obtenirBrut } = {}) {
    // obtenirBrut(url, plafond) -> {url, type, charset, octets} : un transport
    // qui fait lui-même les vérifications réseau (outils/embarquer_widgets.py)
    this.brut = obtenirBrut || null;
    this.fetch = f || (globalThis.fetch && globalThis.fetch.bind(globalThis));
    if (!this.fetch && !this.brut) throw new Error('fetch indisponible');
    this.plafonds = { ...PLAFONDS_DEFAUT, ...(plafonds || {}) };
    this.verifierHote = verifierHote || null;
    this.cache = new Map();
    this.demarrer();
  }

  demarrer() {
    this.octets = 0;
    this.octetsDonnees = 0;
    this.nb = 0;
    this.fin = Date.now() + this.plafonds.delaiWidget;
  }

  /** genre : 'ressource' (budget tailleWidget) ou 'donnee' (budget tailleDonnees). */
  async obtenir(url, genre = 'ressource') {
    url = sansFragment(url);
    if (!this.cache.has(url)) this.cache.set(url, this._avecMiroir(url, genre));
    return this.cache.get(url);
  }

  /** Une page GitHub (https://<compte>.github.io/<dépôt>/<chemin>) qui
   *  échoue quand même est retentée par jsDelivr (branches gh-pages, main,
   *  master). jsDelivr sert tout en text/plain : le type vient de l'extension. */
  async _avecMiroir(url, genre) {
    try {
      return await this._obtenir(url, genre);
    } catch (e) {
      if (!(e instanceof ErreurRecuperation) || e.code === 'refus' || e.code === 'plafond') throw e;
      for (const { miroir, equivalent } of miroirsGithub(url)) {
        try {
          const r = await this._obtenir(miroir, genre);
          return { ...r, url: equivalent, type: mimeDeChemin(miroir) || r.type, miroir };
        } catch (e2) { /* miroir suivant */ }
      }
      throw e;
    }
  }

  async _obtenir(url, genre = 'ressource') {
    let u;
    try { u = new URL(url); } catch (e) { throw new ErreurRecuperation('adresse illisible', 'refus'); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new ErreurRecuperation(`schéma refusé : ${u.protocol}`, 'refus');
    if (u.username || u.password) throw new ErreurRecuperation("identifiants dans l'adresse refusés", 'refus');
    const raison = hoteInterdit(u.hostname) || (this.verifierHote && await this.verifierHote(u.hostname));
    if (raison) throw new ErreurRecuperation(`${u.hostname} refusé (${raison})`, 'refus');
    if (this.nb >= this.plafonds.nbRessources) {
      throw new ErreurRecuperation(`plus de ${this.plafonds.nbRessources} ressources pour ce widget`, 'plafond');
    }
    if (Date.now() > this.fin) throw new ErreurRecuperation(`délai de ${this.plafonds.delaiWidget / 1000} s dépassé pour ce widget`, 'delai');
    this.nb += 1;
    const donnee = genre === 'donnee';
    const total = donnee ? this.plafonds.tailleDonnees : this.plafonds.tailleWidget;
    const reste = total - (donnee ? this.octetsDonnees : this.octets);
    if (reste <= 0) throw new ErreurRecuperation(`${donnee ? 'données' : 'widget'} plus gros que ${total / MO} Mo`, 'plafond');
    const compter = (n) => { if (donnee) this.octetsDonnees += n; else this.octets += n; };
    const plafond = Math.min(this.plafonds.tailleRessource, reste);
    if (this.brut) {
      const b = await this.brut(url, plafond);
      if (b.octets.length > plafond) throw new ErreurRecuperation(`ressource plus grosse que ${Math.round(plafond / MO)} Mo`, 'plafond');
      compter(b.octets.length);
      return b;
    }
    const arret = typeof AbortController === 'function' ? new AbortController() : null;
    const minuteur = arret ? setTimeout(() => arret.abort(), Math.min(this.plafonds.delai, Math.max(0, this.fin - Date.now()))) : null;
    let r;
    try {
      // requête simple : mode cors, sans cookie ni en-tête ajouté (pas de preflight)
      r = await this.fetch(url, { mode: 'cors', credentials: 'omit', redirect: 'follow', signal: arret ? arret.signal : undefined });
    } catch (e) {
      clearTimeout(minuteur);
      if (arret && arret.signal.aborted) throw new ErreurRecuperation('délai dépassé', 'delai');
      // un refus CORS et une panne réseau se ressemblent (TypeError) : une
      // requête « no-cors » qui aboutit prouve que c'était CORS
      let cors = false;
      try { await this.fetch(url, { mode: 'no-cors', credentials: 'omit' }); cors = true; } catch (e2) { /* réseau */ }
      throw new ErreurRecuperation(cors ? 'refusé par CORS (pas d\'Access-Control-Allow-Origin)'
        : `échec réseau : ${e && e.message || e}`, cors ? 'cors' : 'reseau');
    }
    try {
      const finale = r.url || url;
      if (finale !== url) {
        const f = new URL(finale);
        const raison2 = hoteInterdit(f.hostname) || (this.verifierHote && await this.verifierHote(f.hostname));
        if (raison2 || (f.protocol !== 'http:' && f.protocol !== 'https:')) {
          throw new ErreurRecuperation(`redirection refusée vers ${f.hostname} (${raison2 || f.protocol})`, 'refus');
        }
      }
      if (r.type === 'opaque' || r.type === 'opaqueredirect') throw new ErreurRecuperation('réponse opaque', 'cors');
      if (r.status !== 200) throw new ErreurRecuperation(`HTTP ${r.status}`, 'http');
      const annonce = Number(r.headers.get('content-length'));
      if (annonce > plafond) throw new ErreurRecuperation(`ressource annoncée à ${Math.round(annonce / MO)} Mo, plafond ${Math.round(plafond / MO)} Mo`, 'plafond');
      const octets = await lirePlafonne(r, plafond);
      compter(octets.length);
      const ct = r.headers.get('content-type') || '';
      let mime = ct.split(';')[0].trim().toLowerCase();
      const cs = ct.match(/charset="?([\w.:-]+)/i);
      if (!mime || mime === 'application/octet-stream' || mime === 'binary/octet-stream') mime = mimeDeChemin(finale) || mime || 'application/octet-stream';
      return { url: finale, type: mime, charset: cs ? cs[1] : null, octets };
    } catch (e) {
      if (arret && arret.signal.aborted && !(e instanceof ErreurRecuperation)) throw new ErreurRecuperation('délai dépassé', 'delai');
      throw e;
    } finally {
      clearTimeout(minuteur);
    }
  }
}

async function lirePlafonne(r, plafond) {
  if (r.body && typeof r.body.getReader === 'function') {
    const lecteur = r.body.getReader();
    const morceaux = [];
    let total = 0;
    for (;;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      total += value.length;
      if (total > plafond) {
        try { lecteur.cancel(); } catch (e) { /* rien */ }
        throw new ErreurRecuperation(`ressource plus grosse que ${Math.round(plafond / MO)} Mo`, 'plafond');
      }
      morceaux.push(value);
    }
    const sortie = new Uint8Array(total);
    let p = 0;
    for (const m of morceaux) { sortie.set(m, p); p += m.length; }
    return sortie;
  }
  const o = new Uint8Array(await r.arrayBuffer());
  if (o.length > plafond) throw new ErreurRecuperation(`ressource plus grosse que ${Math.round(plafond / MO)} Mo`, 'plafond');
  return o;
}

function texteDe(rep) { return decoder(rep.octets, rep.charset); }

function urlData(rep) {
  let mime = rep.type;
  let octets = rep.octets;
  if (mime.startsWith('text/') || ['image/svg+xml', 'application/javascript', 'application/json'].includes(mime)) {
    mime += ';charset=utf-8';
    octets = utf8.encode(texteDe(rep));
  }
  return `data:${mime};base64,${base64(octets)}`;
}

// --------------------------------------------------------------------------
// JavaScript : lecture en lexèmes, sans l'exécuter
// --------------------------------------------------------------------------

const RE_LEX = /([\s\ufeff]+)|(\/\/[^\n\r\u2028\u2029]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\\n\r]|\\[\s\S])*"|'(?:[^'\\\n\r]|\\[\s\S])*')|([A-Za-z_$\u0080-\uffff][\w$\u0080-\uffff]*)|(\.?\d[\w.]*)|(=>|\.\.\.|\?\.|[{}()[\];,<>+\-*%&|^!~?:=./@#\\])/y;
const TYPES_LEX = [null, 'ws', 'com', 'str', 'id', 'num', 'punct'];
const MOTS_AVANT_REGEX = new Set(['return', 'typeof', 'case', 'in', 'of', 'new', 'delete', 'void', 'throw',
  'instanceof', 'yield', 'await', 'else', 'do']);

function regexPermise(prec) {
  if (!prec) return true;
  if (prec[0] === 'punct') return prec[1] !== ')' && prec[1] !== ']';
  if (prec[0] === 'id') return MOTS_AVANT_REGEX.has(prec[1]);
  return false;
}

function finRegex(code, i) {
  let j = i + 1;
  let classe = false;
  const n = code.length;
  while (j < n) {
    const c = code[j];
    if (c === '\n' || c === '\r') return -1;
    if (c === '\\') { j += 2; continue; }
    if (c === '[') classe = true;
    else if (c === ']') classe = false;
    else if (c === '/' && !classe) {
      j += 1;
      while (j < n && /[\w]/.test(code[j])) j += 1;
      return j;
    }
    j += 1;
  }
  return -1;
}

/** Lexèmes significatifs [type, texte, debut, fin] ; types : id, num, punct,
 *  str, tpl (morceau littéral d'un gabarit), regex. Lecture approchée (la
 *  frontière division / regex est devinée), suffisante pour trouver imports
 *  et adresses. */
function lexemesJs(code) {
  const out = [];
  const pile = [];
  const n = code.length;
  let i = 0;
  let prec = null;
  const gabarit = (d) => {
    let j = d;
    while (j < n) {
      const c = code[j];
      if (c === '\\') { j += 2; continue; }
      if (c === '`') { out.push(['tpl', code.slice(d, j), d, j]); return j + 1; }
      if (c === '$' && code[j + 1] === '{') { out.push(['tpl', code.slice(d, j), d, j]); pile.push(0); return j + 2; }
      j += 1;
    }
    out.push(['tpl', code.slice(d, n), d, n]);
    return n;
  };
  while (i < n) {
    const c = code[i];
    if (c === '`') { i = gabarit(i + 1); prec = ['str', '`']; continue; }
    if (c === '/' && code[i + 1] !== '/' && code[i + 1] !== '*' && regexPermise(prec)) {
      const j = finRegex(code, i);
      if (j > 0) { out.push(['regex', code.slice(i, j), i, j]); prec = ['regex', '']; i = j; continue; }
    }
    RE_LEX.lastIndex = i;
    const m = RE_LEX.exec(code);
    if (!m) { i += 1; continue; }
    let t = null;
    for (let g = 1; g <= 6; g++) if (m[g] !== undefined) { t = TYPES_LEX[g]; break; }
    const v = m[0];
    const fin = i + v.length;
    if (t === 'ws' || t === 'com') { i = fin; continue; }
    if (t === 'punct' && pile.length) {
      if (v === '{') pile[pile.length - 1] += 1;
      else if (v === '}') {
        if (pile[pile.length - 1] === 0) { pile.pop(); i = gabarit(fin); prec = ['str', '`']; continue; }
        pile[pile.length - 1] -= 1;
      }
    }
    out.push([t, v, i, fin]);
    prec = [t, v];
    i = fin;
  }
  return out;
}

const ECHAPPEMENTS = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' };
/** Valeur d'un littéral chaîne JavaScript ('…' ou "…"). */
function valeurChaine(lex) {
  return lex.slice(1, -1).replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|\r\n|[\s\S])/g, (m, e) => {
    if ((e[0] === 'u' || e[0] === 'x') && e.length > 1) return String.fromCodePoint(parseInt(e.slice(1).replace(/[{}]/g, ''), 16));
    if (e === '\n' || e === '\r' || e === '\r\n' || e === '\u2028' || e === '\u2029') return '';
    return ECHAPPEMENTS[e] !== undefined ? ECHAPPEMENTS[e] : e;
  });
}

const RE_URL_CODE = /https?:(?:\\?\/){2}[^\s"'`<>\\()]+/g;
// un nom de fichier seul dans une chaîne : 'marker-icon.png', './i18n/fr.json'
// (pas .js : ce sont surtout des noms de modules pour require())
const RE_RELATIF_CODE = /^(?:\.{1,2}\/)?[\w@~%+-][\w@~%+./-]*\.(?:png|jpe?g|gif|svg|webp|ico|json|css|woff2?|ttf|otf|html?)$/i;
const APPELS_RESEAU = { fetch: 'fetch()', XMLHttpRequest: 'XMLHttpRequest', WebSocket: 'WebSocket',
  EventSource: 'EventSource', sendBeacon: 'navigator.sendBeacon', importScripts: 'importScripts',
  Worker: 'Worker', SharedWorker: 'SharedWorker' };

/** Imports d'un script et ce qu'il chargera à l'exécution (manquants). */
function analyserJs(code, dans, module, lx = lexemesJs(code)) {
  const imports = [];
  const manquants = [];
  const vus = new Set();
  const urls = new Map();
  const specs = new Set();
  const cibles = [];
  const n = lx.length;
  for (let k = 0; k < n; k++) {
    const [t, v, d] = lx[k];
    const prec = k ? lx[k - 1] : null;
    const apresPoint = prec && (prec[1] === '.' || prec[1] === '?.');
    // cible littérale d'un appel réseau : fetch('…'), new Request('…'), xhr.open('GET', '…')
    if (t === 'id' && lx[k + 1] && lx[k + 1][1] === '(') {
      const a1 = lx[k + 2], a2 = lx[k + 3], a3 = lx[k + 4];
      if ((v === 'fetch' || (v === 'Request' && prec && prec[1] === 'new')) && a1 && a1[0] === 'str') cibles.push(valeurChaine(a1[1]));
      if (v === 'open' && apresPoint && a1 && a1[0] === 'str' && /^[A-Za-z]+$/.test(valeurChaine(a1[1]))
          && a2 && a2[1] === ',' && a3 && a3[0] === 'str') cibles.push(valeurChaine(a3[1]));
    }
    if (t === 'id' && v === 'import' && !apresPoint) {
      const [s1, s2, s3] = [lx[k + 1], lx[k + 2], lx[k + 3]];
      if (s1 && s1[1] === '(') {
        if (s2 && s2[0] === 'str' && s3 && (s3[1] === ')' || s3[1] === ',')) {
          imports.push({ specificateur: valeurChaine(s2[1]), debut: s2[2], fin: s2[3], genre: 'dynamique' });
          specs.add(s2[2]);
        } else {
          manquants.push({ type: 'import_calcule', dans, detail: "import() dont l'adresse est calculée à l'exécution" });
        }
      } else if (s1 && s1[1] === '.' && s2 && s2[1] === 'meta') {
        if (k + 4 < n && lx[k + 3][1] === '.' && lx[k + 4][1] === 'url') {
          manquants.push({ type: 'import_meta_url', dans, detail: 'import.meta.url : adresse relative au module, sans objet une fois embarqué' });
        }
      } else if (module && s1 && s1[0] === 'str') {
        imports.push({ specificateur: valeurChaine(s1[1]), debut: s1[2], fin: s1[3], genre: 'statique' });
        specs.add(s1[2]);
      }
    } else if (t === 'id' && v === 'from' && module && !apresPoint) {
      const s1 = lx[k + 1];
      if (s1 && s1[0] === 'str') {
        imports.push({ specificateur: valeurChaine(s1[1]), debut: s1[2], fin: s1[3], genre: 'statique' });
        specs.add(s1[2]);
      }
    } else if (t === 'id' && Object.prototype.hasOwnProperty.call(APPELS_RESEAU, v)
               && !(prec && (prec[1] === 'function' || prec[1] === 'class'))) {
      const nom = APPELS_RESEAU[v];
      if (!vus.has(nom)) {
        vus.add(nom);
        const genre = v.includes('Worker') || v === 'importScripts' ? 'worker' : 'appel_dynamique';
        manquants.push({ type: genre, dans, detail: `${nom} : ce que le script charge à l'exécution n'est pas embarqué` });
      }
    } else if (t === 'id' && v === 'WebAssembly' && !apresPoint && !vus.has('wasm')) {
      vus.add('wasm');
      manquants.push({ type: 'wasm', dans, detail: "WebAssembly : refusé par la CSP des artefacts (pas de 'wasm-unsafe-eval')" });
    } else if (t === 'id' && (v === 'eval' || v === 'Function') && !apresPoint && lx[k + 1] && lx[k + 1][1] === '('
               && !vus.has('eval') && (v === 'eval' || (prec && prec[1] === 'new'))
               && !(lx[k + 2] && lx[k + 2][0] === 'str' && /^return this;?$/.test(valeurChaine(lx[k + 2][1])))) {
      vus.add('eval');
      manquants.push({ type: 'eval', dans, detail: `${v === 'eval' ? 'eval()' : 'new Function()'} : refusé par la CSP `
        + "(pas de 'unsafe-eval') ; le widget peut échouer s'il en dépend (ex. Vue 2 qui compile ses gabarits dans la page)" });
    } else if ((t === 'str' || t === 'tpl') && !specs.has(d)) {
      if (t === 'str' && !(lx[k + 1] && lx[k + 1][1] === ':')) {
        const rel = valeurChaine(v);
        if (RE_RELATIF_CODE.test(rel) && !urls.has(rel)) urls.set(rel, 'ressource_relative_dans_le_code');
      }
      for (let u of v.match(RE_URL_CODE) || []) {
        u = u.replace(/\\\//g, '/').replace(/[.,;]+$/, '');
        if (ESPACES_DE_NOMS.some(e => u.startsWith(e)) || urls.has(u)) continue;
        urls.set(u, /\{[zxys]\}/.test(u) ? 'tuiles_carte' : 'adresse_dans_le_code');
      }
    }
  }
  const tri = [...urls.entries()].sort((a, b) => {
    const ka = [a[1] !== 'tuiles_carte', a[1], a[0]];
    const kb = [b[1] !== 'tuiles_carte', b[1], b[0]];
    for (let i = 0; i < 3; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1;
    return 0;
  });
  const plafond = 40;
  tri.some(([u, genre], i) => {
    if (i === plafond) {
      manquants.push({ type: 'adresse_dans_le_code', dans, detail: `et ${tri.length - plafond} autres adresses dans le code` });
      return true;
    }
    manquants.push({ type: genre, url: u, dans, detail: genre === 'ressource_relative_dans_le_code'
      ? "chemin relatif écrit dans le code : chargé depuis le serveur du widget si le script s'en sert"
      : "adresse écrite dans le code : chargée seulement si le script s'en sert" });
    return false;
  });
  return { imports, manquants, cibles };
}

const RE_SOURCEMAP = /(?:\/\/[#@]\s*sourceMappingURL=[^\s]*|\/\*[#@]\s*sourceMappingURL=[^*]*\*\/)/g;

/** Rend un script sûr à écrire entre <script> et <\/script>. */
function jsPourPage(code) {
  code = code.replace(RE_SOURCEMAP, '').replace(/<\/(script)/gi, '<\\/$1');
  // sinon « <\!-- … <script » fait basculer l'analyseur HTML dans un état où
  // le <\/script> suivant ne ferme plus le script
  if (/<script/i.test(code) && code.includes('<\!--')) code = code.split('<\!--').join('<\\!--');
  return code;
}

// --------------------------------------------------------------------------
// CSS
// --------------------------------------------------------------------------

const RE_CSS_JETONS = /("(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*')|\/\*[\s\S]*?\*\//g;
const RE_CSS_URL = /url\(\s*(?:"((?:[^"\\]|\\[\s\S])*)"|'((?:[^'\\]|\\[\s\S])*)'|([^)'"\s]*))\s*\)/gi;
const RE_CSS_IMPORT = /@import\s+(?:url\(\s*["']?([^"')]*)["']?\s*\)|"([^"]*)"|'([^']*)')\s*([^;]*);/gi;

async function remplacerAsync(texte, re, fn) {
  const morceaux = [];
  let pos = 0;
  re.lastIndex = 0;
  for (const m of texte.matchAll(re)) {
    morceaux.push(texte.slice(pos, m.index), await fn(m));
    pos = m.index + m[0].length;
  }
  morceaux.push(texte.slice(pos));
  return morceaux.join('');
}

// --------------------------------------------------------------------------
// HTML : lecture balise par balise
// --------------------------------------------------------------------------

const TEXTE_BRUT = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'noscript', 'noembed', 'noframes', 'iframe']);
const RE_ATTR = /([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;

function decoderEntites(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt|#39);?/gi, (m, e) => {
    const l = e.toLowerCase();
    if (l[0] === '#') return String.fromCodePoint(l[1] === 'x' ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10));
    return { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' }[l];
  });
}
function echapperAttr(s) { return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;'); }

/** Balises d'un document HTML : [{nom, debut, fin (après >), attrs:[{nom, valeur, brut}], contenu?:{debut, fin}, finElement}] */
function balisesHtml(html) {
  const balises = [];
  const n = html.length;
  let i = 0;
  while (i < n) {
    const lt = html.indexOf('<', i);
    if (lt < 0) break;
    if (html.startsWith('<\!--', lt)) {
      const f = html.indexOf('-->', lt + 4);
      i = f < 0 ? n : f + 3;
      continue;
    }
    if (html[lt + 1] === '!' || html[lt + 1] === '?') {
      const f = html.indexOf('>', lt);
      i = f < 0 ? n : f + 1;
      continue;
    }
    const m = /^<(\/?)([a-zA-Z][^\s\/>]*)/.exec(html.slice(lt, lt + 64));
    if (!m) { i = lt + 1; continue; }
    // fin de balise : premier > hors guillemets
    let j = lt + m[0].length;
    let q = null;
    while (j < n) {
      const c = html[j];
      if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") {
        // un guillemet ne compte qu'en valeur d'attribut (après =)
        let k = j - 1;
        while (k > lt && /\s/.test(html[k])) k -= 1;
        if (html[k] === '=') q = c;
      } else if (c === '>') break;
      j += 1;
    }
    const fin = Math.min(j + 1, n);
    const nom = m[2].toLowerCase();
    if (m[1]) { balises.push({ nom, fermante: true, debut: lt, fin }); i = fin; continue; }
    const brutAttrs = html.slice(lt + m[0].length, j);
    const attrs = [];
    RE_ATTR.lastIndex = 0;
    let a;
    while ((a = RE_ATTR.exec(brutAttrs))) {
      const v = a[2] !== undefined ? a[2] : a[3] !== undefined ? a[3] : a[4];
      attrs.push({ nom: a[1].toLowerCase(), valeur: v === undefined ? '' : decoderEntites(v), brut: a[0], present: true });
    }
    const b = { nom, debut: lt, fin, attrs, autoFermante: /\/\s*$/.test(brutAttrs) };
    balises.push(b);
    i = fin;
    if (TEXTE_BRUT.has(nom) && !b.autoFermante) {
      const re = new RegExp(`</${nom}(?=[\\s/>])`, 'ig');
      re.lastIndex = fin;
      const f = re.exec(html);
      const finContenu = f ? f.index : n;
      const gt = f ? html.indexOf('>', finContenu) : n - 1;
      b.contenu = { debut: fin, fin: finContenu };
      b.finElement = gt < 0 ? n : gt + 1;
      i = b.finElement;
    }
  }
  return balises;
}

function attr(b, nom) { const a = b.attrs.find(x => x.nom === nom); return a ? a.valeur : null; }
function aAttr(b, nom) { return b.attrs.some(x => x.nom === nom); }

/** Réécrit une balise ouvrante : `modifs` {nom: valeur|null (retirer)}. */
function reecrireBalise(html, b, modifs) {
  const vus = new Set();
  const parts = [];
  for (const a of b.attrs) {
    if (Object.prototype.hasOwnProperty.call(modifs, a.nom)) {
      if (vus.has(a.nom)) continue;
      vus.add(a.nom);
      if (modifs[a.nom] !== null) parts.push(`${a.nom}="${echapperAttr(modifs[a.nom])}"`);
    } else parts.push(a.brut);
  }
  for (const [k, v] of Object.entries(modifs)) if (!vus.has(k) && v !== null) parts.push(`${k}="${echapperAttr(v)}"`);
  const tete = html.slice(b.debut, b.debut + 1 + b.nom.length);
  return `${tete}${parts.length ? ' ' + parts.join(' ') : ''}${b.autoFermante ? ' /' : ''}>`;
}

// --------------------------------------------------------------------------
// L'embarqueur d'une page
// --------------------------------------------------------------------------

class Embarqueur {
  constructor(recup) {
    this.recup = recup;
    this.manquants = [];
    this.echecsCors = [];
    this.ressources = [];
    this.donnees = [];
    this.cibles = new Set();   // adresses littérales d'appels réseau, telles qu'écrites
    this.origine = null;       // adresse de la page du widget, requête comprise
    this._cles = new Set();
  }

  noter(analyse) {
    for (const e of analyse.manquants) this.manque(e.type, e.url, e.dans, e.detail);
    for (const c of analyse.cibles || []) this.cibles.add(c);
  }

  manque(type, url, dans, detail) {
    const e = { type, dans, detail };
    if (url) e.url = url;
    const cle = JSON.stringify([type, url || null, dans, detail]);
    if (!this._cles.has(cle)) { this._cles.add(cle); this.manquants.push(e); }
  }

  async charger(url, dans, role) {
    try {
      const r = await this.recup.obtenir(url);
      if (!this.ressources.some(x => x.url === url)) this.ressources.push({ url, role, octets: r.octets.length, type: r.type, ...(r.miroir ? { miroir: r.miroir } : {}) });
      return r;
    } catch (e) {
      if (!(e instanceof ErreurRecuperation)) throw e;
      this.manque('ressource_inaccessible', url, dans, `${role} non récupéré : ${e.message}`);
      if (e.code === 'cors' && !this.echecsCors.some(x => x.url === url)) this.echecsCors.push({ url, dans, role });
      return null;
    }
  }

  async data(url, dans, role) {
    const r = await this.charger(url, dans, role);
    return r ? urlData(r) : null;
  }

  // -- CSS ----------------------------------------------------------------

  async css(css, base, profondeur = 0) {
    css = css.replace(RE_CSS_JETONS, (m, chaine) => chaine || '').replace(RE_SOURCEMAP, '');
    css = await remplacerAsync(css, RE_CSS_IMPORT, async (m) => {
      const ref = [m[1], m[2], m[3]].find(g => g !== undefined);
      const media = m[4].trim();
      const u = absolue(ref, base);
      if (!u) return m[0];
      if (profondeur > 8) { this.manque('ressource_inaccessible', u, base, '@import trop imbriqué'); return ''; }
      const r = await this.charger(u, base, 'feuille de style importée');
      if (!r) return '';
      const dedans = await this.css(texteDe(r), r.url, profondeur + 1);
      if (media && !/^(layer|supports)/i.test(media)) return `@media ${media}{${dedans}}`;
      if (media) this.manque('ressource_partielle', u, base, `@import ${media} : condition ignorée`);
      return dedans;
    });
    return remplacerAsync(css, RE_CSS_URL, async (m) => {
      const ref = ([m[1], m[2], m[3]].find(g => g !== undefined) || '').replace(/\\/g, '');
      const u = absolue(ref, base);
      if (!u) return m[0];
      const frag = fragmentDe(u);
      const d = await this.data(sansFragment(u), base, 'ressource de feuille de style');
      if (d === null) return 'url()';
      return `url("${d}${frag ? '#' + frag : ''}")`;
    });
  }

  // -- modules ES : réunis en un seul script -----------------------------

  async modules(code, base, carte) {
    const analyse = analyserJs(code, base, true);
    this.noter(analyse);
    // sans import ni export, le module reste tel quel ; sauf si la page a une
    // requête (?scene=…) : le lieur donne alors aux modules un `location` qui
    // la porte (en srcdoc, location.search est vide)
    if (!analyse.imports.length && !/\bexport\b/.test(code) && !this.origineARequete()) return { js: code, css: '' };
    const lieur = new Lieur(this, carte);
    const id = await lieur.ajouter(code, base, true);
    return { js: lieur.sortie(id), css: lieur.css.join('\n') };
  }

  // -- page -----------------------------------------------------------------

  async page(url) {
    const r = await this.recup.obtenir(url);  // la page elle-même : son échec est une erreur
    this.ressources.push({ url, role: 'page', octets: r.octets.length, type: r.type, ...(r.miroir ? { miroir: r.miroir } : {}) });
    if (!r.type.includes('html') && !r.type.includes('xml')) {
      throw new ErreurRecuperation(`la page du widget n'est pas du HTML (${r.type})`, 'http');
    }
    const html = texteDe(r);
    const balises = balisesHtml(html);
    this.origine = r.url;
    try {  // une redirection (…/atlas -> …/atlas/) peut perdre la requête : on la reprend de l'adresse du widget
      const o = new URL(r.url), s = new URL(url);
      if (!o.search && s.search) { o.search = s.search; this.origine = o.href; }
    } catch (e) { /* tel quel */ }
    let base = r.url;
    const bBase = balises.find(b => b.nom === 'base' && aAttr(b, 'href'));
    if (bBase) base = new URL(attr(bBase, 'href'), base).href;
    const modifs = [];  // [debut, fin, texte]
    const carte = {};
    for (const b of balises) {
      if (b.nom === 'script' && (attr(b, 'type') || '').trim().toLowerCase() === 'importmap' && b.contenu) {
        try {
          const imp = JSON.parse(html.slice(b.contenu.debut, b.contenu.fin)).imports || {};
          for (const [k, v] of Object.entries(imp)) carte[k] = new URL(v, base).href;
        } catch (e) { this.manque('module_nu', null, base, "carte d'imports illisible"); }
        modifs.push([b.debut, b.finElement, '']);
      }
    }
    let apiPlacee = false;
    const differes = [];
    let feuilles = 0;
    for (const b of balises) {
      if (b.fermante) continue;
      if (b.nom === 'base') { modifs.push([b.debut, b.fin, '']); continue; }
      if (b.nom === 'script') {
        if ((attr(b, 'type') || '').trim().toLowerCase() === 'importmap') continue;
        await this.script(html, b, base, carte, modifs, differes, () => apiPlacee, v => { apiPlacee = v; });
        continue;
      }
      if (b.nom === 'link') {
        const rel = (attr(b, 'rel') || '').toLowerCase().split(/\s+/);
        const href = attr(b, 'href');
        if (rel.includes('stylesheet') && href && !rel.includes('alternate')) {
          const u = absolue(href, base);
          const rr = u ? await this.charger(u, base, 'feuille de style') : null;
          if (!rr) { modifs.push([b.debut, b.fin, '']); continue; }
          const media = attr(b, 'media');
          const css = await this.css(texteDe(rr), rr.url);
          modifs.push([b.debut, b.fin, `<style${media ? ` media="${echapperAttr(media)}"` : ''}>${css.replace(/<\/(style)/gi, '<\\/$1')}</style>`]);
          feuilles += 1;
        } else {
          // preload, modulepreload, icon, manifest, preconnect… : rien à
          // charger dans une page autonome
          modifs.push([b.debut, b.fin, '']);
        }
        continue;
      }
      if (b.nom === 'style' && b.contenu) {
        const css = await this.css(html.slice(b.contenu.debut, b.contenu.fin), base);
        modifs.push([b.contenu.debut, b.contenu.fin, css.replace(/<\/(style)/gi, '<\\/$1')]);
      }
      const m = await this.attributs(b, base);
      if (m) modifs.push([b.debut, b.fin, reecrireBalise(html, b, m)]);
    }
    if (!apiPlacee) {
      const tete = balises.find(b => b.nom === 'head' && !b.fermante) || balises.find(b => b.nom === 'html' && !b.fermante);
      const pos = tete ? tete.fin : (html.match(/^\s*<!doctype[^>]*>/i) || [''])[0].length;
      modifs.push([pos, pos, BALISE_PLUGIN_API]);
      this.manque('plugin_api_absente', null, base,
        'la page ne charge pas grist-plugin-api.js par une balise : emplacement ajouté en tête');
    }
    await this.precharger(url, base);
    {
      // toujours : le stockage du navigateur est refusé à une page sans
      // origine (srcdoc sans allow-same-origin) ; les données, s'il y en a
      const tete = balises.find(b => b.nom === 'head' && !b.fermante) || balises.find(b => b.nom === 'html' && !b.fermante);
      const pos = tete ? tete.fin : (html.match(/^\s*<!doctype[^>]*>/i) || [''])[0].length;
      // avant tout script, y compris l'emplacement de grist-plugin-api
      modifs.unshift([pos, pos, `<script data-lecteur-intercepteur>${jsPourPage(intercepteur(this.donnees, this.origine))}<\/script>`]);
    }
    if (differes.length) {
      // un script externe « defer » ou « async » s'exécute après la lecture
      // du document ; écrit dans la page, il s'exécuterait tout de suite : on
      // le déplace en fin de corps
      const fins = balises.filter(b => b.fermante && b.nom === 'body');
      const pos = fins.length ? fins[fins.length - 1].debut : html.length;
      modifs.push([pos, pos, differes.join('')]);
    }
    return appliquer(html, modifs);
  }

  origineARequete() {
    try { const u = new URL(this.origine); return !!(u.search || u.hash); } catch (e) { return false; }
  }

  /** Télécharge les données que le widget lira à l'exécution : valeurs
   *  http(s) des paramètres de son adresse, cibles littérales de fetch / XHR
   *  (relatives : résolues contre l'adresse de la page). */
  async precharger(url, base) {
    const voulues = [];
    const ajouter = (u) => { if (u && !voulues.includes(u) && !RE_PLUGIN_API.test(u.split('?')[0])) voulues.push(u); };
    try {
      for (const v of new URL(url).searchParams.values()) if (/^https?:\/\//i.test(v.trim())) ajouter(absolue(v.trim(), base));
    } catch (e) { /* adresse illisible : rien */ }
    for (const c of this.cibles) ajouter(absolue(c, this.origine || base));
    // styles de carte (MapLibre / Mapbox) écrits dans le code : la carte
    // n'affiche rien, pas même les couches du widget, tant que son style ne
    // s'est pas chargé
    for (const m of this.manquants) if (m.type === 'adresse_dans_le_code' && m.url && RE_STYLE_CARTE.test(m.url)) ajouter(m.url);
    for (const u of voulues) {
      try {
        const r = await this.recup.obtenir(u, 'donnee');
        const texte = /^text\/|json|xml|javascript|csv|svg/.test(r.type);
        const d = { url: u, type: r.type, encodage: texte ? 'texte' : 'base64', corps: texte ? texteDe(r) : base64(r.octets) };
        if (texte) {
          const hl = styleCarteHorsLigne(d.corps);
          if (hl) { d.corps = hl; d.transforme = 'style_carte_hors_ligne'; }
        }
        this.donnees.push(d);
      } catch (e) {
        if (!(e instanceof ErreurRecuperation)) throw e;
        this.manque('donnee_inaccessible', u, base, `donnée non récupérée : ${e.message}`);
        if (e.code === 'cors' && !this.echecsCors.some(x => x.url === u)) this.echecsCors.push({ url: u, dans: base, role: 'donnée' });
      }
    }
    // ce qui est servi n'est plus manquant
    const servies = new Set(this.donnees.map(d => d.url));
    this.manquants = this.manquants.filter(m => !m.url || !servies.has(absolue(m.url, this.origine || base) || m.url));
  }

  async script(html, b, base, carte, modifs, differes, apiPlacee, placer) {
    const src = attr(b, 'src');
    const typ = (attr(b, 'type') || '').trim().toLowerCase();
    const finEl = b.finElement || b.fin;
    let chemin = '';
    if (src) { try { chemin = new URL(src, base).pathname; } catch (e) { chemin = src; } }
    if (aAttr(b, ATTR_PLUGIN_API)) { placer(true); return; }
    if (src && RE_PLUGIN_API.test(chemin)) {
      modifs.push([b.debut, finEl, apiPlacee() ? '' : BALISE_PLUGIN_API]);
      placer(true);
      return;
    }
    if (aAttr(b, 'nomodule')) { modifs.push([b.debut, finEl, '']); return; }  // jamais exécuté par un navigateur qui connaît les modules
    const estModule = typ === 'module';
    const classique = ['', 'text/javascript', 'application/javascript', 'text/ecmascript', 'application/ecmascript', 'module'].includes(typ);
    let code;
    let dans;
    if (src) {
      const u = absolue(src, base);
      if (!u) return;
      const rr = await this.charger(u, base, estModule ? 'module' : 'script');
      if (!rr) { modifs.push([b.debut, finEl, '<\!-- lecteur-grist : script non embarqué (voir manquants) -->']); return; }
      code = texteDe(rr);
      dans = rr.url;
    } else {
      if (!classique) return;  // gabarit, données JSON… : laissé tel quel
      code = b.contenu ? html.slice(b.contenu.debut, b.contenu.fin) : '';
      dans = base;
    }
    const garder = b.attrs.filter(a => !['src', 'integrity', 'crossorigin', 'referrerpolicy', 'defer', 'async', 'charset'].includes(a.nom));
    const ouvrante = `<script${garder.length ? ' ' + garder.map(a => a.brut).join(' ') : ''}>`;
    if (!classique) { modifs.push([b.debut, finEl, `${ouvrante}${jsPourPage(code)}<\/script>`]); return; }
    let css = '';
    if (estModule) {
      ({ js: code, css } = await this.modules(code, dans, carte));
    } else {
      const a = analyserJs(code, dans, false);
      this.noter(a);
      // un script classique ne peut pas être réuni avec ce qu'il importe
      for (const i of a.imports) {
        let u = i.specificateur;
        try { u = new URL(i.specificateur, dans).href; } catch (e) { /* tel quel */ }
        this.manque('import_dynamique', u, dans, "import() depuis un script classique : module non embarqué");
      }
      if (!src) return;  // script écrit dans la page : rien à réécrire
    }
    const nouveau = `${css ? `<style>${css.replace(/<\/(style)/gi, '<\\/$1')}</style>` : ''}${ouvrante}${jsPourPage(code)}<\/script>`;
    if (src && !estModule && (aAttr(b, 'defer') || aAttr(b, 'async'))) {
      modifs.push([b.debut, finEl, '']);
      differes.push(nouveau);
    } else {
      modifs.push([b.debut, finEl, nouveau]);
    }
  }

  async attributs(b, base) {
    const m = {};
    if (aAttr(b, 'style')) {
      const s = attr(b, 'style');
      const n = await this.css(s, base);
      if (n !== s) m.style = n;
    }
    const table = {
      img: ['src'], source: ['src'], video: ['poster', 'src'], audio: ['src'], track: ['src'], input: ['src'],
      image: ['href', 'xlink:href'], use: ['href', 'xlink:href'], feimage: ['href', 'xlink:href'],
    };
    if (table[b.nom]) {
      const srcset = attr(b, 'srcset');
      let src = attr(b, 'src');
      if (srcset !== null) {
        m.srcset = null;
        const candidats = srcset.split(',').map(c => c.trim().split(/\s+/)[0]).filter(Boolean);
        if (candidats.length && !src && (b.nom === 'img' || b.nom === 'source')) { src = candidats[candidats.length - 1]; m.src = src; }
      }
      for (const nom of table[b.nom]) {
        const ref = nom === 'src' && m.src !== undefined ? m.src : attr(b, nom);
        if (!ref) continue;
        const u = absolue(ref, base);
        if (!u) continue;
        const frag = fragmentDe(u);
        const d = await this.data(sansFragment(u), base, `<${b.nom} ${nom}>`);
        m[nom] = d ? d + (frag ? '#' + frag : '') : '';
      }
    }
    if (['iframe', 'frame', 'object', 'embed'].includes(b.nom)) {
      for (const nom of ['src', 'data']) {
        const u = absolue(attr(b, nom) || '', base);
        if (u) {
          this.manque('cadre_externe', u, base, `<${b.nom}> vers une page externe : non embarquable`);
          m[nom] = 'about:blank';
        }
      }
    }
    return Object.keys(m).length ? m : null;
  }
}

function appliquer(texte, modifs) {
  modifs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = [];
  let pos = 0;
  for (const [d, f, t] of modifs) {
    if (d < pos) continue;  // chevauchement : la première modification l'emporte
    out.push(texte.slice(pos, d), t);
    pos = f;
  }
  out.push(texte.slice(pos));
  return out.join('');
}

// --------------------------------------------------------------------------
// Intercepteur : sert les données préchargées à fetch et XMLHttpRequest
// --------------------------------------------------------------------------
// Écrit en tête de la page embarquée, avant tout script. Une requête dont
// l'adresse (résolue contre l'adresse d'origine du widget : en srcdoc la base
// est about:srcdoc) est dans la table reçoit la donnée ; les autres partent
// comme avant (et la CSP les bloque).

const RE_STYLE_CARTE = /\/styles?\/|style\.json(\?|$)/i;

/** Un style de carte MapLibre/Mapbox (version 8) rendu utilisable hors ligne :
 *  les sources à tuiles ou à adresse (qui ne viendront pas) et les couches qui
 *  en dépendent sont retirées, avec le relief et les icônes ; restent le fond
 *  (background) et les sources dont les données sont écrites dans le style.
 *  Les couches ajoutées ensuite par le widget (GeoJSON) s'afficheront sur ce
 *  fond. Rend null si ce n'est pas un style. */
function styleCarteHorsLigne(texte) {
  let st;
  try { st = JSON.parse(texte); } catch (e) { return null; }
  if (!st || st.version !== 8 || !st.sources || !Array.isArray(st.layers)) return null;
  const gardees = {};
  for (const [k, src] of Object.entries(st.sources)) {
    if (src && !src.url && !src.tiles && (src.type !== 'geojson' || typeof src.data === 'object')) gardees[k] = src;
  }
  st.sources = gardees;
  st.layers = st.layers.filter(l => l.type === 'background' || (l.source && gardees[l.source]));
  if (st.terrain && !gardees[st.terrain.source]) delete st.terrain;
  delete st.sprite;
  return JSON.stringify(st);
}

function intercepteur(donnees, origine) {
  const table = {};
  for (const d of donnees) table[d.url] = { t: d.type, e: d.encodage, c: d.corps };
  return `(function () {
  "use strict";
  // localStorage / sessionStorage : une page sans origine lève SecurityError
  // à la simple lecture ; on leur substitue un stockage en mémoire
  function memoire() {
    var m = new Map();
    return {
      get length() { return m.size; },
      key: function (i) { var k = Array.from(m.keys())[i]; return k === undefined ? null : k; },
      getItem: function (k) { k = String(k); return m.has(k) ? m.get(k) : null; },
      setItem: function (k, v) { m.set(String(k), String(v)); },
      removeItem: function (k) { m.delete(String(k)); },
      clear: function () { m.clear(); },
    };
  }
  ["localStorage", "sessionStorage"].forEach(function (n) {
    try { void self[n]; } catch (e) {
      try { Object.defineProperty(self, n, { value: memoire(), configurable: true }); } catch (e2) { /* rien */ }
    }
  });
  var T = ${JSON.stringify(table)};
  if (!Object.keys(T).length) return;
  var ORIGINE = ${JSON.stringify(origine || '')};
  function trouver(u) {
    var a;
    try { a = new URL(String(u && u.url ? u.url : u), ORIGINE).href; } catch (e) { return null; }
    return T[a] || T[a.split("#")[0]] || null;
  }
  function corps(d) {
    if (d.e !== "base64") return d.c;
    var b = atob(d.c), o = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) o[i] = b.charCodeAt(i);
    return o;
  }
  self.__lecteurDonnees = { trouver: trouver, origine: ORIGINE, nombre: Object.keys(T).length };
  var f0 = self.fetch;
  self.fetch = function (entree, init) {
    var d = trouver(entree);
    if (d) return Promise.resolve(new Response(corps(d), { status: 200, statusText: "OK", headers: { "content-type": d.t } }));
    return f0.apply(this, arguments);
  };
  var X = self.XMLHttpRequest;
  if (!X) return;
  var open0 = X.prototype.open, send0 = X.prototype.send;
  X.prototype.open = function (methode, u) {
    this.__lecteur = trouver(u);
    this.__lecteurUrl = u;
    return open0.apply(this, arguments);
  };
  X.prototype.send = function () {
    var d = this.__lecteur, x = this;
    if (!d) return send0.apply(this, arguments);
    var c = corps(d), texte = typeof c === "string" ? c : new TextDecoder().decode(c), rep;
    switch (x.responseType) {
      case "json": try { rep = JSON.parse(texte); } catch (e) { rep = null; } break;
      case "arraybuffer": rep = typeof c === "string" ? new TextEncoder().encode(c).buffer : c.buffer; break;
      case "blob": rep = new Blob([c], { type: d.t }); break;
      default: rep = texte;
    }
    var v = function (k, val) { Object.defineProperty(x, k, { configurable: true, get: function () { return val; } }); };
    v("readyState", 4); v("status", 200); v("statusText", "OK"); v("response", rep);
    v("responseURL", new URL(String(this.__lecteurUrl), ORIGINE).href);
    if (!x.responseType || x.responseType === "text") v("responseText", texte);
    x.getResponseHeader = function (n) { return String(n).toLowerCase() === "content-type" ? d.t : null; };
    x.getAllResponseHeaders = function () { return "content-type: " + d.t + "\\r\\n"; };
    setTimeout(function () {
      x.dispatchEvent(new Event("readystatechange"));
      x.dispatchEvent(new ProgressEvent("load"));
      x.dispatchEvent(new ProgressEvent("loadend"));
    }, 0);
  };
})();`;
}

// --------------------------------------------------------------------------
// Lieur de modules ES : un seul script, sans outil externe
// --------------------------------------------------------------------------
// Chaque module devient une fonction qui remplit son objet d'exports
// (accesseurs : les liaisons restent vivantes) ; les imports deviennent des
// appels à __r(id). Couvre import/export statiques (défaut, nommés, espace de
// noms, réexports, export *), import('littéral'), JSON, CSS et images
// importés. Hors champ (signalé) : await de premier niveau, export par
// déstructuration.

class Lieur {
  constructor(emb, carte) {
    this.emb = emb;
    this.carte = carte;
    this.ids = new Map();   // url -> id
    this.defs = [];         // [id, source de la fonction]
    this.css = [];
    this.n = 0;
  }

  resoudre(spec, base) {
    if (Object.prototype.hasOwnProperty.call(this.carte, spec)) return this.carte[spec];
    if (/^(\.{0,2}\/|https?:\/\/)/.test(spec)) return new URL(spec, base).href;
    const prefixes = Object.keys(this.carte).filter(p => p.endsWith('/') && spec.startsWith(p)).sort((a, b) => b.length - a.length);
    return prefixes.length ? new URL(spec.slice(prefixes[0].length), this.carte[prefixes[0]]).href : null;
  }

  async dependance(spec, base) {
    const cible = this.resoudre(spec, base);
    if (!cible) { this.emb.manque('module_nu', spec, base, 'spécificateur nu sans carte d\'imports : non embarqué'); return null; }
    if (this.ids.has(cible)) return this.ids.get(cible);
    const r = await this.emb.charger(cible, base, 'module importé');
    if (!r) return null;
    const final = r.url;
    if (this.ids.has(final)) { this.ids.set(cible, this.ids.get(final)); return this.ids.get(final); }
    if (r.type.includes('css')) {
      this.css.push(await this.emb.css(texteDe(r), final));
      return this.enregistrer(cible, final, '');
    }
    if (r.type.includes('json')) {
      return this.enregistrer(cible, final, `__d("default", () => __j);\nconst __j = ${texteDe(r).trim() || 'null'};`);
    }
    if (!/javascript|ecmascript|text\/plain/.test(r.type)) {
      return this.enregistrer(cible, final, `__d("default", () => ${JSON.stringify(urlData(r))});`);
    }
    return this.ajouter(texteDe(r), final, false, cible);
  }

  enregistrer(cible, final, corps) {
    const id = `m${this.n++}`;
    this.ids.set(cible, id);
    this.ids.set(final, id);
    this.defs.push([id, corps]);
    return id;
  }

  async ajouter(code, base, entree, cible = base) {
    const id = `m${this.n++}`;
    this.ids.set(cible, id);
    this.ids.set(base, id);
    const place = this.defs.length;
    this.defs.push([id, '']);
    this.defs[place][1] = await this.transformer(code, base, entree);
    return id;
  }

  async transformer(code, base, entree) {
    const lx = lexemesJs(code);
    if (!entree) {
      this.emb.noter(analyserJs(code, base, true, lx));
    }
    const modifs = [];
    const exports = [];   // [nom exporté, expression]
    const etoiles = [];
    let nImp = 0;
    let profondeur = 0;
    let dansFonction = 0;  // approximation : accolades ouvertes
    const n = lx.length;
    const fin = (k) => (lx[k] && lx[k][1] === ';' ? lx[k][3] : lx[k - 1][3]);
    const lireClause = (k, stop) => {  // { a, b as c } -> [[local, exporté]]
      const paires = [];
      k += 1;  // après {
      while (k < n && lx[k][1] !== '}') {
        const a = lx[k][0] === 'str' ? valeurChaine(lx[k][1]) : lx[k][1];
        let b = a;
        if (lx[k + 1] && lx[k + 1][1] === 'as') { b = lx[k + 2][0] === 'str' ? valeurChaine(lx[k + 2][1]) : lx[k + 2][1]; k += 2; }
        paires.push([a, b]);
        k += 1;
        if (lx[k] && lx[k][1] === ',') k += 1;
      }
      return [paires, k + 1];
    };
    for (let k = 0; k < n; k++) {
      const [t, v, d] = lx[k];
      if (t === 'punct') {
        if (v === '{' || v === '(' || v === '[') profondeur += 1;
        else if (v === '}' || v === ')' || v === ']') profondeur -= 1;
        continue;
      }
      if (t === 'id' && v === 'await' && profondeur === 0) {
        this.emb.manque('module_non_empaquete', base, base, 'await de premier niveau : module non réuni, le widget échouera sans doute');
      }
      if (t !== 'id' || (k && (lx[k - 1][1] === '.' || lx[k - 1][1] === '?.'))) continue;
      if (v === 'import') {
        const s1 = lx[k + 1];
        if (!s1) continue;
        if (s1[1] === '(') {
          const s2 = lx[k + 2], s3 = lx[k + 3];
          if (s2 && s2[0] === 'str' && s3 && s3[1] === ')') {
            const dep = await this.dependance(valeurChaine(s2[1]), base);
            modifs.push([d, s3[3], dep ? `Promise.resolve().then(() => __r(${JSON.stringify(dep)}))`
              : 'Promise.reject(new Error("module non embarqué"))']);
          }
          continue;
        }
        if (s1[1] === '.' || profondeur !== 0) continue;
        // déclaration d'import
        let j = k + 1;
        let defaut = null, espace = null, nommes = [];
        if (lx[j][0] === 'str') { /* import 'x' */ } else {
          if (lx[j][0] === 'id' && lx[j][1] !== 'from') { defaut = lx[j][1]; j += 1; if (lx[j] && lx[j][1] === ',') j += 1; }
          if (lx[j] && lx[j][1] === '*') { espace = lx[j + 2][1]; j += 3; }
          if (lx[j] && lx[j][1] === '{') { [nommes, j] = lireClause(j); }
          if (lx[j] && lx[j][1] === 'from') j += 1;
        }
        const sp = lx[j];
        if (!sp || sp[0] !== 'str') continue;
        let e = j + 1;
        if (lx[e] && (lx[e][1] === 'with' || lx[e][1] === 'assert') && lx[e + 1] && lx[e + 1][1] === '{') {
          while (e < n && lx[e][1] !== '}') e += 1;
          e += 1;
        }
        const dep = await this.dependance(valeurChaine(sp[1]), base);
        const v2 = `__i${nImp++}`;
        const lignes = [`const ${v2} = ${dep ? `__r(${JSON.stringify(dep)})` : '{}'};`];
        if (defaut) lignes.push(`const ${defaut} = ${v2}.default;`);
        if (espace) lignes.push(`const ${espace} = ${v2};`);
        if (nommes.length) lignes.push(`const {${nommes.map(([a, b]) => `${JSON.stringify(a)}: ${b}`).join(', ')}} = ${v2};`);
        modifs.push([d, fin(e), lignes.join(' ')]);
        k = e;
        continue;
      }
      if (v === 'export' && profondeur === 0) {
        const s1 = lx[k + 1];
        if (!s1) continue;
        if (s1[1] === 'default') {
          const s2 = lx[k + 2];
          const s3 = lx[k + 3];
          const estAsync = s2 && s2[1] === 'async' && s3 && s3[1] === 'function';
          const decl = s2 && (s2[1] === 'function' || s2[1] === 'class' || estAsync);
          if (decl) {
            let q = k + (estAsync ? 4 : 3);
            if (lx[q] && lx[q][1] === '*') q += 1;
            if (lx[q] && lx[q][0] === 'id' && lx[q][1] !== 'extends') {
              modifs.push([d, s2[2], '']);
              exports.push(['default', lx[q][1]]);
              continue;
            }
          }
          modifs.push([d, s1[3], 'const __defaut =']);
          exports.push(['default', '__defaut']);
          continue;
        }
        if (s1[1] === '{' || s1[1] === '*') {
          let paires = [];
          let j;
          let espace = null;
          if (s1[1] === '{') [paires, j] = lireClause(k + 1);
          else if (lx[k + 2] && lx[k + 2][1] === 'as') { espace = lx[k + 3][0] === 'str' ? valeurChaine(lx[k + 3][1]) : lx[k + 3][1]; j = k + 4; } else j = k + 2;
          if (lx[j] && lx[j][1] === 'from' && lx[j + 1] && lx[j + 1][0] === 'str') {
            const dep = await this.dependance(valeurChaine(lx[j + 1][1]), base);
            const v2 = `__i${nImp++}`;
            const e = j + 2;
            modifs.push([d, fin(e), `const ${v2} = ${dep ? `__r(${JSON.stringify(dep)})` : '{}'};`]);
            if (s1[1] === '*' && !espace) etoiles.push(v2);
            else if (espace) exports.push([espace, v2]);
            else for (const [a, b] of paires) exports.push([b, `${v2}[${JSON.stringify(a)}]`]);
            k = e;
          } else {
            modifs.push([d, fin(j), '']);
            for (const [a, b] of paires) exports.push([b, a]);
            k = j;
          }
          continue;
        }
        // export const|let|var|function|class|async function
        modifs.push([d, s1[2], '']);
        let q = k + 1;
        if (lx[q][1] === 'async') q += 1;
        if (lx[q][1] === 'function' || lx[q][1] === 'class') {
          q += 1;
          if (lx[q] && lx[q][1] === '*') q += 1;
          if (lx[q] && lx[q][0] === 'id') exports.push([lx[q][1], lx[q][1]]);
          continue;
        }
        if (['const', 'let', 'var'].includes(lx[q][1])) {
          q += 1;
          let prof = 0;
          let attendNom = true;
          while (q < n) {
            const [tt, vv] = lx[q];
            if (attendNom) {
              if (tt === 'id') exports.push([vv, vv]);
              else { this.emb.manque('module_non_empaquete', base, base, 'export par déstructuration : noms exportés non repris'); }
              attendNom = false;
            } else if (tt === 'punct' && '([{'.includes(vv)) prof += 1;
            else if (tt === 'punct' && ')]}'.includes(vv)) { if (prof === 0) break; prof -= 1; }
            else if (prof === 0 && vv === ',') attendNom = true;
            else if (prof === 0 && (vv === ';' || (tt === 'id' && (vv === 'export' || vv === 'import')))) break;
            q += 1;
          }
        }
      }
    }
    const corps = appliquer(code, modifs);
    const tete = exports.map(([nom, expr]) => `__d(${JSON.stringify(nom)}, () => ${expr});`).join('\n');
    const queue = etoiles.map(v => `__etoile(${v});`).join('\n');
    return `${tete}\n${corps}\n${queue}`;
  }

  sortie(entree) {
    const defs = this.defs.map(([id, corps]) => `${JSON.stringify(id)}: function (__e, __r, __d, __etoile, location) {"use strict";\n${corps}\n}`).join(',\n');
    return `/* modules réunis par embarqueur-widgets.js */
const __defs = {
${defs}
};
const __cache = {};
// en srcdoc, location est about:srcdoc : les modules voient l'adresse d'origine du widget
const __lieu = (() => {
  let u;
  const vrai = typeof self !== "undefined" && self.location ? self.location : undefined;
  try { u = new URL(${JSON.stringify(this.emb.origine || '')}); } catch (e) { return vrai; }
  const champs = new Set(["href", "origin", "protocol", "host", "hostname", "port", "pathname", "search", "hash"]);
  return new Proxy(vrai || {}, {
    get(t, k) {
      if (champs.has(k)) return u[k];
      if (k === "toString" || k === Symbol.toPrimitive) return () => u.href;
      const v = Reflect.get(t, k);
      return typeof v === "function" ? v.bind(t) : v;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
})();
function __r(id) {
  if (__cache[id]) return __cache[id];
  const e = __cache[id] = Object.create(null);
  Object.defineProperty(e, Symbol.toStringTag, {value: "Module"});
  const d = (n, g) => Object.defineProperty(e, n, {get: g, enumerable: true, configurable: true});
  const etoile = (m) => { for (const k of Object.keys(m)) if (k !== "default" && !(k in e)) d(k, () => m[k]); };
  __defs[id](e, __r, d, etoile, __lieu);
  return e;
}
__r(${JSON.stringify(entree)});
`;
  }
}

// --------------------------------------------------------------------------
// Widgets et documents
// --------------------------------------------------------------------------

function horodatage(maintenant) {
  return (maintenant ? maintenant() : new Date()).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** Embarque un widget. Ne lève que si la page elle-même est inaccessible. */
async function embarquerWidget(url, options = {}) {
  const recup = options.recuperateur || new Recuperateur(options);
  recup.demarrer();
  const emb = new Embarqueur(recup);
  const html = await emb.page(url);
  return {
    version: VERSION_FORMAT,
    source: url,
    recupere_le: horodatage(options.maintenant),
    sha256: await sha256Hex(html),
    html,
    manquants: emb.manquants,
    echecs_cors: emb.echecsCors,
    miroirs: emb.ressources.filter(x => x.miroir).map(x => ({ url: x.url, miroir: x.miroir })),
    donnees: emb.donnees,
    ressources: emb.ressources,  // pour le rapport ; à ne pas ranger dans le document
  };
}

/** Ce qu'on range dans le document : la valeur sans le détail des ressources. */
function valeurARanger(resultat) {
  const { ressources, ...v } = resultat;  // eslint-disable-line no-unused-vars
  return v;
}

function estBuilder(vue, url) {
  const ids = [vue.widgetId, vue.widgetDef && vue.widgetDef.widgetId, url].filter(Boolean).join(' ');
  const o = vue.widgetOptions;
  return ids.includes('custom-widget-builder') || !!(o && typeof o === 'object' && (typeof o._html === 'string' || typeof o._js === 'string'));
}

/** Lit la configuration d'une section custom (`_grist_Views_section.options`). */
function lireSection(optionsJson) {
  let options = {};
  try { options = optionsJson ? JSON.parse(optionsJson) : {}; } catch (e) { options = {}; }
  if (!options || typeof options !== 'object') options = {};
  const cv = options.customView;
  let vue = {};
  try { vue = typeof cv === 'string' ? (cv ? JSON.parse(cv) : {}) : (cv && typeof cv === 'object' ? cv : {}); } catch (e) { vue = {}; }
  if (!vue || typeof vue !== 'object') vue = {};
  const url = vue.url || (vue.widgetDef && vue.widgetDef.url) || null;
  const existant = vue[CLE] && typeof vue[CLE] === 'object' ? vue[CLE] : null;
  let genre, detail;
  if (url && /^data:/i.test(url)) { genre = 'data'; detail = 'adresse data: : code déjà dans le document'; }
  else if (url && /^https?:/i.test(url)) {
    if (estBuilder(vue, url)) { genre = 'builder'; detail = 'Custom widget builder : son code est dans le document, sa page est à embarquer'; }
    else { genre = 'externe'; detail = 'hébergé ailleurs : à embarquer'; }
  } else if (url) { genre = 'autre'; detail = 'adresse ni http(s) ni data: : ignorée'; }
  else if (estBuilder(vue, url)) { genre = 'builder'; detail = 'Custom widget builder sans adresse'; }
  else { genre = 'sans_source'; detail = 'ni adresse ni code'; }
  return { options, vue, url, genre, detail, existant, valable: !!(existant && existant.source === url) };
}

/** Rend la chaîne `options` avec la copie hors ligne rangée dans customView. */
function ecrireSection(optionsJson, valeur) {
  const { options, vue } = lireSection(optionsJson);
  const cv = options.customView;
  const nouvelle = { ...vue, [CLE]: valeur };
  return JSON.stringify({ ...options, customView: typeof cv === 'object' && cv !== null ? nouvelle : JSON.stringify(nouvelle) });
}

/** La copie hors ligne utilisable pour une section, ou null. `sectionsParId`
 *  (id -> chaîne options) sert à suivre un renvoi `ref`. Une copie dont la
 *  `source` n'est plus l'adresse du widget est périmée (Grist garde la clé
 *  quand on change de widget). */
function copieValable(optionsJson, sectionsParId = {}) {
  const { url, existant } = lireSection(optionsJson);
  if (!existant || existant.source !== url) return null;
  if (typeof existant.html === 'string') return existant;
  if (existant.ref !== undefined && sectionsParId[existant.ref] !== undefined) {
    const cible = lireSection(sectionsParId[existant.ref]).existant;
    if (cible && cible.source === url && typeof cible.html === 'string') return cible;
  }
  return null;
}

function manquantsBloquants(manquants) { return (manquants || []).filter(m => !MANQUANTS_INFORMATIFS.has(m.type)); }

/** Embarque tous les widgets d'un document.
 *  sections : [{section: id, options: chaîne JSON de _grist_Views_section.options, page?, titre?}]
 *  options : celles d'embarquerWidget, plus {dedupliquer, rafraichir, exclure: [motifs], surProgres(ligne)}
 *  Rend {resultats: {id: valeur à ranger (ou absent)}, lignes: [...], bilan}. */
async function embarquerDocument(sections, options = {}) {
  const recup = options.recuperateur || new Recuperateur(options);
  const resultats = {};
  const lignes = [];
  const deja = new Map();
  const exclure = options.exclure || [];
  for (const s of sections) {
    const lu = lireSection(s.options);
    const ligne = { section: s.section, page: s.page || null, titre: s.titre || null, url: lu.url, genre: lu.genre, detail: lu.detail };
    lignes.push(ligne);
    const aFaire = lu.genre === 'externe' || lu.genre === 'builder';
    if (!aFaire || !lu.url) {
      ligne.etat = lu.genre === 'data' ? 'data' : 'sans_objet';
      ligne.action = `rien (${lu.detail})`;
    } else if (lu.valable && !options.rafraichir) {
      deja.set(lu.url, deja.get(lu.url) || s.section);
      ligne.etat = 'garde';
      ligne.action = 'gardé (déjà embarqué)';
      ligne.manquants = lu.existant.manquants || [];
    } else if (exclure.some(m => lu.url.includes(m) || globVersRegex(m).test(lu.url))) {
      ligne.etat = 'exclu';
      ligne.action = 'exclu';
    } else if (options.dedupliquer && deja.has(lu.url)) {
      resultats[s.section] = { version: VERSION_FORMAT, source: lu.url, recupere_le: horodatage(options.maintenant), ref: deja.get(lu.url) };
      ligne.etat = 'renvoi';
      ligne.action = `renvoie à la section ${deja.get(lu.url)}`;
      ligne.octets_ajoutes = 0;
    } else {
      try {
        const r = await embarquerWidget(lu.url, { ...options, recuperateur: recup });
        resultats[s.section] = valeurARanger(r);
        deja.set(lu.url, deja.get(lu.url) || s.section);
        ligne.etat = 'embarque';
        ligne.action = 'embarqué';
        ligne.octets_ajoutes = utf8.encode(r.html).length;
        ligne.ressources = r.ressources.length;
        ligne.octets_telecharges = r.ressources.reduce((a, x) => a + x.octets, 0);
        ligne.sha256 = r.sha256;
        ligne.manquants = r.manquants;
        ligne.echecs_cors = r.echecs_cors;
      } catch (e) {
        if (!(e instanceof ErreurRecuperation)) throw e;
        ligne.etat = 'impossible';
        ligne.raison = e.message;
        ligne.code = e.code;
        ligne.action = `échec : ${e.message}`;
      }
    }
    if (options.surProgres) options.surProgres(ligne);
  }
  return { resultats, lignes, bilan: bilan(lignes) };
}

function globVersRegex(m) {
  return new RegExp('^' + m.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
}

/** Couverture : ce qui tournera hors ligne, et ce qui non. */
function bilan(lignes) {
  const b = { widgets: lignes.length, complets: [], avec_manquants: [], renvois: [], impossibles: [], exclus: [],
    data: [], sans_objet: [], builder: [] };
  for (const w of lignes) {
    const ident = { section: w.section, page: w.page || null, url: w.url };
    if (w.genre === 'builder') b.builder.push(ident);
    if (w.etat === 'embarque' || w.etat === 'garde') {
      const bl = manquantsBloquants(w.manquants);
      if (bl.length) {
        b.avec_manquants.push({ ...ident, manquants: [...new Set(bl.map(m => m.type))].sort(),
          detail: bl.map(m => m.url || m.detail).slice(0, 8) });
      } else b.complets.push(ident);
    } else if (w.etat === 'impossible') b.impossibles.push({ ...ident, raison: w.raison });
    else if (w.etat === 'renvoi') b.renvois.push(ident);
    else if (w.etat === 'exclu') b.exclus.push(ident);
    else if (w.etat === 'data') b.data.push(ident);
    else b.sans_objet.push(ident);
  }
  return b;
}

return { VERSION_FORMAT, CLE, ATTR_PLUGIN_API, BALISE_PLUGIN_API, PLAFONDS_DEFAUT, MANQUANTS_INFORMATIFS, ErreurRecuperation, hoteInterdit, miroirsGithub, sha256Hex, Recuperateur, texteDe, urlData, lexemesJs, valeurChaine, analyserJs, jsPourPage, RE_CSS_URL, RE_CSS_IMPORT, balisesHtml, styleCarteHorsLigne, intercepteur, embarquerWidget, valeurARanger, lireSection, ecrireSection, copieValable, manquantsBloquants, embarquerDocument, bilan };
})();
