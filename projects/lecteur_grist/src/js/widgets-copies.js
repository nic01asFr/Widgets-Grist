   Le recuperateur (outils/embarqueur-widgets.js, recopie dans la page entre
   les marqueurs embarqueur:debut/fin) telecharge la page d'un widget et ses
   ressources, et rend la meme copie que l'outil Python. Il ne sert que hors
   de l'artefact : la page y a une origine opaque et une CSP sans connect-src,
   aucun fetch ne passerait. */
/* *.github.io, raw.githubusercontent.com, cdn.jsdelivr.net/gh repondent
   Access-Control-Allow-Origin: * (verifie le 24/09/2026) : un widget qui y est
   heberge se recupere toujours depuis le lecteur ; un echec y est une anomalie
   du recuperateur, pas une limite du site. */
function hoteGithub(url){
  try{
    const u = new URL(url);
    return /(^|\.)github\.io$/i.test(u.hostname) || u.hostname === 'raw.githubusercontent.com' ||
      (u.hostname === 'cdn.jsdelivr.net' && u.pathname.startsWith('/gh/'));
  }catch(e){ return false; }
}
/* =========================================================================
   Acces reseau pour les widgets
   Tout ce que le lecteur va chercher lui-meme sur le web pour un widget
   (sonde de l'adresse, recuperation d'une copie hors ligne) passe par
   `ReseauWidgets`. Aujourd'hui : le fetch du navigateur (soumis a CORS).
   Demain, servi par un serveur : un relais cote serveur (meme signature
   que fetch), qui passe CORS et peut refuser les adresses privees. Le
   widget lui-meme, charge dans son cadre, fait ses propres requetes.
     fetch(url, options)   -> Response
     disponible()          -> le lecteur peut-il aller sur le reseau
   ========================================================================= */
const ReseauWidgets = {
  nom: 'fetch du navigateur',
  fetch(url, options){ return fetch(url, options); },
  disponible(){ return !EN_ARTEFACT && typeof fetch === 'function' && navigator.onLine !== false; },
};
function recuperateur(){
  const E = window.embarquerWidget || (window.EmbarqueurWidgets && window.EmbarqueurWidgets.embarquerWidget);
  return typeof E === 'function' ? E : null;
}
function reseauUtilisable(){
  return ReseauWidgets.disponible() && !!recuperateur();
}

/* =========================================================================
   Copies des widgets gardees par ce navigateur (IndexedDB)
   Un widget externe qui a tourne une fois par son adresse, sur une machine
   connectee, est recupere en arriere-plan (meme recuperateur, meme format
   que la copie rangee dans le document) et garde ici : hors ligne, il tourne
   depuis cette copie, sans rien demander. Rien ne sort : c'est le stockage
   du navigateur, propre a ce fichier (Chrome et Edge : a tous les fichiers
   locaux ; Firefox : a ce fichier). Dans le bac a sable de l'Atelier, pas de
   stockage : la page s'en passe. Jamais pour une adresse qui porte un jeton.
   ========================================================================= */
