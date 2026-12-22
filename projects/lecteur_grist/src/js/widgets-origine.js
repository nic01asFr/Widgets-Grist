   WIDGETS PERSONNALISES
   Ce que Grist range dans le document, et comment le lecteur le fait tourner.
   Relu dans le source de grist-core (app/plugin/grist-plugin-api.ts,
   objtypes.ts, app/client/components/WidgetFrame.ts, CustomView.ts,
   ViewSectionRec.ts) et du Custom Widget Builder (gristlabs/grist-widget,
   custom-widget-builder/api.js), le 24/09/2026. Tout ce qui s'en ecarte est
   dit a l'endroit ou ca s'en ecarte.
   ========================================================================= */
const MsgType = { RpcCall: 1, RpcRespData: 2, RpcRespErr: 3, Custom: 4, Ready: 5 };
const NIVEAUX_ACCES = ['none', 'read table', 'full'];
function rangAcces(a){ const i = NIVEAUX_ACCES.indexOf(a); return i < 0 ? 0 : i; }
/* Cle posee par outils/embarquer_widgets.py dans customView (a cote de
   widgetOptions, que le widget recoit) : une copie autonome (tout en ligne)
   d'un widget externe. Lue aussi dans widgetOptions. Le lecteur l'ecrit la
   ou l'outil l'ecrit. */
const CLE_HORS_LIGNE = '_lecteur_hors_ligne';
/* etat observe des widgets de la session : sectionId -> 'pret' | 'muet' */
const etatWidgets = new Map();
/* comment chaque widget externe a ete charge dans la session : sectionId ->
   { mode: 'adresse' | 'construit' | 'copie-document' | 'copie-navigateur' |
     'aucun', injoignable, raison } */
const modeWidgets = new Map();

/* --- colonnes et valeurs --- */
function typeInfo(colType){
  const t = colType || 'Any';
  const i = t.indexOf(':');
  return i < 0 ? { type: t, arg: null } : { type: t.slice(0, i), arg: t.slice(i + 1) };
}
function estColonneNormale(c){ return !!c && !String(c.colId).startsWith('gristHelper_') && c.colId !== 'manualSort'; }
function colonnesDeTable(tableRef){
  const cols = q("SELECT * FROM _grist_Tables_column WHERE parentId = ?", [tableRef]);
  return cols.sort((a, b) => (a.parentPos ?? a.id) - (b.parentPos ?? b.id));
}
function lireLignes(tableId){ return q(`SELECT * FROM "${String(tableId).replace(/"/g, '""')}"`); }
function bridgeListTables(){ return q("SELECT tableId FROM _grist_Tables").map(t => t.tableId); }

/* Valeur telle que la renvoie le serveur Grist (docApi.fetchTable) : Bool en
   booleen, listes (RefList, ChoiceList, Attachments) en ['L', ...], Ref en
   entier, Date/DateTime en nombre de secondes, sans enveloppe. En SQLite, une
   liste est un texte JSON simple ("[6,2,3]", verifie sur des
   documents reels). */
function valeurBrute(col, raw){
  if(raw === undefined) return null;
  const t = typeInfo(col && col.type).type;
  if(t === 'Bool' && typeof raw === 'number') return raw !== 0;
  if(t === 'RefList' || t === 'ChoiceList' || t === 'Attachments'){
    if(raw === null || raw === '') return null;
    if(typeof raw === 'string' && raw.startsWith('[')){
      try{ const a = JSON.parse(raw); if(Array.isArray(a)) return ['L', ...a]; }catch(e){}
    }
  }
  return raw;
}
/* Valeur d'une colonne cible, pour afficher une reference sans colonne
   d'affichage (gristHelper_Display absente, cas des documents fabriques). */
function valeursCibles(visibleColRef, cache){
  if(cache.has(visibleColRef)) return cache.get(visibleColRef);
  const vis = colByRef[visibleColRef];
  const table = vis && tableIdById[vis.parentId];
  const m = new Map();
  if(table) lireLignes(table).forEach(r => m.set(r.id, valeurBrute(vis, r[vis.colId])));
  cache.set(visibleColRef, m);
  return m;
}
/* Valeur telle que GristView.fetchSelectedTable/Record l'envoie au widget
   (reencodeAsAny de WidgetFrame.ts) : avec expandRefs (defaut), une Ref
   montre sa colonne d'affichage ; tout nombre dans une colonne Ref devient
   ['R', table, n], une Date ['d', n], un DateTime ['D', n, fuseau]. Une
   RefList garde ['L', ...] (Grist ne la reencode pas, defaut assume par eux). */
