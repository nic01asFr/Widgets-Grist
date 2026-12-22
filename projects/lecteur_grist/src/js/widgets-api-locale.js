   Remplacant local de grist-plugin-api.js, injecte dans les widgets qui
   tournent en srcdoc (embarques, Builder, copies hors ligne). Le vrai script
   se charge depuis docs.getgrist.com : bloque dans l'artefact, et contraire a
   « rien ne sort du navigateur » en local. Celui-ci reprend le comportement
   de app/plugin/grist-plugin-api.ts : memes messages, meme decodage
   (decodeObject : Reference, ReferenceList, GristDate...), memes regles
   (onRecord ignore rowId 'new', onRecords veut dataChange, onOptions veut
   settings), mappings mis en cache et mapColumnNames identique.
   Cette fonction n'est jamais appelee dans la page : son texte est recopie
   dans le widget. Elle ne doit donc dependre de rien d'exterieur.
   ========================================================================= */
function gristPluginApiLocal(){
  if(window.grist && window.grist.__local) return;
  /* le cadre n'a pas d'origine : localStorage lève une SecurityError. Calque : lecture synchrone depuis l'amorce
     fournie par la page hôte, écritures relayées à l'hôte qui les garde. */
  ['localStorage', 'sessionStorage'].forEach(nom => {
    let natif = true;
    try{ window[nom].getItem('__lecteur'); }catch(_){ natif = false; }
    if(natif) return;
    const persiste = nom === 'localStorage';
    const mem = new Map(persiste ? Object.entries(window.__lecteurLS || {}) : []);
    const poster = m => { if(persiste) try{ window.parent.postMessage({ lecteurLS: m }, '*'); }catch(_){} };
    const st = {
      get length(){ return mem.size; },
      key: i => { const k = [...mem.keys()][i]; return k === undefined ? null : k; },
      getItem: k => mem.has(String(k)) ? mem.get(String(k)) : null,
      setItem: (k, v) => { mem.set(String(k), String(v)); poster({ op: 'set', k: String(k), v: String(v) }); },
      removeItem: k => { mem.delete(String(k)); poster({ op: 'del', k: String(k) }); },
      clear: () => { mem.clear(); poster({ op: 'clear' }); },
    };
    try{ Object.defineProperty(window, nom, { configurable: true, get: () => st }); }catch(_){}
  });
  /* un widget écrit en REST (getAccessToken -> baseUrl/attachments) fonctionne tel quel : le lecteur répond à la place du serveur */
  (function(){
    const BASE = 'https://local.invalid/api/docs/LOCAL', natif = window.fetch ? window.fetch.bind(window) : null;
    if(!natif) return;
    const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json' } });
    window.fetch = function(input, init){
      const url = typeof input === 'string' ? input : (input && input.url) || String(input);
      if(url.indexOf(BASE + '/attachments') !== 0) return natif(input, init);
      const methode = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      const chemin = url.slice(BASE.length).split('?')[0];
      return (async () => {
        try{
          const api = window.grist && window.grist.lecteur;
          if(!api) return json({ error: 'lecteur indisponible' }, 503);
          if(methode === 'POST' && chemin === '/attachments'){
            const fd = init && init.body, fichiers = [];
            if(fd instanceof FormData) for(const [, v] of fd.entries()) if(typeof v !== 'string') fichiers.push(v);
            const ids = [];
            for(const f of fichiers){
              const octets = await f.arrayBuffer(); let largeur = 0, hauteur = 0;
              if(/^image\//.test(f.type)){ try{ const bm = await createImageBitmap(new Blob([octets], { type: f.type })); largeur = bm.width; hauteur = bm.height; if(bm.close) bm.close(); }catch(_){} }
              ids.push(await api.ajouterPiece({ octets, type: f.type || 'application/octet-stream', nom: f.name || 'piece', largeur, hauteur }));
            }
            return json(ids);
          }
          const m = chemin.match(/^\/attachments\/(\d+)(\/download)?$/);
          if(m && methode === 'GET'){
            const p = await api.piece(Number(m[1]));
            if(!p) return json({ error: 'pièce introuvable' }, 404);
            if(m[2]) return new Response(new Blob([p.octets], { type: p.type }), { status: 200, headers: { 'Content-Type': p.type } });
            return json({ fileName: p.nom, fileSize: p.octets.byteLength, fileType: p.type });
          }
          return json({ error: 'non géré par le lecteur' }, 501);
        }catch(e){ return json({ error: String(e && e.message || e) }, 500); }
      })();
    };
  })();
  const RpcCall = 1, RpcRespData = 2, RpcRespErr = 3, Custom = 4, Ready = 5;
  let seq = 0, tableIdCourant, mappingsCache, requeteMappings = null, pretAppele = false, initialiser;
  const initialisation = new Promise(ok => { initialiser = ok; });
  const attente = new Map(), ecouteurs = [], fonctions = {};
  const envoyer = m => window.parent.postMessage(m, '*');
  window.addEventListener('keydown', e => {
    if((e.ctrlKey || e.metaKey) && !e.altKey && String(e.key).toLowerCase() === 's'){ e.preventDefault(); envoyer({ lecteurSauver: true }); }
  }, true);
  function appel(iface, meth, ...args){
    return new Promise((ok, ko) => {
      const reqId = ++seq;
      attente.set(reqId, { ok, ko });
      envoyer({ mtype: RpcCall, reqId, iface, meth, args });
    });
  }
  class GristDate extends Date { toString(){ return this.toISOString().slice(0, 10); } }
  class GristDateTime extends Date { toString(){ return this.toISOString(); } }
  class Reference { constructor(tableId, rowId){ this.tableId = tableId; this.rowId = rowId; } toString(){ return `${this.tableId}[${this.rowId}]`; } }
  class ReferenceList { constructor(tableId, rowIds){ this.tableId = tableId; this.rowIds = rowIds; } toString(){ return `${this.tableId}[[${this.rowIds}]]`; } }
  class RaisedException {
    constructor(l){ l = [...l]; this.name = l.shift(); this.message = l.shift(); this.details = l.shift(); const u = l.shift(); this.user_input = u && u.u; }
    toString(){
      switch(this.name){
        case 'ZeroDivisionError': return '#DIV/0!';
        case 'UnmarshallableError': return this.details || ('#' + this.name);
        case 'InvalidTypedValue': return `#Invalid ${this.message}: ${this.details}`;
      }
      return '#' + this.name;
    }
  }
  class UnknownValue { constructor(v){ this.value = v; } toString(){ return String(this.value); } }
  class PendingValue { toString(){ return 'Loading...'; } }
  class SkipValue { toString(){ return '...'; } }
  class CensoredValue { toString(){ return 'CENSORED'; } }
  function mapValues(o, f, options){
    const r = {}, cles = Object.keys(o || {});
    if(options && options.sort) cles.sort();
    for(const k of cles) r[k] = f(o[k]);
    return r;
  }
  function decodeObject(v){
    if(!Array.isArray(v)) return v;
    const code = v[0], args = v.slice(1);
    try{
      switch(code){
        case 'D': return Object.assign(new GristDateTime(args[0] * 1000), { timezone: String(args[1]) });
        case 'd': return new GristDate(args[0] * 1000);
        case 'E': return new RaisedException(args);
        case 'L': return args.map(decodeObject);
        case 'O': return mapValues(args[0], decodeObject, { sort: true });
        case 'P': return new PendingValue();
        case 'r': return new ReferenceList(String(args[0]), args[1]);
        case 'R': return new Reference(String(args[0]), args[1]);
        case 'S': return new SkipValue();
        case 'C': return new CensoredValue();
        case 'U': return new UnknownValue(args[0]);
      }
    }catch(e){}
    return new UnknownValue(`${code}(${JSON.stringify(args).slice(1, -1)})`);
  }
  function on(nom, f){ if(nom === 'message') ecouteurs.push(f); }
  // comme grist-plugin-api (onThemeChange, attachCssThemeVars) : variables
  // --grist-theme-* dans une couche grist-theme, puis « themeInitialized »
  on('message', msg => {
    if(!msg || !msg.theme) return;
    const vars = Object.entries(msg.theme.colors || {}).map(([k, v]) => '--grist-theme-' + k + ': ' + v + ';').join('\n');
    let st = document.getElementById('grist-theme');
    if(!st){ st = document.createElement('style'); st.id = 'grist-theme'; (document.head || document.documentElement).appendChild(st); }
    st.textContent = '@layer grist-theme {\n  :root {\n' + vars + '\n  }\n}';
    if(msg.fromReady) envoyer({ mtype: Custom, data: { message: 'themeInitialized' } });
  });
  window.addEventListener('message', e => {
    if(e.source !== window.parent) return;
    const m = e.data;
    if(!m || typeof m.mtype !== 'number') return;
    if(m.mtype === RpcRespData || m.mtype === RpcRespErr){
      const p = attente.get(m.reqId);
      if(!p) return;
      attente.delete(m.reqId);
      if(m.mtype === RpcRespData) p.ok(m.data);
      else p.ko(new Error(m.mesg || (m.error && m.error.message) || 'erreur du lecteur'));
    } else if(m.mtype === Custom){
      for(const f of ecouteurs){
        try{ const r = f(m.data); if(r && r.catch) r.catch(err => console.error(err)); }catch(err){ console.error(err); }
      }
    } else if(m.mtype === RpcCall){
      // le document appelle le widget (editOptions, print)
      const f = fonctions[m.iface];
      Promise.resolve().then(() => { if(!f) throw new Error('fonction inconnue : ' + m.iface); return f(...(m.args || [])); }).then(
        data => envoyer({ mtype: RpcRespData, reqId: m.reqId, data }),
        err => envoyer({ mtype: RpcRespErr, reqId: m.reqId, mesg: String(err && err.message || err) }));
    }
  });
  fonctions.print = () => window.print();

  const viewApi = {
    async fetchSelectedTable(options = {}){
      let data = await appel('GristView', 'fetchSelectedTable', options);
      if(options.keepEncoded === false) data = mapValues(data, col => col.map(decodeObject));
      if(options.format === 'rows'){
        const rows = [];
        for(let i = 0; i < data.id.length; i++){
          const row = { id: data.id[i] };
          for(const k of Object.keys(data)) row[k] = data[k][i];
          rows.push(row);
        }
        return rows;
      }
      return data;
    },
    async fetchSelectedRecord(rowId, options = {}){
      const rec = await appel('GristView', 'fetchSelectedRecord', rowId, options);
      return options.keepEncoded === false ? mapValues(rec, decodeObject) : rec;
    },
    allowSelectBy: () => appel('GristView', 'allowSelectBy'),
    setSelectedRows: ids => appel('GristView', 'setSelectedRows', ids),
    setCursorPos: pos => appel('GristView', 'setCursorPos', pos),
  };
  const fetchSelectedTable = (options = {}) => viewApi.fetchSelectedTable({ ...options, keepEncoded: options.keepEncoded || false });
  const fetchSelectedRecord = (rowId, options = {}) => viewApi.fetchSelectedRecord(rowId, { ...options, keepEncoded: options.keepEncoded || false });
  const coreDocApi = {
    getDocName: () => appel('GristDocAPI', 'getDocName'),
    listTables: () => appel('GristDocAPI', 'listTables'),
    fetchTable: t => appel('GristDocAPI', 'fetchTable', t),
    applyUserActions: (actions, options) => appel('GristDocAPI', 'applyUserActions', actions, options),
    getAccessToken: o => appel('GristDocAPI', 'getAccessToken', o),
  };
  const docApi = { ...coreDocApi, ...viewApi, fetchSelectedTable, fetchSelectedRecord };
  /* extension du lecteur : pièces jointes locales. piece(id) -> { octets, type, nom } | null ;
     urlPiece(id) -> adresse blob: (créée une seule fois) | null ; ajouterPiece({octets,type,nom,largeur,hauteur}) -> id */
  const cachePieces = new Map();
  const lecteurApi = {
    disponible: true,
    piece: id => appel('LecteurLocal', 'piece', id),
    ajouterPiece: p => appel('LecteurLocal', 'ajouterPiece', p),
    urlPiece(id){
      id = Number(id);
      if(!cachePieces.has(id)){
        cachePieces.set(id, appel('LecteurLocal', 'piece', id).then(r => {
          if(!r){ cachePieces.delete(id); return null; }
          return URL.createObjectURL(new Blob([r.octets], { type: r.type }));
        }, e => { cachePieces.delete(id); throw e; }));
      }
      return cachePieces.get(id);
    },
  };
  /* un widget qui ignore grist.lecteur construit des adresses REST (…/attachments/N/download) : on les remplace par la pièce locale */
  (function(){
    const RE = /^https:\/\/local\.invalid\/api\/docs\/LOCAL\/attachments\/(\d+)\/download/;
    const corriger = img => {
      const s = img.getAttribute && img.getAttribute('src'); const m = s && RE.exec(s); if(!m) return;
      img.setAttribute('data-pj-src', s);
      Promise.resolve(lecteurApi.urlPiece(+m[1])).then(u => { if(u) img.src = u; }, () => {});
    };
    const scan = n => { if(n.nodeType !== 1) return; if(n.tagName === 'IMG') corriger(n); n.querySelectorAll && n.querySelectorAll('img').forEach(corriger); };
    try{
      new MutationObserver(ms => { for(const m of ms){ if(m.type === 'attributes') corriger(m.target); else m.addedNodes.forEach(scan); } })
        .observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
    }catch(_){}
    const ouvrir = window.open ? window.open.bind(window) : null;
    if(ouvrir) window.open = function(u, ...r){
      const m = RE.exec(String(u || ''));
      if(!m) return ouvrir(u, ...r);
      const w = ouvrir('about:blank', ...r.slice(0, 1));
      Promise.resolve(lecteurApi.urlPiece(+m[1])).then(b => { if(w && b) w.location.href = b; }, () => {});
      return w;
    };
  })();
  const widgetApi = {
    getOption: k => appel('WidgetAPI', 'getOption', k),
    getOptions: () => appel('WidgetAPI', 'getOptions'),
    setOption: (k, v) => appel('WidgetAPI', 'setOption', k, v),
    setOptions: o => appel('WidgetAPI', 'setOptions', o),
    clearOptions: () => appel('WidgetAPI', 'clearOptions'),
  };
  const sectionApi = {
    configure: o => appel('CustomSectionAPI', 'configure', o),
    mappings: () => appel('CustomSectionAPI', 'mappings'),
  };
  const commandApi = { run: nom => appel('CommandAPI', 'run', nom) };

  async function getSelectedTableId(){ await initialisation; return tableIdCourant; }
  /* TableOperationsImpl : create/update/upsert/destroy en actions Bulk */
  function getTable(tableId){
    const t = async () => tableId || await getSelectedTableId();
    const colonnes = recs => {
      const noms = new Set(recs.flatMap(r => Object.keys({ ...(r.fields || {}), ...(r.require || {}) })));
      const out = {};
      for(const n of noms) out[n] = recs.map(r => (r.fields && r.fields[n] !== undefined) ? r.fields[n] : null);
      return out;
    };
    const avec = async (x, op) => { const l = Array.isArray(x) ? x : [x]; const r = l.length ? await op(l) : []; return Array.isArray(x) ? r : r[0]; };
    return {
      getTableId: t,
      create: (recs, options) => avec(recs, async l => {
        const id = await t();
        const r = await docApi.applyUserActions([['BulkAddRecord', id, l.map(() => null), colonnes(l)]], options);
        return r.retValues[0].map(i => ({ id: i }));
      }),
      update: (recs, options) => avec(recs, async l => {
        const id = await t();
        await docApi.applyUserActions([['BulkUpdateRecord', id, l.map(r => r.id), colonnes(l)]], options);
        return [];
      }),
      destroy: ids => avec(ids, async l => {
        const id = await t();
        await docApi.applyUserActions([['BulkRemoveRecord', id, l]]);
        return [];
      }),
      async upsert(recs, o = {}){
        const l = Array.isArray(recs) ? recs : [recs];
        const id = await t();
        const options = { add: o.add, update: o.update, on_many: o.onMany, allow_empty_require: o.allowEmptyRequire };
        const exige = {}, champs = {};
        const nomsR = [...new Set(l.flatMap(r => Object.keys(r.require || {})))];
        const nomsF = [...new Set(l.flatMap(r => Object.keys(r.fields || {})))];
        nomsR.forEach(n => { exige[n] = l.map(r => (r.require || {})[n] ?? null); });
        nomsF.forEach(n => { champs[n] = l.map(r => (r.fields || {})[n] ?? null); });
        const r = await docApi.applyUserActions([['BulkAddOrUpdateRecord', id, exige, champs, options]]);
        return r.retValues[0];
      },
    };
  }
  async function getMappingsIfChanged(data){
    if(data.mappingsChange || mappingsCache === undefined){
      if(!requeteMappings){
        requeteMappings = sectionApi.mappings()
          .then(m => { mappingsCache = m; })
          .finally(() => { requeteMappings = null; });
      }
      await requeteMappings;
    }
    return mappingsCache ? JSON.parse(JSON.stringify(mappingsCache)) : null;
  }
  function mapColumnNames(data, options){
    options = { mappings: mappingsCache, reverse: false, ...options };
    if(!options.mappings) return data;
    if(Array.isArray(data) && data.length === 0) return data;
    const transformations = [(from, to) => { to.id = from.id; }];
    for(const widgetCol of Object.keys(options.mappings).sort()){
      const gristCol = options.mappings[widgetCol];
      if(Array.isArray(gristCol) && gristCol.length){
        if(!options.reverse) transformations.push((from, to) => { to[widgetCol] = gristCol.map(col => from[col]); });
        else transformations.push((from, to) => { for(const [idx, col] of gristCol.entries()) to[col] = from[widgetCol] && from[widgetCol][idx]; });
      } else if(!Array.isArray(gristCol) && gristCol){
        if(!options.reverse) transformations.push((from, to) => { to[widgetCol] = from[gristCol]; });
        else transformations.push((from, to) => { to[gristCol] = from[widgetCol]; });
      }
    }
    const convert = rec => transformations.reduce((obj, tran) => { tran(rec, obj); return obj; }, {});
    return Array.isArray(data) ? data.map(convert) : convert(data);
  }
  const selectedTable = getTable();

  window.grist = {
    __local: true,
    rpc: {
      on, registerFunc: (nom, f) => { fonctions[nom] = f; }, registerImpl: () => {},
      sendReadyMessage: () => { envoyer({ mtype: Ready }); return Promise.resolve(); },
      processIncoming: () => {}, postMessage: data => { envoyer({ mtype: Custom, data }); return Promise.resolve(); },
    },
    on, docApi, coreDocApi, viewApi, widgetApi, sectionApi, commandApi,
    api: { render: () => Promise.reject(new Error('non géré par le lecteur')) },
    ready(settings){
      if(pretAppele) return;
      pretAppele = true;
      if(settings && settings.onEditOptions) fonctions.editOptions = settings.onEditOptions;
      on('message', msg => {
        if(msg.tableId && msg.tableId !== tableIdCourant){
          if(!tableIdCourant) initialiser();
          tableIdCourant = msg.tableId;
        }
      });
      envoyer({ mtype: Ready });
      if(settings){
        const o = { ...settings, hasCustomOptions: Boolean(settings.onEditOptions) };
        delete o.onEditOptions;
        sectionApi.configure(o).catch(err => console.error(err));
      }
    },
    onRecord(callback, options = {}){
      on('message', async msg => {
        if(!msg.tableId || !msg.rowId || msg.rowId === 'new') return;
        const rec = await docApi.fetchSelectedRecord(msg.rowId, options);
        callback(rec, await getMappingsIfChanged(msg));
      });
    },
    onNewRecord(callback){
      on('message', async msg => {
        if(msg.tableId && msg.rowId === 'new') callback(await getMappingsIfChanged(msg));
      });
    },
    onRecords(callback, options = {}){
      options = { ...options, format: options.format || 'rows' };
      on('message', async msg => {
        if(!msg.tableId || !msg.dataChange) return;
        const data = await docApi.fetchSelectedTable(options);
        callback(data, await getMappingsIfChanged(msg));
      });
    },
    onOptions(callback){
      on('message', msg => { if(msg.settings) callback(msg.options || null, msg.settings); });
    },
    fetchSelectedTable, fetchSelectedRecord,
    allowSelectBy: viewApi.allowSelectBy, setSelectedRows: viewApi.setSelectedRows, setCursorPos: viewApi.setCursorPos,
    getOption: widgetApi.getOption, setOption: widgetApi.setOption, setOptions: widgetApi.setOptions,
    getOptions: widgetApi.getOptions, clearOptions: widgetApi.clearOptions,
    getAccessToken: o => docApi.getAccessToken(o || {}),
    getTable, selectedTable, getSelectedTableId,
    lecteur: lecteurApi,
    getSelectedTableIdSync: () => tableIdCourant,
    mapColumnNames, mapColumnNamesBack: (data, options) => mapColumnNames(data, { ...options, reverse: true }),
    decodeObject, mapValues,
    GristDate, GristDateTime, Reference, ReferenceList, RaisedException, UnknownValue,
    testWaitForPendingRequests: () => requeteMappings,
    enableKeyboardShortcuts: () => {}, addImporter: () => Promise.reject(new Error('non géré par le lecteur')),
  };
  // Un widget peut tourner sans jamais appeler grist.ready (il ne lit pas le
  // document) : le lecteur ne le dit « vide » que si la page n'affiche rien.
  // Message hors grain-rpc (pas de mtype), ignore par tout le reste.
  window.addEventListener('load', () => setTimeout(() => {
    const b = document.body;
    const visibles = b ? [...b.querySelectorAll('canvas, svg, img, video, iframe, input, button, table')].length : 0;
    envoyer({ lecteurGrist: 'charge', texte: b ? (b.innerText || '').trim().length : 0, visibles });
  }, 1500));
}

/* Prepare le HTML d'un widget qui tourne en srcdoc : le vrai
   grist-plugin-api.js (charge depuis le reseau) est retire, le remplacant
   local prend sa place. Une copie hors ligne marque l'endroit par une
   balise data-lecteur-grist-plugin-api : le remplacant y est pose, a sa
   place dans l'ordre des scripts. Sinon, il va en tete de <head>. */
const RE_PLUGIN_API = /<script\b[^>]*\bsrc\s*=\s*["'][^"']*grist-plugin-api(?:\.min)?\.js[^"']*["'][^>]*>\s*<\/script\s*>/gi;
const RE_MARQUE_API = /<script\b[^>]*\bdata-lecteur-grist-plugin-api\b[^>]*>[\s\S]*?<\/script\s*>|<[a-z]+\b[^>]*\bdata-lecteur-grist-plugin-api\b[^>]*\/?>/gi;
function preparerWidgetEmbarque(html, options){
  options = options || {};
  // <base> : une page recuperee par son adresse garde ses chemins relatifs
  const base = options.base ? `<base href="${escapeHtml(options.base)}">` : '';
  const enTete = s => /<head[^>]*>/i.test(s) ? s.replace(/<head[^>]*>/i, t => t + base) : base + s;
  if(options.garderApi){
    // en ligne, page construite depuis son adresse : le widget garde son
    // propre grist-plugin-api.js, qui parle au lecteur comme a Grist
    return { html: base ? enTete(html) : html, externes: [], relatives: [] };
  }
  const shim = `<script>window.__lecteurLS = ${JSON.stringify(lsLire()).replace(/</g, '\\u003c')};(${gristPluginApiLocal.toString()})();<\/script>`;
  let marque = false;
  let sortie = html.replace(RE_MARQUE_API, () => { if(marque) return ''; marque = true; return shim; });
  sortie = sortie.replace(RE_PLUGIN_API, '');
  if(!marque){
    sortie = /<head[^>]*>/i.test(sortie) ? sortie.replace(/<head[^>]*>/i, t => t + shim) : shim + sortie;
  }
  if(base) sortie = enTete(sortie);
  return { html: sortie, ...ressourcesReclamees(html) };
}

async function empreinteSha256(texte){
  if(!(self.crypto && crypto.subtle)) return null;
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
/* rend 'conforme' | 'differente' | 'format inconnu' | 'non verifiable' */
async function verifierEmpreinte(horsLigne){
  const attendue = String(horsLigne.sha256 || '').trim().toLowerCase().replace(/^sha256[:-]/, '');
  if(!/^[0-9a-f]{64}$/.test(attendue)) return 'format inconnu';
  const calculee = await empreinteSha256(horsLigne.html).catch(() => null);
  if(!calculee) return 'non vérifiable ici';
  return calculee === attendue ? 'conforme' : 'différente';
}

/* =========================================================================