const CacheNavigateur = (() => {
  const BASE = 'lecteur-grist', MAGASIN = 'widgets';
  const index = new Map();   // adresse normalisee -> { recupere_le, source }
  let ouverture = null;
  function ouvrir(){
    if(ouverture) return ouverture;
    ouverture = new Promise((ok, ko) => {
      let r;
      try{ r = indexedDB.open(BASE, 1); }catch(e){ ko(e); return; }
      r.onupgradeneeded = () => r.result.createObjectStore(MAGASIN);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
      r.onblocked = () => ko(new Error('base bloquée'));
    }).catch(e => { ouverture = Promise.resolve(null); return null; });
    return ouverture;
  }
  function requete(mode, f){
    return ouvrir().then(db => db && new Promise((ok, ko) => {
      const t = db.transaction(MAGASIN, mode);
      const r = f(t.objectStore(MAGASIN));
      t.oncomplete = () => ok(r && r.result);
      t.onerror = () => ko(t.error);
      t.onabort = () => ko(t.error);
    }));
  }
  return {
    index,
    async charger(){
      try{
        const tout = await requete('readonly', s => s.getAll());
        index.clear();
        (tout || []).forEach(c => { if(c && c.source) index.set(normaliserUrl(c.source), { recupere_le: c.recupere_le, source: c.source }); });
      }catch(e){}
      return index;
    },
    async lire(url){
      try{ return (await requete('readonly', s => s.get(normaliserUrl(url)))) || null; }catch(e){ return null; }
    },
    async ecrire(url, copie){
      if(urlPorteSecret(url)) return false;
      try{
        await requete('readwrite', s => s.put(copie, normaliserUrl(url)));
        index.set(normaliserUrl(url), { recupere_le: copie.recupere_le, source: copie.source || url });
        return true;
      }catch(e){ console.warn('copie non gardée dans ce navigateur :', e); return false; }
    },
    async oublier(){
      try{ await requete('readwrite', s => s.clear()); index.clear(); return true; }catch(e){ return false; }
    },
  };
})();
function copieNavigateurConnue(url){ return url ? CacheNavigateur.index.get(normaliserUrl(url)) || null : null; }
/* au plus une recuperation d'arriere-plan a la fois, une par adresse et par
   session ; une copie de moins de 7 jours n'est pas refaite */
const miseEnCacheFaite = new Set();
let fileMiseEnCache = Promise.resolve();
function garderCopieNavigateur(url){
  if(!url || !/^https?:/i.test(url) || urlPorteSecret(url) || !reseauUtilisable()) return;
  const k = normaliserUrl(url);
  if(miseEnCacheFaite.has(k)) return;
  miseEnCacheFaite.add(k);
  const connue = copieNavigateurConnue(url);
  if(connue && connue.recupere_le && Date.now() - Date.parse(connue.recupere_le) < 7 * 86400e3) return;
  fileMiseEnCache = fileMiseEnCache.then(async () => {
    try{
      const E = recuperateur();
      const r = await E(url, { fetch: (u, o) => ReseauWidgets.fetch(u, o) });
      const M = window.EmbarqueurWidgets;
      const copie = (M && M.valeurARanger && r && r.html) ? M.valeurARanger(r) : ((r && r.copie) || r);
      if(!copie || typeof copie.html !== 'string' || !copie.html) return;
      await CacheNavigateur.ecrire(url, { version: 1, ...copie, source: copie.source || url, recupere_le: copie.recupere_le || new Date().toISOString() });
      majCouvertureBarre();
    }catch(e){ console.info('copie hors ligne non gardée pour', masquerUrl(url), ':', masquerTexte(e && e.message || e)); }
  });
}

/* =========================================================================
   Sonder une adresse avant d'y charger un widget
   Un cadre qui ne se charge pas ne dit rien a la page qui le contient (page
   d'erreur du navigateur, meme origine opaque). Le lecteur demande donc
   d'abord la page : en CORS (GitHub Pages, jsDelivr, la plupart des
   hebergeurs statiques repondent « * ») il voit le statut et le type ; sinon
   une requete opaque (no-cors) dit au moins si l'hote repond. Le resultat
   est garde pour la session.
   ========================================================================= */