function valeurVue(col, row, expandRefs, cache){
  const ti = typeInfo(col.type);
  let v = valeurBrute(col, row[col.colId]);
  if(ti.type === 'Ref' || ti.type === 'RefList'){
    if(expandRefs){
      const disp = col.displayCol ? colByRef[col.displayCol] : null;
      if(disp && disp.colId !== col.colId && disp.colId in row && !(row[disp.colId] instanceof Uint8Array)){
        v = valeurBrute(disp, row[disp.colId]);
        if(ti.type === 'RefList' && typeof v === 'string' && v.startsWith('[')){
          try{ const a = JSON.parse(v); if(Array.isArray(a)) v = ['L', ...a]; }catch(e){}
        }
      } else if(col.visibleCol && colByRef[col.visibleCol]){
        const m = valeursCibles(col.visibleCol, cache);
        if(ti.type === 'Ref') v = v ? (m.has(v) ? m.get(v) : '') : '';
        else if(Array.isArray(v)) v = ['L', ...v.slice(1).map(id => m.has(id) ? m.get(id) : '')];
      }
    }
    if(ti.type === 'Ref' && typeof v === 'number') return ['R', ti.arg, v];
    return v;
  }
  if(typeof v === 'number'){
    if(ti.type === 'Date') return ['d', v];
    if(ti.type === 'DateTime') return ['D', v, ti.arg || 'UTC'];
  }
  return v;
}
/* GristDocAPI.fetchTable : toutes les colonnes, valeurs brutes. */
/* Tables de metadonnees (_grist_Tables, _grist_Tables_column...) : Grist
   les sert aussi par fetchTable (le calendrier de gristlabs lit
   _grist_Tables). Elles n'ont pas de ligne dans _grist_Tables : colonnes
   lues dans SQLite ; les booleens de leur schema rendus en booleens. */
const BOOLEENS_METADONNEES = new Set(['isFormula', 'onDemand', 'untieColIdFromLabel', 'summarySourceTable_isHidden', 'isHidden', 'disableAddRemoveRows', 'onDemand']);
function donneesMetadonnees(tableId){
  const existe = q("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", [tableId]);
  if(!existe.length) throw new Error(`Table introuvable : ${tableId}`);
  const cols = q(`PRAGMA table_info("${tableId.replace(/"/g, '""')}")`).map(c => c.name);
  const rows = lireLignes(tableId);
  const out = { id: rows.map(r => r.id) };
  cols.filter(c => c !== 'id').forEach(c => {
    out[c] = rows.map(r => BOOLEENS_METADONNEES.has(c) && typeof r[c] === 'number' ? r[c] !== 0 : (r[c] === undefined ? null : r[c]));
  });
  return out;
}
function donneesTableBrutes(tableId){
  if(/^_grist_/.test(String(tableId))) return donneesMetadonnees(String(tableId));
  const t = q("SELECT id FROM _grist_Tables WHERE tableId = ?", [tableId]);
  if(!t.length) throw new Error(`Table introuvable : ${tableId}`);
  const cols = colonnesDeTable(t[0].id);
  const rows = lireLignes(tableId);
  const out = { id: rows.map(r => r.id) };
  cols.forEach(c => { out[c.colId] = rows.map(r => valeurBrute(c, r[c.colId])); });
  return out;
}

/* --- ecriture : applyUserActions ---
   Les valeurs arrivent encodees comme dans Grist (['L', ...] pour une liste,
   booleens, dates en secondes) et se rangent comme Grist les range en SQLite.
   Tout le lot passe ou rien (SAVEPOINT), comme une action Grist. Les formules
   ne sont pas recalculees : il n'y a pas de moteur Python ici. */
