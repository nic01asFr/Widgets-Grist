   Couche d'acces aux donnees
   Tout ce que le lecteur lit ou ecrit du document passe par `Donnees` :
   rien d'autre ne touche a SQLite. Aujourd'hui, SourceMemoire : le .grist
   ouvert dans sql.js, en memoire du navigateur. Demain, une source « API
   serveur » (le meme lecteur servi par un petit serveur qui garde le
   fichier SQLite de l'application) la remplace sans toucher au reste :
     ouvrir(octets)               charge un document (.grist)
     requete(sql, params)         lecture, lignes [{colonne: valeur}]
     appliquerActions(actions)    ecriture de donnees, actions Grist
                                  (AddRecord, BulkUpdateRecord...), tout ou
                                  rien -> { retValues } (ou sa promesse)
     ecrireMeta(table, id, champs) ecriture de metadonnees (_grist_Views,
                                  _grist_Views_section : titres, options de
                                  widget, niveau d'acces)
     exporter()                   octets du document (Enregistrer .grist)
   Une source serveur peut garder une replique locale (le meme sql.js) pour
   les lectures, synchrones ici, et relayer les ecritures a son API ; le
   cote hote de grain-rpc accepte deja une ecriture asynchrone.
   ========================================================================= */
const SourceMemoire = {
  nom: 'mémoire du navigateur',
  ouvrir(octets){ db = new SQL.Database(octets); },
  requete(sql, params){
    const res = db.exec(sql, params);
    if(!res.length) return [];
    const { columns, values } = res[0];
    return values.map(row => Object.fromEntries(columns.map((c,i)=>[c, decodeCell(row[i])])));
  },
  appliquerActions(actions){ return appliquerActionsMemoire(actions); },
  ecrireMeta(table, id, champs){
    if(!/^_grist_Views(_section)?$/.test(table)) throw new Error('métadonnée non modifiable ici : ' + table);
    const noms = Object.keys(champs);
    db.run(`UPDATE ${table} SET ${noms.map(n => '"' + n.replace(/"/g, '""') + '"=?').join(',')} WHERE id=?`, [...noms.map(n => champs[n]), id]);
  },
  /* pièces jointes : _grist_Attachments (métadonnées) + _gristsys_Files (octets) */
  piece(id){
    try{
      const a = db.exec("SELECT fileIdent, fileName, fileType FROM _grist_Attachments WHERE id = ? AND (timeDeleted IS NULL OR timeDeleted = 0)", [Number(id)]);
      if(!a.length || !a[0].values.length) return null;
      const [ident, nom, type] = a[0].values[0];
      const f = db.exec("SELECT data FROM _gristsys_Files WHERE ident = ?", [ident]);
      if(!f.length || !f[0].values.length) return null;
      const d = f[0].values[0][0];
      if(!d || !d.byteLength) return null;          // pièce rangée hors du fichier (storageId)
      const b = d.subarray(0, 12); let t = type;
      if(!t){   /* fileType vide dans certains fichiers : on le déduit des premiers octets, puis de l'extension */
        if(b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) t = 'image/jpeg';
        else if(b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) t = 'image/png';
        else if(b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) t = 'image/gif';
        else if(b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) t = 'image/webp';
        else if(b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) t = 'application/pdf';
        else t = ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf', heic: 'image/heic' })[((nom || '').match(/\.([A-Za-z0-9]+)$/) || [])[1] ? ((nom || '').match(/\.([A-Za-z0-9]+)$/)[1]).toLowerCase() : ''] || 'application/octet-stream';
      }
      return { octets: d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength), type: t, nom: nom || '' };
    }catch(e){ return null; }
  },
  async ajouterPiece(p){
    if(!p || !p.octets) throw new Error('pièce vide');
    const oct = p.octets instanceof Uint8Array ? p.octets : new Uint8Array(p.octets);
    if(!oct.byteLength) throw new Error('pièce vide');
    if(oct.byteLength > 50 * 1024 * 1024) throw new Error('pièce trop volumineuse (50 Mo max)');
    if(!db.exec("SELECT 1 FROM sqlite_master WHERE name = '_grist_Attachments'").length) throw new Error('ce document ne gère pas les pièces jointes (table _grist_Attachments absente)');
    const type = String(p.type || 'application/octet-stream');
    const nom = String(p.nom || ('piece-' + Date.now()));
    let ext = (nom.match(/\.([A-Za-z0-9]{1,8})$/) || [])[1];
    if(!ext) ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' })[type] || 'bin';
    const h = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', oct))).map(b => b.toString(16).padStart(2, '0')).join('');
    const ident = h + '.' + ext.toLowerCase();
    db.run("CREATE TABLE IF NOT EXISTS _gristsys_Files (id INTEGER PRIMARY KEY, ident TEXT UNIQUE, data BLOB, storageId TEXT)");
    if(!db.exec("SELECT 1 FROM _gristsys_Files WHERE ident = ?", [ident]).length) db.run("INSERT INTO _gristsys_Files (ident, data) VALUES (?, ?)", [ident, oct]);
    const cols = db.exec("PRAGMA table_info(_grist_Attachments)")[0].values.map(r => r[1]);
    const val = { fileIdent: ident, fileName: nom, fileType: type, fileSize: oct.byteLength, fileExt: '.' + ext.toLowerCase(),
                  imageHeight: p.hauteur || 0, imageWidth: p.largeur || 0, timeDeleted: null, timeUploaded: Date.now() / 1000 };
    const noms = Object.keys(val).filter(k => cols.includes(k));
    db.run('INSERT INTO _grist_Attachments (' + noms.join(',') + ') VALUES (' + noms.map(() => '?').join(',') + ')', noms.map(k => val[k]));
    return db.exec("SELECT last_insert_rowid()")[0].values[0][0];
  },
  /* retire du fichier les pièces qu'aucune cellule Attachments ne référence plus (photo / document retiré) ; rend le nombre purgé */
  purgerPieces(){
    try{
      if(!db.exec("SELECT 1 FROM sqlite_master WHERE name = '_grist_Attachments'").length) return 0;
      const cols = db.exec("SELECT t.tableId, c.colId FROM _grist_Tables_column c JOIN _grist_Tables t ON t.id = c.parentId WHERE c.type = 'Attachments'");
      const vues = new Set();
      if(cols.length) for(const [t, c] of cols[0].values){
        const r = db.exec('SELECT "' + c + '" FROM "' + t + '"');
        if(r.length) for(const [v] of r[0].values){ if(v == null || v === '') continue; if(typeof v !== 'string' || v[0] !== '[') return 0; const ids = parseRefListRaw(v); ids.forEach(n => vues.add(Number(n))); }
      }
      const tous = db.exec("SELECT id FROM _grist_Attachments");
      const orph = tous.length ? tous[0].values.map(r => r[0]).filter(i => !vues.has(Number(i))) : [];
      if(!orph.length) return 0;
      db.run("DELETE FROM _grist_Attachments WHERE id IN (" + orph.join(',') + ")");
      if(db.exec("SELECT 1 FROM sqlite_master WHERE name = '_gristsys_Files'").length)
        db.run("DELETE FROM _gristsys_Files WHERE ident NOT IN (SELECT fileIdent FROM _grist_Attachments)");
      return orph.length;
    }catch(e){ return 0; }
  },
  exporter(){ try{ SourceMemoire.purgerPieces(); }catch(_){} return db.export(); },
};
let Donnees = SourceMemoire;
/* localStorage des widgets : gardé ici (le cadre du widget n'y a pas accès), une clé par document */
function lsCle(){ try{ return 'lecteurLS:' + (document.getElementById('docTitle').textContent || '').replace(/^● /, ''); }catch(_){ return 'lecteurLS:doc'; } }
function lsLire(){ try{ return JSON.parse(localStorage.getItem(lsCle()) || '{}') || {}; }catch(_){ return {}; } }
function lsEcrire(m){
  try{
    const o = lsLire();
    if(m.op === 'set') o[m.k] = m.v; else if(m.op === 'del') delete o[m.k]; else if(m.op === 'clear') Object.keys(o).forEach(k => delete o[k]);
    localStorage.setItem(lsCle(), JSON.stringify(o));
  }catch(_){}
}
/* vignettes des pièces jointes : remplit les puces .piece-chip dès qu'elles apparaissent */
(function(){
  const urls = new Map();
  function hydrater(n){
    const id = Number(n.dataset.piece); if(!id || n.dataset.ok) return; n.dataset.ok = '1';
    let p = urls.get(id);
    if(!p){
      p = Promise.resolve().then(() => { const r = Donnees.piece && Donnees.piece(id); return r ? { url: URL.createObjectURL(new Blob([r.octets], { type: r.type })), type: r.type, nom: r.nom } : null; });
      urls.set(id, p);
    }
    p.then(r => {
      if(!r){ n.textContent = id + ' (hors fichier)'; n.classList.add('piece-absente'); return; }
      if(/^image\//.test(r.type)){ n.textContent = ''; const im = document.createElement('img'); im.src = r.url; im.alt = r.nom; im.style.cssText = 'height:36px;max-width:64px;object-fit:cover;border-radius:4px;vertical-align:middle;cursor:zoom-in'; im.onclick = () => window.open(r.url, '_blank'); n.appendChild(im); }
      else { n.textContent = r.nom || id; n.style.cursor = 'pointer'; n.onclick = () => window.open(r.url, '_blank'); }
    });
  }
  new MutationObserver(ms => { for(const m of ms) for(const a of m.addedNodes){ if(a.nodeType !== 1) continue; if(a.matches && a.matches('.piece-chip')) hydrater(a); a.querySelectorAll && a.querySelectorAll('.piece-chip:not([data-ok])').forEach(hydrater); } })
    .observe(document.documentElement, { childList: true, subtree: true });
})();
function q(sql, params){ return Donnees.requete(sql, params); }
function loadModel(){
  colByRef = {};
  q("SELECT * FROM _grist_Tables_column").forEach(c => colByRef[c.id]=c);
  tableIdById = {};
  q("SELECT id, tableId FROM _grist_Tables").forEach(t => tableIdById[t.id]=t.tableId);
}

/* --- résolution Ref / RefList ---
   RefList stocké en SQLite comme un tableau JSON brut en texte (ex. "[6,2,3]"),
   confirmé le 14/09/2026 sur un vrai document —
   pas le format ['L', ...] de l'API REST. */
function parseRefListRaw(raw){
  if(raw === null || raw === undefined || raw === '') return [];
  try{
    const arr = JSON.parse(raw);
    if(Array.isArray(arr)) return (arr[0] === 'L') ? arr.slice(1) : arr;
  }catch(e){}
  return [];
}
function resolveOne(visibleColRef, rawId){
  if(rawId === null || rawId === undefined || rawId === 0) return null;
  const visCol = colByRef[visibleColRef];
  if(!visCol) return '#' + rawId;
  const targetTable = tableIdById[visCol.parentId];
  if(!targetTable) return '#' + rawId;
  const rows = q(`SELECT "${visCol.colId}" as v FROM "${targetTable}" WHERE id = ?`, [rawId]);
  return rows.length ? String(rows[0].v) : '#' + rawId;
}
function refDisplay(col, raw){ return resolveOne(col.visibleCol, raw) ?? ''; }
function refListDisplay(col, raw){
  return parseRefListRaw(raw).map(id => resolveOne(col.visibleCol, id) ?? ('#'+id));
}

function formatCell(col, raw){
  if(raw === null || raw === undefined || raw === '') return { html:'', cls:'empty' };
  const t = col.type || 'Text';
  if(t === 'Choice') return { html: puceChoix(col, raw), cls:'' };
  if(t === 'ChoiceList'){ const l = listeChoix(raw); return { html: l.map(v => puceChoix(col, v)).join(''), cls: l.length ? '' : 'empty' }; }
  if(t.startsWith('RefList:')){
    const labels = refListDisplay(col, raw);
    if(!labels.length) return { html:'', cls:'empty' };
    return { html: parseRefListRaw(raw).map(id => puceRef(col, id)).join(''), cls:'' };
  }
  if(t.startsWith('Ref:')) return raw ? { html: puceRef(col, raw), cls:'' } : { html:'', cls:'empty' };
  if(t === 'Attachments'){
    const ids = parseRefListRaw(raw).filter(n => Number.isInteger(n));
    if(!ids.length) return { html:'', cls:'empty' };
    return { html: ids.map(i => `<span class="piece-chip" data-piece="${i}" title="Pièce jointe ${i}">${i}</span>`).join(' '), cls:'' };
  }
  if(t === 'Bool') return { html: raw ? '<span class="bool-yes" role="img" aria-label="oui">✓</span>' : '<span class="bool-no" role="img" aria-label="non">–</span>', cls:'' };
  if(t === 'Numeric' || t === 'Int'){
    const n = Number(raw);
    return { html: escapeHtml(Number.isFinite(n) ? n.toLocaleString('fr-FR') : String(raw)), cls:'num' };
  }
  if(t === 'Date' || t.startsWith('DateTime')){
    // Grist range Date et DateTime en secondes depuis 1970 (une Date a minuit UTC)
    const d = new Date(Number(raw) * 1000);
    if(typeof raw !== 'number' || isNaN(d)) return { html: escapeHtml(String(raw)), cls:'' };
    let txt;
    try{ txt = t === 'Date' ? d.toLocaleDateString('fr-FR', { timeZone: 'UTC' }) : d.toLocaleString('fr-FR', { timeZone: t.split(':')[1] || undefined }); }
    catch(e){ txt = d.toLocaleString('fr-FR'); }
    return { html: escapeHtml(txt), cls:'' };
  }
  if(raw instanceof Uint8Array) return { html: escapeHtml(`(${raw.length} octets)`), cls:'' };
  if(typeof raw === 'object') return { html: escapeHtml(texteObjetGrist(raw)), cls:'' };
  return { html: escapeHtml(String(raw)), cls:'' };
}
/* Valeur encodee a la Grist (objtypes : ['L', ...], ['O', {...}], ['d', n],
   ['R', table, id], ['E', ...]) rendue comme Grist l'affiche a peu pres. */
function texteObjetGrist(v){
  if(v === null || v === undefined) return '';
  if(!Array.isArray(v)) return typeof v === 'object' ? JSON.stringify(v) : String(v);
  const [code, ...args] = v;
  switch(code){
    case 'L': return '[' + args.map(a => typeof a === 'string' ? JSON.stringify(a) : texteObjetGrist(a)).join(', ') + ']';
    case 'O': return JSON.stringify(Object.fromEntries(Object.entries(args[0] || {}).map(([k, x]) => [k, Array.isArray(x) ? texteObjetGrist(x) : x])));
    case 'd': return new Date(args[0] * 1000).toISOString().slice(0, 10);
    case 'D': return new Date(args[0] * 1000).toISOString().replace('T', ' ').slice(0, 19);
    case 'R': return `${args[0]}[${args[1]}]`;
    case 'r': return `${args[0]}[${JSON.stringify(args[1])}]`;
    case 'E': return '#' + (args[0] || 'Erreur');
    case 'P': return 'Loading...';
  }
  return JSON.stringify(v);
}

/* =========================================================================