const sondes = new Map();
// le reseau change : les sondes de la session ne valent plus
window.addEventListener('online', () => sondes.clear());
window.addEventListener('offline', () => sondes.clear());
function adresseLocale(u){
  let h;
  try{ h = new URL(u).hostname.replace(/^\[|\]$/g, ''); }catch(e){ return false; }
  return /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|::1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/i.test(h) || /\.(local|localhost|internal|lan)$/i.test(h);
}
function avecDelai(promesse, ms){
  let t;
  return Promise.race([promesse, new Promise((_, ko) => { t = setTimeout(() => ko(Object.assign(new Error('délai'), { delai: true })), ms); })])
    .finally(() => clearTimeout(t));
}
function sonderAdresse(url, forcer){
  const k = normaliserUrl(url);
  if(!forcer && sondes.has(k)) return sondes.get(k);
  const p = (async () => {
    if(EN_ARTEFACT) return { etat: 'hors-ligne', raison: 'page servie par l’Atelier, sans accès réseau' };
    if(navigator.onLine === false) return { etat: 'hors-ligne', raison: 'le navigateur est hors ligne' };
    if(!ReseauWidgets.disponible()) return { etat: 'ok', cors: false };
    let hote = '';
    try{ hote = new URL(url).host; }catch(e){ return { etat: 'injoignable', raison: 'adresse illisible' }; }
    try{
      const r = await avecDelai(ReseauWidgets.fetch(url, { credentials: 'omit', cache: 'no-cache', redirect: 'follow' }), 12000);
      const type = (r.headers.get('content-type') || '').toLowerCase();
      if(!r.ok) return { etat: 'http', injoignable: true, statut: r.status,
                         raison: `${hote} répond ${r.status}${r.statusText ? ' ' + r.statusText : ''}` + (r.status === 404 ? ' (page introuvable)' : '') };
      if(!type || /html|xml/.test(type)) return { etat: 'ok', cors: true };
      // servie sans type HTML (jsDelivr, raw.githubusercontent.com : text/plain) :
      // un cadre l'afficherait en texte ; le lecteur l'execute depuis son code
      const texte = await r.text();
      if(/<(!doctype|html|head|body|script)\b/i.test(texte)) return { etat: 'texte', type, html: texte, url: r.url || url };
      return { etat: 'http', injoignable: true, raison: `${hote} ne sert pas une page HTML (${type})` };
    }catch(e){
      if(e && e.delai) return { etat: 'injoignable', injoignable: true, raison: `${hote} ne répond pas (12 s)` };
      try{
        await avecDelai(ReseauWidgets.fetch(url, { mode: 'no-cors', credentials: 'omit', cache: 'no-cache' }), 12000);
        return { etat: 'ok', cors: false };
      }catch(e2){
        const raison = adresseLocale(url)
          ? `${hote} désigne une machine locale ou privée, qui ne répond pas ici (l’adresse vaut sur la machine où le document a été fait)`
          : (e2 && e2.delai) ? `${hote} ne répond pas (12 s)`
          : `${hote} injoignable : nom inconnu, connexion refusée, certificat refusé ou réseau coupé`;
        return { etat: 'injoignable', injoignable: true, raison };
      }
    }
  })();
  sondes.set(k, p);
  return p;
}
/* L'adresse que Grist donne au cadre (WidgetFrame._urlWithAccess) : celle
   du widget, plus access, readonly et les preferences du document. */
function preferencesDocument(){
  let reglages = {}, fuseau = null;
  try{
    const d = q("SELECT * FROM _grist_DocInfo LIMIT 1")[0] || {};
    fuseau = d.timezone || null;
    reglages = JSON.parse(d.documentSettings || '{}') || {};
  }catch(e){}
  const langue = (navigator.language || 'fr').replace('_', '-');
  // valeurs par defaut de Grist (CustomView._buildIFrame) : en-US, USD, UTC
  return { culture: reglages.locale || 'en-US', language: langue, timeZone: fuseau || 'UTC', currency: reglages.currency || 'USD' };
}
function adresseDuCadre(url, acces){
  try{
    const u = new URL(url);
    u.searchParams.append('access', acces);
    u.searchParams.append('readonly', 'false');
    Object.entries(preferencesDocument()).forEach(([k, v]) => u.searchParams.append(k, v));
    return u.href;
  }catch(e){ return url; }
}