function valeurPourStockage(col, v){
  if(v === undefined || v === null) return null;
  const t = typeInfo(col && col.type).type;
  if(Array.isArray(v)){
    const code = v[0];
    if(code === 'L') return JSON.stringify(v.slice(1));
    if(code === 'd' || code === 'D') return v[1];
    if(code === 'R') return v[2];
    if(code === 'r') return JSON.stringify(v[2]);
    return JSON.stringify(v);
  }
  if(typeof v === 'boolean') return v ? 1 : 0;
  if(typeof v === 'object') return JSON.stringify(v);
  if(t === 'Bool' && typeof v === 'number') return v ? 1 : 0;
  return v;
}
/* ecriture par la source courante (voir Donnees) */
function appliquerActions(actions){
  const r = Donnees.appliquerActions(actions);
  Promise.resolve(r).then(() => { try{ marquerModifie(true); }catch(_){} try{ Moteur.planifier((actions || []).map(a => a && a[1])); }catch(e){ console.warn(e); } }, () => {});
  return r;
}
function appliquerActionsMemoire(actions){
  const retValues = [];
  const cite = n => `"${String(n).replace(/"/g, '""')}"`;
  db.run('SAVEPOINT lecteur_actions');
  try{
    for(const a of (actions || [])){
      const verbe = a[0], tableId = a[1];
      const t = q("SELECT id FROM _grist_Tables WHERE tableId = ?", [tableId]);
      if(!t.length) throw new Error(`Table introuvable : ${tableId}`);
      const cols = {};
      colonnesDeTable(t[0].id).forEach(c => { cols[c.colId] = c; });
      const verifier = noms => noms.forEach(n => { if(n !== 'id' && !cols[n]) throw new Error(`Colonne introuvable : ${tableId}.${n}`); });
      const prochainId = () => { const r = q(`SELECT MAX(id) AS m FROM ${cite(tableId)}`); return (r[0] && r[0].m ? r[0].m : 0) + 1; };
      const inserer = (rid, champs) => {
        const id = (rid === null || rid === undefined) ? prochainId() : rid;
        const f = { ...champs };
        if(cols.manualSort && f.manualSort === undefined) f.manualSort = id;
        const noms = Object.keys(f);
        verifier(noms);
        db.run(`INSERT INTO ${cite(tableId)} (${['id', ...noms].map(cite).join(',')}) VALUES (${['id', ...noms].map(() => '?').join(',')})`,
          [id, ...noms.map(n => valeurPourStockage(cols[n], f[n]))]);
        return id;
      };
      const modifier = (rid, champs) => {
        const noms = Object.keys(champs || {});
        verifier(noms);
        if(!noms.length) return;
        db.run(`UPDATE ${cite(tableId)} SET ${noms.map(n => cite(n) + '=?').join(',')} WHERE id=?`,
          [...noms.map(n => valeurPourStockage(cols[n], champs[n])), rid]);
      };
      const ligne = (colonnes, i) => Object.fromEntries(Object.keys(colonnes || {}).map(k => [k, colonnes[k][i]]));
      const chercher = exige => {
        const noms = Object.keys(exige);
        verifier(noms);
        const cond = noms.length ? noms.map(n => `${cite(n)} IS ?`).join(' AND ') : '1';
        return q(`SELECT id FROM ${cite(tableId)} WHERE ${cond} ORDER BY id`, noms.map(n => valeurPourStockage(cols[n], exige[n]))).map(r => r.id);
      };
      const ajouterOuModifier = (exige, champs, opts) => {
        opts = opts || {};
        const trouves = chercher(exige);
        if(trouves.length){
          const cibles = opts.on_many === 'all' ? trouves : opts.on_many === 'none' ? [] : [trouves[0]];
          if(opts.update !== false) cibles.forEach(id => modifier(id, champs));
          return { ids: trouves, ajoute: null, modifies: opts.update !== false ? cibles : [] };
        }
        if(opts.add === false) return { ids: [], ajoute: null, modifies: [] };
        const id = inserer(null, { ...exige, ...champs });
        return { ids: [id], ajoute: id, modifies: [] };
      };
      switch(verbe){
        case 'AddRecord': retValues.push(inserer(a[2], a[3] || {})); break;
        case 'BulkAddRecord': retValues.push((a[2] || []).map((rid, i) => inserer(rid, ligne(a[3], i)))); break;
        case 'UpdateRecord': modifier(a[2], a[3]); retValues.push(null); break;
        case 'BulkUpdateRecord': (a[2] || []).forEach((rid, i) => modifier(rid, ligne(a[3], i))); retValues.push(null); break;
        case 'RemoveRecord': db.run(`DELETE FROM ${cite(tableId)} WHERE id=?`, [a[2]]); retValues.push(null); break;
        case 'BulkRemoveRecord': (a[2] || []).forEach(rid => db.run(`DELETE FROM ${cite(tableId)} WHERE id=?`, [rid])); retValues.push(null); break;
        case 'AddOrUpdateRecord': ajouterOuModifier(a[2] || {}, a[3] || {}, a[4]); retValues.push(null); break;
        case 'BulkAddOrUpdateRecord': {
          const exiges = a[2] || {}, champs = a[3] || {};
          const n = (Object.values(exiges)[0] || Object.values(champs)[0] || []).length;
          const res = { recordIds: [], addRecordIds: [], updateRecordIds: [] };
          for(let i = 0; i < n; i++){
            const r = ajouterOuModifier(ligne(exiges, i), ligne(champs, i), a[4]);
            res.recordIds.push(r.ids);
            if(r.ajoute) res.addRecordIds.push(r.ajoute);
            res.updateRecordIds.push(...r.modifies);
          }
          retValues.push(res);
          break;
        }
        default: throw new Error(`Action non gérée par le lecteur : ${verbe}`);
      }
    }
    db.run('RELEASE lecteur_actions');
  }catch(err){
    db.run('ROLLBACK TO lecteur_actions');
    db.run('RELEASE lecteur_actions');
    throw err;
  }
  return { retValues };
}
/* nom historique, garde pour outils/verifier_artefact.py */
const bridgeApplyUserActions = appliquerActions;

