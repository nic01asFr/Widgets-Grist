   Moteur de formules — Python (Pyodide embarqué, hors ligne) dans un Web Worker.
   Le calcul ne bloque jamais la page. Après un premier calcul complet en tâche
   de fond, chaque modification ne recalcule que les cellules concernées
   (suivi des dépendances cellule par cellule), comme Grist.
   ========================================================================= */
const Moteur = (() => {
  const CORPS = function(self){
    let py = null;
    const texte = u => new TextDecoder().decode(u);
    const G = globalThis;
    async function charger(a){
      // Pyodide refuse de tourner dans un « classic worker » (détecté par importScripts) : on masque importScripts, puis on charge son module ESM
      if(typeof G.importScripts === 'function') G.importScripts = undefined;
      const { loadPyodide } = await import(URL.createObjectURL(new Blob([a.loader], { type: 'text/javascript' })));
      const fetchOrig = G.fetch;
      G.fetch = (u, ...r) => String(u).endsWith('pyodide.asm.wasm')
        ? Promise.resolve(new Response(a.wasm, { headers: { 'Content-Type': 'application/wasm' } }))
        : fetchOrig.call(G, u, ...r);
      try{
        const createPyodideModule = (await import(URL.createObjectURL(new Blob([a.mjs], { type: 'text/javascript' })))).default;
        py = await loadPyodide({ indexURL: 'https://pyodide.invalid/', lockFileContents: texte(a.lock),
          stdLibURL: URL.createObjectURL(new Blob([a.zip])), createPyodideModule });
      } finally { G.fetch = fetchOrig; }
      py.FS.writeFile('/home/pyodide/gristcalc.py', a.gristcalc);
      py.runPython('import sys; sys.path.insert(0, "/home/pyodide"); import gristcalc');
    }
    self.onmessage = async e => {
      const m = e.data, rep = { id: m.id };
      try{
        if(m.type === 'init'){
          const t0 = performance.now();
          if(!py) await charger(m.assets);
          rep.charge_ms = Math.round(performance.now() - t0);
          let snap = m.snapshot;
          py.globals.set('__q', sql => { const r = snap[sql]; if(!r) throw new Error('requete absente du cliche : ' + sql); return r; });
          rep.res = JSON.parse(py.runPython('gristcalc.s_init(__q)'));
          snap = null;
        } else if(m.type === 'update'){
          py.globals.set('__upd', m.upd);
          rep.res = JSON.parse(py.runPython('gristcalc.s_update(__upd)'));
        } else if(m.type === 'full'){
          rep.res = JSON.parse(py.runPython('gristcalc.s_full()'));
        }
      }catch(err){ rep.erreur = String(err && err.message || err); }
      self.postMessage(rep);
    };
  };

  let pont = null, dbRef = null, colsParTable = null, pret = null;
  let file = new Set(), timer = null, enVol = false, seq = 0, attente = new Map(), actif = 0;
  const etatInitial = { phase: 'repos', texte: '' };
  let etat = etatInitial;
  function dire(phase, texte, dur){
    etat = { phase, texte }; Moteur.etat = etat;
    if(Moteur.surEtat) try{ Moteur.surEtat(phase, texte); }catch(_){}
    else badge(texte, dur);
  }
  let masquer = null;
  function badge(txt, dur){
    let b = document.getElementById('moteurBadge');
    if(!b){
      b = document.createElement('div'); b.id = 'moteurBadge';
      b.setAttribute('role', 'status');
      document.body.appendChild(b);
    }
    b.textContent = txt; b.style.opacity = txt ? '1' : '0';
    clearTimeout(masquer); if(dur) masquer = setTimeout(() => { b.style.opacity = '0'; }, dur);
  }
  async function asset(nom){
    const el = document.getElementById('asset-' + nom);
    if(!el) throw new Error('fichier embarqué manquant : ' + nom);
    const rep = await fetch('data:application/octet-stream;base64,' + el.textContent.trim());
    const flux = rep.body.pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(flux).arrayBuffer());
  }
  function creerPont(){
    if(pont) return pont;
    const recevoir = r => { const a = attente.get(r.id); if(a){ attente.delete(r.id); r.erreur ? a.ko(new Error(r.erreur)) : a.ok(r); } };
    try{
      const w = new Worker(URL.createObjectURL(new Blob(['(' + CORPS.toString() + ')(self)'], { type: 'text/javascript' })));
      w.onmessage = e => recevoir(e.data);
      w.onerror = e => { console.error('[moteur] worker', e.message); attente.forEach(a => a.ko(new Error('le worker a échoué'))); attente.clear(); };
      pont = { mode: 'worker', envoyer: (m, tr) => w.postMessage(m, tr || []) };
    }catch(e){
      console.warn('[moteur] worker indisponible, repli sur la page', e);
      const faux = { postMessage: m => recevoir(m) }; CORPS(faux);
      pont = { mode: 'page', envoyer: m => setTimeout(() => faux.onmessage({ data: m }), 0) };
    }
    return pont;
  }
  function appeler(msg, tr){
    return new Promise((ok, ko) => { const id = ++seq; attente.set(id, { ok, ko }); creerPont().envoyer({ ...msg, id }, tr); });
  }
  const sqlTable = (t, names) => 'select id,' + names.map(n => '"' + n + '"').join(',') + ' from "' + t + '" order by id';
  const lignes = sql => { const r = db.exec(sql); return r.length ? r[0].values : []; };
  function cliche(){
    const snap = {}; colsParTable = {};
    const s1 = 'select id,tableId from _grist_Tables';
    const s2 = 'select id,parentId,colId,type,isFormula,formula from _grist_Tables_column';
    const tabs = snap[s1] = lignes(s1), cols = snap[s2] = lignes(s2);
    for(const [ref, tid] of tabs){
      const names = cols.filter(c => c[1] === ref && !String(c[2]).startsWith('gristHelper_') && c[2] !== 'manualSort').map(c => c[2]);
      if(!names.length) continue;
      colsParTable[tid] = names; const sql = sqlTable(tid, names); snap[sql] = lignes(sql);
    }
    return snap;
  }
  function appliquer(changes){
    if(!changes || !changes.length) return;
    db.run('SAVEPOINT recalcul');
    try{
      const prep = {};
      for(const [t, c, id, kind, val] of changes){
        let v = val;
        if(kind === 'b') v = Uint8Array.from(atob(val), ch => ch.charCodeAt(0));
        else if(kind === 'z') v = null;
        const sql = `UPDATE "${t.replace(/"/g, '""')}" SET "${c.replace(/"/g, '""')}" = ? WHERE id = ?`;
        (prep[sql] = prep[sql] || db.prepare(sql)).run([v, id]);
      }
      Object.values(prep).forEach(s => s.free());
      db.run('RELEASE recalcul');
    }catch(e){ db.run('ROLLBACK TO recalcul'); db.run('RELEASE recalcul'); throw e; }
  }
  function demarrer(){
    if(pret && dbRef === db) return pret;
    dbRef = db; file.clear();
    pret = (async () => {
      dire('calcul', 'Préparation du moteur de formules…');
      const assets = {}; const tr = [];
      for(const n of ['wasm', 'mjs', 'zip', 'lock', 'loader', 'gristcalc']){ assets[n] = await asset(n); }
      const snapshot = cliche();
      const r = await appeler({ type: 'init', assets, snapshot });
      appliquer(r.res.changes); if(r.res.changes.length) rafraichirApresEcriture();
      Moteur.init_ms = r.res.ms; Moteur.dernier = r.res;
      if(r.res.nerr) console.warn('[moteur] formules non recalculables :', r.res.nerr, r.res.errors);
      dire('pret', 'Formules à jour');
      return r;
    })().catch(e => { console.error('[moteur]', e); pret = null; dire('erreur', 'Moteur de formules indisponible : ' + e.message, 6000); throw e; });
    return pret;
  }
  async function vider(){
    timer = null;
    if(enVol) return;
    enVol = true;
    try{
      while(file.size){
        const tabs = [...file]; file.clear();
        await demarrer();
        const upd = {};
        for(const t of tabs){ const n = colsParTable && colsParTable[t]; if(n) upd[t] = lignes(sqlTable(t, n)); }
        if(!Object.keys(upd).length) continue;
        dire('calcul', 'Recalcul des formules…');
        const t0 = performance.now();
        const r = await appeler({ type: 'update', upd });
        appliquer(r.res.changes);
        if(r.res.changes.length) rafraichirApresEcriture();
        if(r.res.nerr) console.warn('[moteur] formules non recalculables :', r.res.nerr, r.res.errors);
        r.res.total_ms = Math.round(performance.now() - t0); Moteur.dernier = r.res;
        dire('pret', 'Formules à jour — ' + r.res.changes.length + ' cellule' + (r.res.changes.length > 1 ? 's' : '') + ' recalculée' + (r.res.changes.length > 1 ? 's' : '') + ' (' + r.res.total_ms + ' ms)', 3000);
      }
    }catch(e){ console.error('[moteur]', e); dire('erreur', 'Recalcul impossible : ' + e.message, 6000); }
    finally{ enVol = false; if(file.size) timer = setTimeout(vider, 30); }
  }
  return {
    dernier: null, etat: etatInitial, surEtat: null,
    get mode(){ return pont && pont.mode; },
    /* demarre le moteur en tache de fond pour le document courant (a appeler apres ouverture) */
    init(){ return Confiance.ok ? demarrer() : Promise.resolve(); },
    planifier(tables){
      if(!Confiance.ok){ dire('repos', 'Formules non recalculées : code du document non exécuté', 4000); return; }
      (tables || []).filter(t => t && !String(t).startsWith('_grist')).forEach(t => file.add(t));
      if(!file.size) return;
      clearTimeout(timer); timer = setTimeout(vider, 120);
    },
    async attendre(){ while(timer || enVol || file.size) await new Promise(r => setTimeout(r, 50)); if(pret) await pret.catch(() => {}); },
    async tout(){ await demarrer(); const r = await appeler({ type: 'full' }); appliquer(r.res.changes); if(r.res.changes.length) rafraichirApresEcriture(); return r.res; },
  };
})();

/* =========================================================================