function poserCopie(section, copie){
  modifierCustomView(section, cv => {
    const wo = lireWidgetOptions(cv);
    if(wo && wo[CLE_HORS_LIGNE] !== undefined){ delete wo[CLE_HORS_LIGNE]; cv.widgetOptions = Object.keys(wo).length ? wo : null; }
    cv[CLE_HORS_LIGNE] = { version: 1, source: copie.source, recupere_le: copie.recupere_le || new Date().toISOString(),
                           sha256: copie.sha256 || null, html: copie.html, manquants: Array.isArray(copie.manquants) ? copie.manquants : [] };
    if(copie.miroir) cv[CLE_HORS_LIGNE].miroir = copie.miroir;
  });
  const vivante = currentSections.find(c => c.id === section.id);
  if(vivante) vivante.options = section.options;
}
function sectionsARecuperer(){
  return q("SELECT * FROM _grist_Views_section WHERE parentKey IN ('custom', 'custom.calendar')")
    .map(s => ({ section: s, info: analyserWidget(s) }))
    .filter(w => w.info.type === 'externe' && /^https?:/i.test(w.info.url) && !urlPorteSecret(w.info.url));
}
let recuperationEnCours = false;
let dernierBilan = null;
/* recupere chaque adresse une fois, et pose la copie dans toutes les
   sections qui l'utilisent ; rend le bilan */