/* =========================================================================
   D'ou vient le code d'un widget
   Grist range tout dans _grist_Views_section.options :
     { ..., customView: "<JSON>" }  avec, dans customView :
       mode: "url", url (souvent null), widgetDef: { url, name, widgetId, ... },
       access: "none" | "read table" | "full",
       columnsMapping: { <nom demande par le widget>: colRef | [colRef, ...] },
       widgetOptions: { ... }   (ce que le widget recoit par onOptions)
   Anciennes formes, fabriquees a la main : { url } ou { widgetOptions } au
   premier niveau.
   ========================================================================= */
function lireCustomView(section){
  let opts;
  try{ opts = JSON.parse(section.options || '{}') || {}; }catch(e){ return { opts: {}, cv: {}, conteneur: null, illisible: true }; }
  if(typeof opts !== 'object') opts = {};
  let cv = opts.customView, enTexte = typeof cv === 'string';
  if(enTexte){ try{ cv = JSON.parse(cv); }catch(e){ cv = null; } }
  if(cv && typeof cv === 'object') return { opts, cv, enTexte, conteneur: 'customView' };
  return { opts, cv: opts, enTexte: false, conteneur: null };
}
function lireWidgetOptions(o){
  let wo = o && o.widgetOptions;
  if(typeof wo === 'string'){ try{ wo = JSON.parse(wo); }catch(e){ wo = null; } }
  return (wo && typeof wo === 'object' && !Array.isArray(wo)) ? wo : null;
}
/* Le Custom Widget Builder (berhalak, repris par gristlabs puis gristgouv) :
   son code d'execution est le meme partout (api.js identique octet pour
   octet entre gristlabs/grist-widget et gristgouv/gristlabs-widgets). */
const RE_HOTE_BUILDER = /^(?:(?:gristlabs|gristgouv|berhalak)\.github\.io|(?:[a-z0-9-]+\.)*getgrist\.com)$/i;
function estUrlBuilder(url, cv){
  const id = String((cv && (cv.widgetId || (cv.widgetDef && cv.widgetDef.widgetId))) || '');
  if(/(^|\/)custom-widget-builder$/i.test(id)) return true;
  let u;
  try{ u = new URL(url); }catch(e){ return false; }
  return RE_HOTE_BUILDER.test(u.hostname) && /\/(?:custom-widget-builder|buildwidget)\/?(?:index\.html?)?$/i.test(u.pathname);
}
/* Ce que fait le Builder a l'execution (installWidget dans api.js) :
   document.write(_html), puis, si _js n'est pas vide, grist-plugin-api.js
   (s'il n'est pas deja dans _html) et une balise script contenant _js, apres le tout.
   Pas de _css, pas d'autre bibliotheque. Sans options, il affiche sa page
   d'accueil par defaut. */
const BUILDER_HTML_DEFAUT = '<html>\n<head>\n  <script src="https://docs.getgrist.com/grist-plugin-api.js"><\/script>\n</head>\n<body>\n  <div style="font-family: sans-serif; padding: 1em;">\n    <h2>\n      Custom widget builder\n    </h2>\n    <p>\n      For instructions on how to use this widget, click the "Open configuration" button on the creator panel and select the "Help" tab.\n    </p>\n    <p>\n      Remember: there is no autosaving! Always save changes before closing/refreshing the page.\n    </p>  \n  </div>\n</body>\n</html>';
const BUILDER_JS_DEFAUT = "grist.ready({ requiredAccess: 'none' });\ngrist.onRecords(table => {\n\n});\ngrist.onRecord(record => {\n\n});";
function assemblerBuilder(wo){
  const html = (wo && wo._html != null) ? String(wo._html) : BUILDER_HTML_DEFAUT;
  const js = (wo && wo._js != null) ? String(wo._js) : BUILDER_JS_DEFAUT;
  let page = html;
  if(js.trim()){
    if(!html.includes('grist-plugin-api.js')) page += '<script src="https://docs.getgrist.com/grist-plugin-api.js"><\/script>';
    page += '<script>' + js + '<\/script>';
  }
  if(window.COQUE_CFG && typeof COQUE_RAIL !== 'undefined') page += '<script>' + COQUE_RAIL + '<\/script>';
  return page;
}
function normaliserUrl(u){
  try{
    const x = new URL(String(u).trim());
    x.hash = '';
    const chemin = x.pathname.replace(/\/index\.html?$/i, '/').replace(/\/+$/, '');
    return x.protocol + '//' + x.host.toLowerCase() + chemin + x.search;
  }catch(e){ return String(u || '').trim(); }
}
/* Secrets dans une adresse (le widget Coder porte « app_token=… ») : ils ne
   s'affichent jamais. Tout parametre dont le nom contient token, key,
   secret, password, auth (et voisins) est remplace par « *** », comme
   l'identifiant:mot-de-passe d'une adresse. L'adresse reelle reste celle
   que le lecteur charge ; seul l'affichage est masque. */