async function recupererWidgets(liste, surProgres){
  const E = reseauUtilisable() ? recuperateur() : null;
  if(!E && !liste.some(w => copieNavigateurConnue(w.info.url))) throw new Error('récupérateur absent de la page');
  const parUrl = new Map();
  liste.forEach(w => {
    const k = normaliserUrl(w.info.url);
    if(!parUrl.has(k)) parUrl.set(k, { url: w.info.url, sections: [] });
    parUrl.get(k).sections.push(w.section);
  });
  const bilan = { recuperes: [], echecs: [], total: parUrl.size };
  let i = 0;
  for(const { url, sections } of parUrl.values()){
    if(surProgres) surProgres(i, parUrl.size, url);
    try{
      if(!E) throw new Error('pas de réseau');
      const r = await E(url, { fetch: (u, o) => ReseauWidgets.fetch(u, o) });
      const M = window.EmbarqueurWidgets;
      const copie = (M && M.valeurARanger && r && r.html) ? M.valeurARanger(r) : ((r && r.copie) || r);
      if(!copie || typeof copie.html !== 'string' || !copie.html) throw new Error((r && (r.erreur || r.message)) || 'aucune page rendue');
      sections.forEach(s => poserCopie(s, { ...copie, source: copie.source || url }));
      bilan.recuperes.push({ url, sections: sections.map(s => s.title || '#' + s.id), manquants: copie.manquants || [],
                             echecsCors: Array.isArray(r.echecs_cors) ? r.echecs_cors : [], miroir: r.miroir || null });
    }catch(e){
      // pas de reseau, ou echec : la copie gardee par ce navigateur fait l'affaire
      const nav = await CacheNavigateur.lire(url);
      if(nav && typeof nav.html === 'string' && nav.html){
        sections.forEach(s => poserCopie(s, { ...nav, source: nav.source || url }));
        bilan.recuperes.push({ url, sections: sections.map(s => s.title || '#' + s.id), manquants: nav.manquants || [],
                               echecsCors: [], miroir: null, depuisNavigateur: nav.recupere_le || '?' });
        i++;
        continue;
      }
      const msg = (e && e.message) || String(e);
      const cors = (e && e.code === 'cors') || /cors|failed to fetch|networkerror|load failed/i.test(msg) || (e && e.name === 'TypeError');
      bilan.echecs.push({ url, raison: msg, cors, github: hoteGithub(url), sections: sections.map(s => s.title || '#' + s.id) });
    }
    i++;
  }
  if(surProgres) surProgres(i, parUrl.size, null);
  return bilan;
}
async function lancerRecuperation(liste, progresEl){
  if(recuperationEnCours || !liste.length) return;
  recuperationEnCours = true;
  try{
    dernierBilan = await recupererWidgets(liste, (i, n, url) => {
      if(progresEl) progresEl.textContent = url ? `Récupération ${i + 1}/${n} : ${url}` : `Récupération terminée (${n} adresse${n > 1 ? 's' : ''}).`;
    });
  }catch(e){
    dernierBilan = { recuperes: [], echecs: [{ url: '', raison: e.message, cors: false, sections: [] }], total: 0 };
  }finally{
    recuperationEnCours = false;
  }
  rafraichirAffichage();
}
function construireBilan(bilan){
  const el = document.createElement('div');
  el.className = 'widgets-bilan';
  const c = couvertureWidgets();
  const p = t => { const d = document.createElement('div'); d.textContent = masquerTexte(t); el.appendChild(d); return d; };
  p(`Bilan : ${c.fonctionnent}/${c.total} widgets fonctionnent ici ; ${bilan.recuperes.length} adresse${bilan.recuperes.length > 1 ? 's' : ''} récupérée${bilan.recuperes.length > 1 ? 's' : ''}` +
    (bilan.echecs.length ? ` ; ${bilan.echecs.length} échec${bilan.echecs.length > 1 ? 's' : ''}.` : '.') +
    (bilan.recuperes.length ? ' Les copies sont dans le document : « Enregistrer .grist » les garde, et le fichier enregistré tourne ensuite sans réseau, dans l’Atelier compris.' : ''));
  bilan.recuperes.forEach(r => {
    const bloq = normaliserManquants(r.manquants).filter(m => !MANQUANTS_INFORMATIFS.has(m.type));
    if(bloq.length) p(`${r.url} : récupéré, mais sans ${bloq.slice(0, 3).map(texteManquant).join(' ; ')}${bloq.length > 3 ? '…' : ''}.`);
    if(r.echecsCors && r.echecsCors.length) p(`${r.url} : ${r.echecsCors.length} ressource${r.echecsCors.length > 1 ? 's' : ''} refusée${r.echecsCors.length > 1 ? 's' : ''} par CORS ` +
      '(le site ne se laisse pas lire depuis une page locale) : outils/embarquer_widgets.py les récupère, ou un pack.');
  });
  bilan.recuperes.filter(r => r.depuisNavigateur).forEach(r => { p(`${r.url} : copie reprise de ce navigateur (du ${r.depuisNavigateur}).`).className = 'widgets-note'; });
  bilan.recuperes.filter(r => r.miroir).forEach(r => { p(`${r.url} : récupéré par le miroir ${r.miroir}.`).className = 'widgets-note'; });
  bilan.echecs.forEach(e => p(`${e.url || 'récupération'} : échec (${e.raison}). ` + (e.github
    ? 'Hébergé sur GitHub, qui autorise cette lecture : c’est une anomalie du récupérateur, à signaler avec ce message. Réessayer.'
    : e.cors
    ? 'Le site refuse d’être lu depuis une page ouverte en local (CORS) : passer le document dans outils/embarquer_widgets.py (secours, sur une machine qui a Internet), ou importer un pack.'
    : 'Réessayer, ou passer par outils/embarquer_widgets.py, ou importer un pack.')));
  return el;
}
/* redessine ce qui est a l'ecran (page courante ou mode Donnees) */
function rafraichirAffichage(){
  if(document.querySelector('.en-edition')){ setTimeout(rafraichirAffichage, 500); return; }
  majCouvertureBarre();
  if(ongletDonnees) renderDataBrowser(ongletDonnees);
  else if(vueCourante != null) loadView(vueCourante);
}
function allerALaSection(viewId, sectionId){
  const item = document.querySelector(`#viewList .view-item[data-view-id="${viewId}"]`);
  if(item) item.click(); else loadView(viewId);
  const bloc = document.getElementById('sec-' + sectionId);
  if(!bloc) return;
  const detail = bloc.querySelector('.section-detail');
  if(detail) detail.classList.add('open');
  bloc.scrollIntoView({ block: 'start' });
  bloc.classList.add('flash');
  setTimeout(() => bloc.classList.remove('flash'), 1200);
}
/* =========================================================================