const RE_PARAM_SECRET = /token|key|secret|passw|pwd|auth|signature|credential|session|jwt/i;
function masquerUrl(u){
  const s = String(u == null ? '' : u);
  if(/^data:/i.test(s)) return s.length > 80 ? s.slice(0, 40) + '… (' + s.length + ' caractères)' : s;
  return s
    .replace(/^([a-z][a-z0-9+.-]*:\/\/)[^\/?#@\s]*@/i, '$1***@')
    .replace(/([?&#;])([^=&#;\s]*)=([^&#;\s]*)/g, (m, sep, nom, val) =>
      RE_PARAM_SECRET.test(decodeURIComponentSur(nom)) && val ? `${sep}${nom}=***` : m);
}
function decodeURIComponentSur(t){ try{ return decodeURIComponent(t); }catch(e){ return t; } }
/* masque les adresses d'un texte libre (messages d'erreur, bilans) */
function masquerTexte(t){ return String(t == null ? '' : t).replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi, masquerUrl); }
function urlPorteSecret(u){ return masquerUrl(u) !== String(u == null ? '' : u) && !/^data:/i.test(String(u)); }

/* manquants : objets { type, url?, dans, detail } (outil Python) ou
   chaines ; les types « informatifs » ne privent le widget de rien de sur */
const MANQUANTS_INFORMATIFS = new Set(['adresse_dans_le_code', 'ressource_relative_dans_le_code', 'plugin_api_absente']);
function normaliserManquants(liste){
  return (Array.isArray(liste) ? liste : []).map(m => (m && typeof m === 'object')
    ? { type: String(m.type || 'ressource'), url: m.url || null, detail: m.detail || '', dans: m.dans || null }
    : { type: 'ressource', url: String(m), detail: '', dans: null });
}
function manquantsBloquants(horsLigne){ return horsLigne.manquants.filter(m => !MANQUANTS_INFORMATIFS.has(m.type)); }
function texteManquant(m){ return m.url ? m.url : (m.detail || m.type); }
function copieDe(cv){
  if(!cv) return undefined;
  if(cv[CLE_HORS_LIGNE] !== undefined) return cv[CLE_HORS_LIGNE];
  const wo = lireWidgetOptions(cv);
  return wo ? wo[CLE_HORS_LIGNE] : undefined;
}
function lireHorsLigne(h, url, suivreRef){
  if(!h) return null;
  if(typeof h === 'string'){ try{ h = JSON.parse(h); }catch(e){ return { invalide: 'copie hors ligne illisible (JSON)' }; } }
  if(h && typeof h === 'object' && h.version === 1 && h.ref != null && typeof h.html !== 'string' && !suivreRef){
    // la page est rangee une seule fois, dans la section h.ref
    const cible = q("SELECT options FROM _grist_Views_section WHERE id = ?", [h.ref])[0];
    const lu = cible ? lireCustomView(cible) : null;
    const autre = lu ? lireHorsLigne(copieDe(lu.cv), h.source, true) : null;
    if(!autre || autre.invalide) return { invalide: `copie hors ligne introuvable (renvoi vers la section ${h.ref})` };
    return { ...autre, source: h.source || autre.source, recupere_le: h.recupere_le || autre.recupere_le, ref: h.ref,
             correspond: !!url && !!(h.source || autre.source) && normaliserUrl(h.source || autre.source) === normaliserUrl(url) };
  }
  if(!h || typeof h !== 'object' || h.version !== 1 || typeof h.html !== 'string' || !h.html){
    return { invalide: `copie hors ligne au format inconnu (version ${h && h.version})` };
  }
  return {
    source: h.source || null, recupere_le: h.recupere_le || null, sha256: h.sha256 || null, html: h.html, miroir: h.miroir || null,
    manquants: normaliserManquants(h.manquants),
    correspond: !!url && !!h.source && normaliserUrl(h.source) === normaliserUrl(url),
  };
}
function decoderUrlData(url){
  const m = /^data:text\/html(?:;[^,]*)?,/i.exec(url);
  if(!m) return null;
  const corps = url.slice(m[0].length);
  return /;base64/i.test(m[0])
    ? new TextDecoder().decode(b64ToUint8(decodeURIComponent(corps)))
    : decodeURIComponent(corps);
}
/* Ressources qu'une page reclame par adresse : bloquees dans l'artefact
   (CSP heritee par le srcdoc), et une adresse relative ne mene nulle part
   depuis un srcdoc. grist-plugin-api.js n'y figure pas : il est remplace. */
function ressourcesReclamees(html){
  const sansApi = html.replace(RE_PLUGIN_API, '').replace(RE_MARQUE_API, '')
    .replace(/<!--[\s\S]*?-->|(<(script|style)\b[^>]*>)[\s\S]*?(<\/\2\s*>)/gi, (m, ouvre, _, ferme) => ouvre ? ouvre + ferme : '');
  const externes = [], relatives = [];
  const re = /<(script|link|img|iframe|source|video|audio)\b[^>]*?\b(src|href)\s*=\s*["']([^"']+)["']/gi;
  let m;
  while((m = re.exec(sansApi))){
    const u = m[3].trim();
    if(!u || /^(data:|blob:|#|javascript:|about:)/i.test(u)) continue;
    if(/^(https?:)?\/\//i.test(u)) externes.push(u); else relatives.push(u);
  }
  return { externes: [...new Set(externes)], relatives: [...new Set(relatives)] };
}

/* La vue « Calendrier » de Grist (custom.calendar) est le widget
   @gristlabs/widget-calendar du depot de widgets (CustomCalendarView.ts),
   charge a l'adresse que donne ce depot. */
const URL_CALENDRIER_NATIF = 'https://gristlabs.github.io/grist-widget/calendar/index.html';
/* Tout ce qu'on sait d'une section custom, sans rien executer. */
function analyserWidget(section){
  const { opts, cv, illisible } = lireCustomView(section);
  const woBrut = lireWidgetOptions(cv) || (cv !== opts ? lireWidgetOptions(opts) : null);
  let widgetOptions = null;
  if(woBrut){
    const reste = Object.fromEntries(Object.entries(woBrut).filter(([k]) => k !== CLE_HORS_LIGNE));
    widgetOptions = Object.keys(reste).length ? reste : null;
  }
  const calendrier = section.parentKey === 'custom.calendar';
  const url = (cv && (cv.url || (cv.widgetDef && cv.widgetDef.url))) || (calendrier ? URL_CALENDRIER_NATIF : null);
  // CustomCalendarView : acces « full », toujours
  const accesDeclare = calendrier ? 'full' : (cv && typeof cv.access === 'string' && cv.access ? cv.access : null);
  const info = {
    url, illisible: !!illisible,
    nom: (cv && cv.widgetDef && cv.widgetDef.name) || (calendrier ? 'Calendrier (vue native de Grist)' : null),
    accesDeclare,
    // sans niveau declare (documents fabriques a la main, jamais par Grist),
    // le lecteur garde son comportement d'avant : tout est permis
    acces: accesDeclare && NIVEAUX_ACCES.includes(accesDeclare) ? accesDeclare : 'full',
    columnsMapping: (cv && cv.columnsMapping && typeof cv.columnsMapping === 'object') ? cv.columnsMapping : null,
    widgetOptions,
    horsLigne: lireHorsLigne(copieDe(cv) !== undefined ? copieDe(cv) : (woBrut ? woBrut[CLE_HORS_LIGNE] : undefined), url),
    type: 'aucun', html: null, origine: null,
  };
  if(url && /^data:text\/html/i.test(url)){
    info.type = 'embarque'; info.html = decoderUrlData(url); info.origine = 'adresse data: du document';
  } else if(url && estUrlBuilder(url, cv)){
    info.type = 'builder'; info.html = assemblerBuilder(widgetOptions);
    info.origine = widgetOptions && (widgetOptions._html != null || widgetOptions._js != null)
      ? 'code _html/_js rangé dans le document par le Custom Widget Builder'
      : 'Custom Widget Builder sans code enregistré : sa page par défaut';
  } else if(url && info.horsLigne && info.horsLigne.correspond){
    info.type = 'externe-hors-ligne'; info.html = info.horsLigne.html;
    info.origine = 'copie hors ligne de ' + info.horsLigne.source;
  } else if(!url && widgetOptions && (widgetOptions._html || widgetOptions._content)){
    // forme ancienne, sans adresse : _html/_js poses a la main
    let html = String(widgetOptions._html || widgetOptions._content);
    const js = widgetOptions._js || widgetOptions.script || null;
    if(js){
      const tag = `<script>${js}<\/script>`;
      html = html.includes('</body>') ? html.replace('</body>', tag + '</body>')
           : html.includes('</head>') ? html.replace('</head>', tag + '</head>') : html + tag;
    }
    info.type = 'embarque'; info.html = html; info.origine = 'contenu _html/_js du document';
  } else if(url){
    info.type = 'externe';
  }
  if(info.html != null){
    const r = ressourcesReclamees(info.html);
    info.externes = r.externes; info.relatives = r.relatives;
  } else { info.externes = []; info.relatives = []; }
  return info;
}
const LIBELLES_TYPE = {
  'embarque': 'embarqué (data: ou _html dans le document)',
  'builder': 'Builder (code rangé dans le document)',
  'externe': 'externe (adresse)',
  'externe-hors-ligne': 'externe embarqué hors ligne',
  'aucun': 'sans source',
};
/* Ce qu'on peut dire avant de l'avoir lance, puis ce qu'on a vu.
   Niveaux : ok (tourne ici sans reseau), partiel (tourne, mais des
   ressources manquent), reseau (fichier local : ne tourne qu'avec Internet),
   bloque (ne tourne pas ici). « Fonctionne ici » = ok ou partiel. */
function statutWidget(section, info){
  const vu = etatWidgets.get(section.id);
  const mode = modeWidgets.get(section.id);
  const s = { niveau: 'ok', texte: '' };
  if(info.type === 'aucun') return { niveau: 'bloque', texte: 'bloqué : ni adresse ni code dans le document' };
  if(info.type === 'externe' || info.type === 'externe-hors-ligne'){
    // En ligne : par son adresse, comme dans Grist. Hors ligne : une copie
    // (celle du document d'abord, puis celle de ce navigateur).
    const nav = copieNavigateurConnue(info.url);
    const doc = info.type === 'externe-hors-ligne';
    let horsLigne;
    if(doc) horsLigne = `copie du document (${info.horsLigne.recupere_le || 'date inconnue'})`;
    else if(nav) horsLigne = `copie de ce navigateur (${nav.recupere_le || 'date inconnue'})`;
    else {
      let raison = 'aucune copie, ni dans le document ni dans ce navigateur';
      if(info.horsLigne && info.horsLigne.invalide) raison = info.horsLigne.invalide;
      else if(info.horsLigne && !info.horsLigne.correspond) raison = `la copie du document vient d’une autre adresse (${masquerUrl(info.horsLigne.source)})`;
      horsLigne = 'ne tourne pas : ' + raison;
    }
    if(mode && mode.injoignable && !doc && !nav){
      return { niveau: 'bloque', injoignable: true, texte: 'adresse injoignable : ' + mode.raison + ' ; ' + horsLigne };
    }
    let enLigne = EN_ARTEFACT ? 'page servie par l’Atelier, sans réseau' : 'par son adresse, comme dans Grist';
    if(mode && mode.injoignable) enLigne = 'adresse injoignable (' + mode.raison + ')';
    else if(mode && mode.mode === 'construit') enLigne = 'rendu exécutable par le lecteur (' + mode.raison + ')';
    s.texte = `en ligne : ${enLigne} ; hors ligne : ${horsLigne}`;
    if(!doc && !nav) s.niveau = EN_ARTEFACT ? 'bloque' : 'reseau';
    else if(doc && manquantsBloquants(info.horsLigne).length) s.niveau = 'partiel';
    if(vu === 'pret') s.texte += ' ; vu : a répondu (grist.ready)';
    else if(vu === 'muet') s.texte += ' ; vu : chargé, sans appeler grist.ready (il ne lit peut-être pas le document)';
    else if(vu === 'vide'){ s.niveau = 'bloque'; s.muet = true; s.texte += ' ; vu : page vide, sans grist.ready'; }
    return s;
  }
  s.texte = 'son code est dans le document';
  // hors de l'artefact, rien n'empeche une ressource externe de se charger :
  // elle manquera seulement sans reseau
  const externes = info.externes.length;
  const perdus = [...(info.relatives || [])];
  if(externes || perdus.length){
    s.niveau = 'partiel';
    const morceaux = [];
    if(externes) morceaux.push(`${externes} ressource${externes > 1 ? 's' : ''} externe${externes > 1 ? 's' : ''} ` +
      (EN_ARTEFACT ? `bloquée${externes > 1 ? 's' : ''}` : `chargée${externes > 1 ? 's' : ''} depuis Internet : sans réseau, ${externes > 1 ? 'elles manqueront' : 'elle manquera'}`));
    if(perdus.length) morceaux.push(`${perdus.length} ressource${perdus.length > 1 ? 's' : ''} absente${perdus.length > 1 ? 's' : ''}`);
    s.texte += ' ; ' + morceaux.join(', ');
  }
  if(vu === 'pret') s.texte += ' ; vu : a répondu (grist.ready)';
  else if(vu === 'muet') s.texte += ' ; vu : affiché, sans appeler grist.ready (il ne lit peut-être pas le document)';
  else if(vu === 'vide'){ s.niveau = 'bloque'; s.muet = true; s.texte += ' ; vu : page vide, sans grist.ready'; }
  else s.texte += ' ; pas encore de réponse dans cette session';
  return s;
}
function fonctionneIci(statut){ return statut.niveau === 'ok' || statut.niveau === 'partiel'; }
/* Ce qu'il faut faire pour qu'un widget tourne ici sans reseau. */
function remedeWidget(info, statut){
  if(info.type === 'aucun') return 'Rien à embarquer : la section n’a ni adresse ni code. À reconfigurer dans Grist.';
  if(statut.muet){
    return 'Le code est là mais le widget ne démarre pas ici : une ressource manquante ou refusée par la CSP (eval, fetch) ' +
      'l’en empêche sans doute (voir ses manquants et la console). Rien à faire côté lecteur ; le signaler pour ce widget.';
  }
  if(statut.injoignable){
    return 'L’adresse ne répond pas depuis cette machine. Si elle désigne un serveur (localhost, service d’un pod, application arrêtée), '
      + 'le démarrer ou corriger l’adresse du widget dans Grist ; sinon, l’ouvrir une fois sur une machine qui la joint : la copie gardée alors sert ensuite hors ligne.';
  }
  if(info.type === 'externe'){
    if(copieNavigateurConnue(info.url)) return 'Rien à faire : la copie de ce navigateur sert hors ligne. Pour l’emporter ailleurs (autre machine, Atelier), « Garder une copie de tous les widgets » puis « Enregistrer .grist ».';
    const secours = hoteGithub(info.url) ? '' :
      ' Si le site refuse d’être lu depuis une page locale (CORS) : outils/embarquer_widgets.py sur ce .grist, ou un pack de widgets qui contient ' + masquerUrl(info.url) + '.';
    if(urlPorteSecret(info.url)) return 'Widget servi par une application (son adresse porte un jeton) : il lui faut son serveur, il ne se copie pas pour le hors ligne.';
    if(reseauUtilisable()) return 'L’ouvrir une fois avec Internet suffit : le lecteur en garde une copie dans ce navigateur. Pour l’emporter ailleurs : « Garder une copie de tous les widgets » puis « Enregistrer .grist ».' + secours;
    return (EN_ARTEFACT ? 'Ouvrir index.html en local, sur une machine qui a Internet, et « Garder une copie de tous les widgets », puis « Enregistrer .grist ».'
                        : 'Avec Internet, ouvrir la page du widget une fois (copie gardée dans ce navigateur), ou « Garder une copie de tous les widgets », puis « Enregistrer .grist ».') + secours;
  }
  if(statut.niveau === 'partiel'){
    if(info.type === 'externe-hors-ligne' && manquantsBloquants(info.horsLigne).length){
      return 'Copie incomplète (' + manquantsBloquants(info.horsLigne).slice(0, 3).map(texteManquant).join(' ; ') +
        ') : le widget peut en avoir besoin. Voir s’il tourne quand même ; sinon, rien à faire côté lecteur.';
    }
    if(info.externes.length || info.relatives.length){
      return 'Le code du widget appelle des ressources par adresse (' + [...info.externes, ...info.relatives].slice(0, 3).join(', ') +
        ') : « Rendre autonome » les copie dans le document.';
    }
  }
  return '';
}
function couvertureWidgets(){
  const liste = inventaireWidgets();
  const statuts = liste.map(w => statutWidget(w.section, w.info));
  return { total: liste.length, fonctionnent: statuts.filter(fonctionneIci).length, partiels: statuts.filter(s => s.niveau === 'partiel').length };
}
function majCouvertureBarre(){
  const el = document.getElementById('navWidgets');
  if(!el) return;
  const c = couvertureWidgets();
  el.style.display = c.total ? '' : 'none';
  el.querySelector('.couverture').textContent = `${c.fonctionnent}/${c.total}`;
  el.title = `${c.fonctionnent} widget${c.fonctionnent > 1 ? 's' : ''} sur ${c.total} fonctionne${c.fonctionnent > 1 ? 'nt' : ''} ici sans réseau`;
}
/* Colonnes mappees enregistrees : { nom : colRef | [colRef] } -> texte */
function texteMappings(columnsMapping){
  if(!columnsMapping) return '';
  return Object.entries(columnsMapping).map(([nom, ref]) => {
    const col = r => (colByRef[r] ? colByRef[r].colId : (r ? '#' + r : '(aucune)'));
    return nom + ' → ' + (Array.isArray(ref) ? (ref.length ? ref.map(col).join(', ') : '(aucune)') : col(ref));
  }).join(' ; ');
}

/* Ecrit dans le document ce que Grist y ecrirait : options du widget
   (setOptions), niveau d'acces accorde. Le document ne vit qu'en memoire ;
   ca part avec « Enregistrer .grist ». La copie hors ligne n'est jamais
   montree au widget, et toujours gardee. */
function modifierCustomView(section, modifier){
  const lu = lireCustomView(section);
  if(lu.illisible) throw new Error('options de la section illisibles');
  const { opts, cv, enTexte, conteneur } = lu;
  modifier(cv);
  if(conteneur === 'customView') opts.customView = enTexte ? JSON.stringify(cv) : cv;
  const texte = JSON.stringify(opts);
  Donnees.ecrireMeta('_grist_Views_section', section.id, { options: texte });
  section.options = texte;
}
function enregistrerOptionsWidget(section, options){
  modifierCustomView(section, cv => {
    const avant = lireWidgetOptions(cv);
    const cache = avant ? avant[CLE_HORS_LIGNE] : undefined;
    let wo = options ? { ...options } : null;
    if(cache !== undefined) wo = { ...(wo || {}), [CLE_HORS_LIGNE]: cache };
    cv.widgetOptions = wo;
  });
}

/* =========================================================================
