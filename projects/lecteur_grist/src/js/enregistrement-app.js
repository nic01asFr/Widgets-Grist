let modifs = 0;
/* le HTML s'enregistre SUR LUI-MÊME : nom proposé = nom réel du fichier ; la poignée choisie est mémorisée (IndexedDB)
   pour ne plus rien demander ensuite (seule une autorisation d'écriture est redemandée à chaque session) */
const HTML_NOM = (() => { try{ if(location.protocol === 'file:'){ const n = decodeURIComponent(location.pathname.split('/').pop() || ''); if(/\.html?$/i.test(n)) return n; } }catch(_){} return null; })();
function nomHtmlParDefaut(){ return HTML_NOM || (((document.getElementById('docTitle') || {}).textContent || 'app').replace(/\.grist$/i, '').replace(/^● /, '') + '.html'); }
function idbPoignees(){ return new Promise((ok, ko) => { const r = indexedDB.open('lecteur-grist-poignees', 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }); }
async function poigneeLire(){ try{ const d = await idbPoignees(); return await new Promise(ok => { const q = d.transaction('h').objectStore('h').get(location.href); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); }); }catch(_){ return null; } }
async function poigneeGarder(h){ try{ const d = await idbPoignees(); d.transaction('h', 'readwrite').objectStore('h').put(h, location.href); }catch(_){} }
async function adopterPoignee(){
  const h = window.__htmlHandlePendant; if(!h) return false;
  try{ const p = (await h.queryPermission({ mode: 'readwrite' })) === 'granted' ? 'granted' : await h.requestPermission({ mode: 'readwrite' });
       if(p === 'granted'){ window.__htmlHandle = h; window.__htmlHandlePendant = null; return true; } }catch(_){}
  return false;
}
(async () => { const h = await poigneeLire(); if(!h) return; if(HTML_NOM && h.name !== HTML_NOM) return;
  try{ if((await h.queryPermission({ mode: 'readwrite' })) === 'granted'){ window.__htmlHandle = h; try{ Coque.majEtat(); }catch(_){} } else window.__htmlHandlePendant = h; }catch(_){} })();
{ const _mm = marquerModifie; marquerModifie = function(v){ if(v) modifs++; const r = _mm(v); try{ Coque.majEtat(); }catch(_){} if(v) planifierAuto(); return r; }; }
const Auto = { actif: !!window.COQUE_CFG, t: null, enCours: false };
function planifierAuto(){ if(!Auto.actif || !docModifie) return; clearTimeout(Auto.t); Auto.t = setTimeout(lancerAuto, 1500); }
async function lancerAuto(){
  if(Auto.enCours){ planifierAuto(); return; }
  if(!Auto.actif || !docModifie) return;
  if(!window.__htmlHandle && !gristHandle){ try{ Coque.majEtat(); Coque.avertir(); }catch(_){} return; }
  await sauvegarder(true);
}
async function ecrireGristSilencieux(){
  const bytes = Donnees.exporter();
  await ecrireDansHandle(gristHandle, bytes);
}
async function enregistrerDansHtml(opts){
  const auto = !!(opts && opts.auto);
  try{
    if(!auto){ try{ db.run('VACUUM'); }catch(_){} }
    if(!window.__htmlHandle){
      if(auto || !window.showSaveFilePicker){ if(auto) return null; }
      else window.__htmlHandle = await window.showSaveFilePicker({ suggestedName: nomHtmlParDefaut(), startIn: window.__htmlHandlePendant || 'downloads', types: [{ description: 'Page HTML', accept: { 'text/html': ['.html'] } }] });
    }
    const bytes = Donnees.exporter();
    const gz = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    const b64 = await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result.split(',')[1]); fr.readAsDataURL(new Blob([gz])); });
    const re = /(<script type="text\/plain" id="asset-doc">)[\s\S]*?(<\/script>)/;
    if(!re.test(PRISTINE)) throw new Error('bloc du document introuvable dans la page');
    const html = PRISTINE.replace(re, (m, a, b) => a + b64 + b);
    const blob = new Blob([html], { type: 'text/html' });
    if(window.__htmlHandle) await ecrireDansHandle(window.__htmlHandle, blob);
    else telecharger(blob, 'app.html');
    if(!auto) { marquerModifie(false); setStatus('Enregistré dans le HTML (' + Math.round(blob.size / 1048576) + ' Mo)'); }
    return html;
  }catch(e){
    if(e && e.name === 'AbortError') return null;
    console.error(e); afficherToast('Enregistrement dans le HTML impossible : ' + e.message, true); return null;
  }
}
async function sauvegarder(auto){
  if(Auto.enCours) return; Auto.enCours = true;
  const m0 = modifs; const cibles = [];
  try{
    try{ await Moteur.attendre(); }catch(_){}
    if(window.__htmlHandle){ if(await enregistrerDansHtml({ auto })) cibles.push('HTML'); }
    if(gristHandle){ try{ await ecrireGristSilencieux(); cibles.push(gristHandle.name); }catch(e){ console.error(e); afficherToast('Enregistrement .grist impossible : ' + e.message, true); } }
    if(cibles.length){
      if(modifs === m0) marquerModifie(false);
      Coque.enregistre(cibles.join(' + '));
      if(!auto) afficherToast('Enregistré — ' + cibles.join(' + ') + ' (' + new Date().toLocaleTimeString() + ')');
    }
  } finally { Auto.enCours = false; if(modifs !== m0) planifierAuto(); }
}
async function choisirHtml(){
  if(await adopterPoignee()){ Auto.actif = true; docModifie = true; await sauvegarder(false); try{ Coque.majEtat(); }catch(_){} return; }
  if(!window.showSaveFilePicker){ afficherToast('Ce navigateur ne permet pas l’écriture directe : utilisez Chrome ou Edge.', true); return; }
  try{
    window.__htmlHandle = await window.showSaveFilePicker({ suggestedName: nomHtmlParDefaut(), startIn: window.__htmlHandlePendant || 'downloads', types: [{ description: 'Page HTML', accept: { 'text/html': ['.html'] } }] });
    poigneeGarder(window.__htmlHandle); Auto.actif = true; docModifie = true; await sauvegarder(false); try{ Coque.majEtat(); }catch(_){}
  }catch(e){ if(!e || e.name !== 'AbortError') afficherToast('Impossible : ' + (e && e.message), true); }
}
function choisirCible(){
  return new Promise(ok => {
    const v = document.createElement('div');
    v.className = 'voile';
    v.innerHTML = '<div class="dialogue-ds" role="dialog" aria-modal="true" aria-labelledby="cibleTitre"><h2 id="cibleTitre">Où enregistrer ?</h2>' +
      '<p>Ensuite, chaque modification est enregistrée automatiquement au même endroit.</p><div class="choix">' +
      '<button id="cibleHtml" class="btn primary">Dans ce fichier HTML (l’app se réécrit elle-même)</button>' +
      '<button id="cibleGrist" class="btn">Dans un fichier .grist (copie de vos données)</button>' +
      '<button id="cibleNon" class="btn">Annuler</button></div></div>';
    v.addEventListener('keydown', e => { if(e.key === 'Escape') v.querySelector('#cibleNon').click(); });
    document.body.appendChild(v);
    const fin = r => { v.remove(); ok(r); };
    v.querySelector('#cibleHtml').onclick = () => fin('html');
    v.querySelector('#cibleGrist').onclick = () => fin('grist');
    v.querySelector('#cibleNon').onclick = () => fin(null);
    v.querySelector('#cibleHtml').focus();
  });
}
if(window.COQUE_CFG) sauvegardeRapide = async function(){
  if(!window.__htmlHandle && window.__htmlHandlePendant) await adopterPoignee();
  if(!window.__htmlHandle && !gristHandle){
    /* app ouverte depuis un fichier .html : la cible est connue (ce fichier), on ne demande pas « où enregistrer ? » ;
       le navigateur impose seulement de désigner ce fichier une fois (nom déjà proposé), ensuite la poignée est mémorisée */
    const cible = HTML_NOM ? 'html' : await choisirCible(); if(!cible) return;
    if(cible === 'html'){ await choisirHtml(); return; }
    await saveGristFile(); Auto.actif = true; try{ Coque.enregistre(gristHandle ? gristHandle.name : '.grist'); }catch(_){} return;
  }
  return sauvegarder(false);
};
function confirmerPerte(){
  return new Promise(ok => {
    const d = document.createElement('dialog'); d.className = 'dialogue-ds';
    d.innerHTML = '<h2>Modifications non enregistrées</h2><p>Ouvrir un autre document fera perdre ces modifications.</p>' +
      '<div class="actions"><button class="btn" value="non" autofocus>Annuler</button><button class="btn primary" value="oui">Ouvrir et les perdre</button></div>';
    d.querySelectorAll('button').forEach(b => b.onclick = () => d.close(b.value));
    d.addEventListener('close', () => { d.remove(); ok(d.returnValue === 'oui'); });
    document.body.append(d); d.showModal();
  });
}
(() => {
  const sg = document.getElementById('saveGrist'); if(!sg) return;
  const b = document.createElement('button'); b.className = 'btn'; b.id = 'openGrist'; b.style.display = 'none';
  b.addEventListener('click', async () => {
    if(docModifie && !await confirmerPerte()) return;
    try{
      const [h] = await window.showOpenFilePicker({ types: [{ description: 'Document Grist', accept: { 'application/octet-stream': ['.grist'] } }] });
      await ouvrirHandle(h); marquerModifie(false); Moteur.init().catch(() => {});
      const it = __vueItem(); if(it) it.click();
    }catch(e){ if(!e || e.name !== 'AbortError') afficherToast('Ouverture impossible : ' + (e && e.message), true); }
  });
  sg.after(b);
})();
window.addEventListener('beforeunload', e => { if(docModifie && !window.__htmlHandle && !gristHandle){ e.preventDefault(); e.returnValue = ''; } });

/* ConfigIngestion — à l'ouverture d'un .grist par le lecteur seul : propose l'aspect de l'app (thème du document, couleur choisie, ou neutre), le titre et la vue de départ,
   montre l'effet en direct, puis fabrique l'app HTML autonome (le lecteur se recopie avec le document). Rien n'est écrit dans le document sans le geste « Créer ».
   Dégradation : thème du document → couleur choisie → neutre. Aucune connaissance d'un document en particulier. */
const ConfigIngestion = (() => {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const one = (sql, p) => q(sql, p)[0];
  let etat = null, boite = null, surColler = null;

  /* ---- Icône de l'app (favicon) : image choisie, photographiée, collée ou lue à une adresse, recadrée en carré 192 px (PNG) ---- */
  const TAILLE_ICONE = 192;
  function iconeDepuisImage(img){
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    if(!w || !h) throw new Error('image vide');
    const c = document.createElement('canvas'); c.width = c.height = TAILLE_ICONE;
    const g = c.getContext('2d'); const cote = Math.min(w, h);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (w - cote) / 2, (h - cote) / 2, cote, cote, 0, 0, TAILLE_ICONE, TAILLE_ICONE);
    return c.toDataURL('image/png');
  }
  function chargerImage(src, cors){
    return new Promise((ok, ko) => { const i = new Image(); if(cors) i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ko(new Error('image illisible')); i.src = src; });
  }
  async function iconeDepuisBlob(blob){
    if(!/^image\//.test(blob.type || '')) throw new Error('ce fichier n’est pas une image');
    const u = URL.createObjectURL(blob);
    try{ return iconeDepuisImage(await chargerImage(u)); } finally { URL.revokeObjectURL(u); }
  }
  async function iconeDepuisAdresse(adr){
    if(/^data:image\//i.test(adr)) return iconeDepuisImage(await chargerImage(adr));
    try{ const r = await fetch(adr, { mode: 'cors' }); if(!r.ok) throw new Error('HTTP ' + r.status); return await iconeDepuisBlob(await r.blob()); }
    catch(_){ try{ return iconeDepuisImage(await chargerImage(adr, true)); }catch(e){ throw new Error('cette adresse ne laisse pas lire l’image (téléchargez-la puis importez-la)'); } }
  }
  function svgLettre(couleur){
    return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="10" fill="' + couleur + '"/><text x="24" y="33" font-family="Segoe UI,Arial" font-size="26" font-weight="700" text-anchor="middle" fill="#fff">' + esc((etat.titre || 'A').trim().charAt(0).toUpperCase()) + '</text></svg>');
  }
  function couleurApp(){ try{ const th = ThemeDoc.etat().theme || {}; return th['--kit-action'] || (etat.aspect === 'perso' ? etat.principal : CLAIR); }catch(_){ return CLAIR; } }
  async function poserIcone(fn){
    const m = boite && boite.querySelector('#cfgMsg');
    try{ etat.icone = await fn(); if(m) m.textContent = ''; majApercuIcone(); }
    catch(e){ if(m) m.textContent = 'Icône refusée : ' + e.message; }
  }
  function majApercuIcone(){
    const im = boite && boite.querySelector('#cfgIcoApercu'); if(!im) return;
    im.src = etat.icone || svgLettre(couleurApp());
    const r = boite.querySelector('#cfgIcoRetirer'); if(r) r.hidden = !etat.icone;
    const t = boite.querySelector('#cfgIcoEtat'); if(t) t.textContent = etat.icone ? 'Image choisie, recadrée en carré.' : 'Par défaut : l’initiale du titre sur la couleur de l’app.';
  }

  function vues(){ try{ if(!q("SELECT name FROM sqlite_master WHERE name='_grist_Pages'").length) return q('SELECT name AS n FROM _grist_Views ORDER BY id').map(r => r.n).filter(Boolean);
     return q('SELECT v.name AS n FROM _grist_Pages p JOIN _grist_Views v ON v.id = p.viewRef ORDER BY p.pagePos').map(r => r.n).filter(Boolean); }catch(_){ return []; } }
  const canon = v => v === null || typeof v !== 'object' ? JSON.stringify(v) : Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  async function empreinte(td){
    try{ const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canon(td) + '\n'))); let s = ''; b.forEach(x => s += String.fromCharCode(x)); return 'sha256-' + btoa(s); }catch(_){ return ''; }
  }
  const CLAIR = '#3E5DE7';   // ds-permis : graine du thème dérivé
  function themedefPerso(){
    const td = { version: 'themedef-1.0', nom: String(etat.titre || 'Application').slice(0, 80), graines: { principal: etat.principal }, police: 'sans', modes: { sombre: 'derive' } };
    if(etat.secondaire) td.graines.secondaire = etat.secondaire;
    return td;
  }
  function essayer(){
    const r = etat.aspect === 'perso' ? ThemeDoc.essayer(themedefPerso()) : etat.aspect === 'neutre' ? ThemeDoc.essayer(false) : ThemeDoc.essayer(undefined);
    const m = boite && boite.querySelector('#cfgMsg');
    if(m) m.textContent = etat.aspect === 'perso' && !r.theme ? 'Cette couleur est refusée par les règles de contraste du kit (' + (r.raison || 'refus') + '). Essayez une couleur plus foncée.' : '';
  }

  /** Écrit le thème dans le document : ajoute la ligne (et la table, avec ses métadonnées Grist, si elle manque). Geste explicite de la personne. */
  async function ecrireTheme(td){
    const cle = 'app', json = JSON.stringify(td), now = Math.floor(Date.now() / 1000), h = await empreinte(td);
    const ligne = () => db.run('INSERT INTO "Theme_document" (cle,themedef,actif,maj,version,hash) VALUES (?,?,?,?,?,?)', [cle, json, 1, now, td.version, h]);
    if(q("SELECT name FROM sqlite_master WHERE type='table' AND name='Theme_document'").length){ db.run('UPDATE "Theme_document" SET actif = 0'); db.run('DELETE FROM "Theme_document" WHERE cle = ?', [cle]); ligne(); return 'ligne'; }
    const mx = t => (one('SELECT MAX(id) m FROM ' + t) || {}).m || 0;
    const ins = (t, r) => { const ok = new Set(q('PRAGMA table_info(' + t + ')').map(c => c.name)); const k = Object.keys(r).filter(x => ok.has(x)); db.run('INSERT INTO ' + t + ' (' + k.join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')', k.map(x => r[x])); };
    const tpl = one('SELECT * FROM _grist_Tables WHERE COALESCE(summarySourceTable,0) = 0 ORDER BY id LIMIT 1') || one('SELECT * FROM _grist_Tables ORDER BY id LIMIT 1');
    if(!tpl) throw new Error('aucune table modèle dans ce document');
    const colTxt = one("SELECT * FROM _grist_Tables_column WHERE parentId = ? AND type = 'Text' AND COALESCE(isFormula,0) = 0 LIMIT 1", [tpl.id]) || one("SELECT * FROM _grist_Tables_column WHERE parentId = ? AND COALESCE(isFormula,0) = 0 LIMIT 1", [tpl.id]);
    const colMs = one("SELECT * FROM _grist_Tables_column WHERE parentId = ? AND type = 'ManualSortPos' LIMIT 1", [tpl.id]) || colTxt;
    if(!colTxt) throw new Error('table modèle atypique');
    const vue = one('SELECT * FROM _grist_Views WHERE id = ?', [tpl.primaryViewId]);
    const tid = mx('_grist_Tables') + 1, vid = mx('_grist_Views') + 1, s1 = mx('_grist_Views_section') + 1, s2 = s1 + 1, c0 = mx('_grist_Tables_column') + 1; let f0 = mx('_grist_Views_section_field') + 1;
    db.run('SAVEPOINT theme_doc');
    try{
      ins('_grist_Tables', { ...tpl, id: tid, tableId: 'Theme_document', primaryViewId: vue ? vid : 0, ...(tpl.rawViewSectionRef ? { rawViewSectionRef: s1 } : {}), ...(tpl.recordCardViewSectionRef ? { recordCardViewSectionRef: s2 } : {}) });
      if(vue) ins('_grist_Views', { ...vue, id: vid, name: 'Theme_document' });
      const secs = [[s1, tpl.rawViewSectionRef], [s2, tpl.recordCardViewSectionRef]].filter(x => x[1]);
      for(const [sid, ref] of secs){ const m = one('SELECT * FROM _grist_Views_section WHERE id = ?', [ref]); if(m) ins('_grist_Views_section', { ...m, id: sid, tableRef: tid }); }
      const cols = [['manualSort', 'ManualSortPos', colMs], ['cle', 'Text', colTxt], ['themedef', 'Text', colTxt], ['actif', 'Bool', colTxt], ['maj', 'Numeric', colTxt], ['version', 'Text', colTxt], ['hash', 'Text', colTxt]];
      const ids = {};
      cols.forEach(([n, t, m], i) => { ids[n] = c0 + i; ins('_grist_Tables_column', { ...m, id: c0 + i, parentId: tid, parentPos: c0 + i, colId: n, type: t, label: n, widgetOptions: '' }); });
      for(const [sid, ref] of secs){ const m = one('SELECT * FROM _grist_Views_section_field WHERE parentId = ? LIMIT 1', [ref]); if(!m) continue; for(const n of ['cle', 'themedef', 'actif', 'maj', 'version', 'hash']){ ins('_grist_Views_section_field', { ...m, id: f0, parentId: sid, parentPos: f0, colRef: ids[n], widgetOptions: '' }); f0++; } }
      db.run('CREATE TABLE "Theme_document" (id INTEGER PRIMARY KEY, "manualSort" NUMERIC DEFAULT 1e999, "cle" TEXT DEFAULT \'\', "themedef" TEXT DEFAULT \'\', "actif" BOOLEAN DEFAULT 0, "maj" NUMERIC DEFAULT 0, "version" TEXT DEFAULT \'\', "hash" TEXT DEFAULT \'\')');
      ligne();
      db.run('RELEASE theme_doc');
    }catch(e){ try{ db.run('ROLLBACK TO theme_doc'); db.run('RELEASE theme_doc'); }catch(_){} throw e; }
    return 'table';
  }

  async function creer(){
    const bt = boite.querySelector('#cfgCreer');
    const nom = (etat.titre || 'app').replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'app';
    delete boite.querySelector('#cfgMsg')?.dataset.ton;
    if(!await Confiance.demander()){ boite.querySelector('#cfgMsg').textContent = 'Une app exécute le code du document : autorisez-le pour la créer.'; return; }
    const regles = lireRegles(db);
    if(regles.length && (!etat.profil || (etat.profil !== 'tout' && usageEmail(regles) && !etat.email.trim()))){
      const m = boite.querySelector('#cfgMsg');
      m.textContent = !etat.profil ? 'Ce document a des règles d’accès : choisissez pour qui est le fichier.' : 'Les règles dépendent de l’adresse e-mail : indiquez celle du destinataire.';
      boite.querySelector(!etat.profil ? '#cfgProfil' : '#cfgEmail').focus();
      return;
    }
    // Le sélecteur de fichier exige le geste de la personne : on le demande AVANT tout travail long (sinon le navigateur le refuse).
    let cible = null;
    if(window.showSaveFilePicker){
      try{ cible = await window.showSaveFilePicker({ suggestedName: nom + '.html', types: [{ description: 'Page HTML', accept: { 'text/html': ['.html'] } }] }); }
      catch(e){ if(e && e.name === 'AbortError') return; cible = null; }   // autre refus : repli sur un téléchargement
    }
    bt.disabled = true; bt.textContent = 'Préparation…';
    try{
      let ecrit = null;
      if(etat.aspect === 'perso'){ const r = ThemeDoc.etat(); if(!r.theme) throw new Error('la couleur choisie est refusée'); ecrit = await ecrireTheme(themedefPerso()); }
      ThemeDoc.essayer(etat.aspect === 'neutre' ? false : undefined);   // l'app lit ensuite le document lui-même
      const th = ThemeDoc.etat().theme || {};
      const couleur = th['--kit-action'] || (etat.aspect === 'perso' ? etat.principal : CLAIR), accent = th['--kit-accent'] || '#C83F49';
      const cfg = { titre: etat.titre, vuePrincipale: etat.vue || '', couleur, accent, fichier: (window.__nomDoc || 'app') };
      if(etat.aspect === 'neutre') cfg.theme = 'aucun';
      const prepare = await exporterPourApp(texte => { bt.textContent = texte; });
      const bilan = prepare.bilan;
      let bytes = prepare.octets, expurge = null;
      if(regles.length && etat.profil !== 'tout'){
        const r = expurger(db.constructor, bytes, { acces: etat.profil, email: etat.email.trim() });
        bytes = r.octets; expurge = r.bilan;
      }
      const gz = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
      const b64 = await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result.split(',')[1]); fr.readAsDataURL(new Blob([gz])); });
      let html = PRISTINE.replace(/<script type="text\/plain" id="asset-doc">[A-Za-z0-9+\/=]*<\/script>\n?/g, '')
        .replace(/<script type="application\/json" id="coque-cfg">\{[^<]*<\/script>\n?/g, '');
      const marque = '<script type="text/plain" id="asset-wasm">';
      if(html.indexOf(marque) < 0) throw new Error('ressources du lecteur introuvables');
      const fav = etat.icone || svgLettre(couleur);
      const favType = etat.icone ? 'image/png' : 'image/svg+xml';
      if(etat.icone) cfg.icone = true;
      const css = window.__SPLASH_CSS.split('__COULEUR__').join(couleur).split('__ACCENT__').join(accent);
      html = html.replace(/<title>[\s\S]*?<\/title>/, '<title>' + esc(etat.titre) + '</title>\n<link rel="icon" type="' + favType + '" href="' + fav + '">' + (etat.icone ? '\n<link rel="apple-touch-icon" href="' + fav + '">' : ''))
        .replace('</head>', () => css + '\n</head>').replace(/<body[^>]*>/, m => m + '\n' + window.__SPLASH_HTML.replace('__ICONE__', () => fav).replace('__TITRE__', () => esc(etat.titre)))
        .replace(marque, () => '<script type="application/json" id="coque-cfg">' + JSON.stringify(cfg).replace(/</g, '\\u003c') + '<\/script>\n<script type="text/plain" id="asset-doc">' + b64 + '<\/script>\n' + marque);
      const blob = new Blob([html], { type: 'text/html' });
      if(cible) await ecrireDansHandle(cible, blob); else telecharger(blob, nom + '.html');
      afficherToast('App créée (' + Math.round(blob.size / 1048576) + ' Mo)' + (bilan.total ? `, ${bilan.prets} widget${bilan.prets > 1 ? 's' : ''} sur ${bilan.total} embarqué${bilan.prets > 1 ? 's' : ''}` : '') + (ecrit ? ' — thème écrit dans le document' : ''));
      const note = boite.querySelector('#cfgMsg');
      if(note) note.dataset.ton = 'info';
      if(note) note.textContent = [expurge ? phraseExpurgation(expurge) : '', bilan.restes.length ? 'Sans réseau, ceci manquera dans l’app. ' + bilan.restes.join(' ; ') + '.' : ''].filter(Boolean).join(' ');
      bt.disabled = false; bt.textContent = 'Créer mon HTML autonome';
    }catch(e){
      if(!(e && e.name === 'AbortError')){ console.error(e); const m = boite.querySelector('#cfgMsg'); if(m) m.textContent = 'Création impossible : ' + e.message; }
      bt.disabled = false; bt.textContent = 'Créer mon HTML autonome';
    }
  }

  const CSS = `#cfgIng{width:100%;max-width:64rem;padding:var(--espace-5);font-size:var(--fs-1)}
#cfgIng h2{margin:0 0 var(--espace-1);font-size:var(--fs-4)} #cfgIng .s{color:var(--kit-texte-2);margin:0 0 var(--espace-4)}
#cfgIng label.l{display:block;font-weight:700;margin:var(--espace-3) 0 var(--espace-1)} #cfgIng input[type=text],#cfgIng select{width:100%}
#cfgIng .o{display:flex;gap:var(--espace-2);align-items:flex-start;padding:var(--espace-2) var(--espace-3);min-height:44px;border:1px solid var(--kit-bord);border-radius:var(--rayon-moyen);margin:var(--espace-2) 0;cursor:pointer} #cfgIng .o.on{border-color:var(--kit-accent);background:var(--kit-accent-fond)}
#cfgIng .o small{display:block;font-size:var(--fs-1);color:var(--kit-texte-2)} #cfgIng .o.off{opacity:.5;cursor:default}
#cfgIng .co{display:flex;flex-wrap:wrap;gap:var(--espace-4);margin:var(--espace-2) 0 0 var(--espace-5);align-items:center} #cfgIng .co input[type=color]{width:44px;height:44px;padding:2px;border:1px solid var(--kit-bord-champ);border-radius:var(--rayon-moyen);vertical-align:middle}
#cfgIng .b{display:flex;gap:var(--espace-2);justify-content:flex-end;margin-top:var(--espace-5);flex-wrap:wrap} #cfgMsg{color:var(--kit-alerte);min-height:1.2em;margin-top:var(--espace-2)}
#cfgIng .ic{display:flex;gap:var(--espace-3);align-items:center} #cfgIng .ic img{border-radius:var(--rayon-grand);border:1px solid var(--kit-bord);background:var(--kit-papier);flex:none} #cfgIng .ib{display:flex;gap:var(--espace-2);flex-wrap:wrap} #cfgIng .ic small{display:block;font-size:var(--fs-1);color:var(--kit-texte-2);margin-top:var(--espace-1)}
#cfgIng .ia{display:flex;gap:var(--espace-2);margin-top:var(--espace-2)} #cfgIng .ia input{flex:1}
#cfgIngBtn{position:fixed;right:16px;bottom:16px;z-index:60}`;

  // documents avec règles d'accès : l'app ne les applique pas, on choisit ce qu'elle emporte
  function blocProfil(){
    const regles = lireRegles(db);
    if(!regles.length) return '';
    etat.profil = etat.profil || ''; etat.email = etat.email || '';
    const choix = [['', 'Choisir…'], ['viewers', 'Un lecteur'], ['editors', 'Un éditeur'], ['owners', 'Un propriétaire'], ['tout', 'Toutes les données, sans appliquer les règles']];
    return '<div class="acl"><label class="l" for="cfgProfil">Pour qui est ce fichier ?</label><select id="cfgProfil">'
      + choix.map(([v, n]) => '<option value="' + v + '"' + (v === etat.profil ? ' selected' : '') + '>' + n + '</option>').join('') + '</select>'
      + (etat.profil && etat.profil !== 'tout' && usageEmail(regles) ? '<label class="l" for="cfgEmail">Adresse e-mail du destinataire</label><input type="text" id="cfgEmail" value="' + esc(etat.email) + '">' : '')
      + '<p class="s">' + (etat.profil === 'tout'
        ? 'Toute personne qui reçoit le fichier pourra lire toutes les données, y compris celles que les règles cachent.'
        : 'Ce document a des règles d’accès. L’app ne demande pas qui l’ouvre : les données interdites au profil choisi sont retirées du fichier.') + '</p></div>';
  }
  function dessiner(){
    const det = ThemeDoc.detecter(), vs = vues(), a = etat.aspect;
    const docOk = !!det.nom;
    boite.innerHTML = '<div class="c"><h2>Créer votre application</h2><p class="s">Choisissez l’apparence, puis créez un fichier HTML autonome qui s’ouvre d’un double clic. Le résultat se voit en direct.</p>'
      + '<div class="cols"><div class="col">'
      + '<label class="l" for="cfgTitre">Titre</label><input type="text" id="cfgTitre" value="' + esc(etat.titre) + '">'
      + (vs.length > 1 ? '<label class="l" for="cfgVue">Page affichée au démarrage</label><select id="cfgVue">' + vs.map(v => '<option' + (v === etat.vue ? ' selected' : '') + '>' + esc(v) + '</option>').join('') + '</select>' : '')
      + '<label class="l">Icône de l’application</label><div class="ic"><img id="cfgIcoApercu" width="48" height="48" alt="Aperçu de l’icône"><div><div class="ib">'
      + '<button type="button" class="fr-btn fr-btn--tertiary fr-btn--sm" id="cfgIcoFichier">Choisir une image…</button>'
      + '<button type="button" class="fr-btn fr-btn--tertiary fr-btn--sm" id="cfgIcoPhoto">Prendre une photo</button>'
      + '<button type="button" class="fr-btn fr-btn--tertiary fr-btn--sm" id="cfgIcoColler">Coller</button>'
      + '<button type="button" class="fr-btn fr-btn--tertiary fr-btn--sm" id="cfgIcoAdr">Adresse…</button>'
      + '<button type="button" class="fr-btn fr-btn--tertiary fr-btn--sm" id="cfgIcoRetirer" hidden>Retirer</button></div>'
      + '<small id="cfgIcoEtat"></small></div></div>'
      + '<div class="ia" id="cfgIcoAdrBloc" hidden><input type="text" id="cfgIcoUrl" placeholder="https://…/logo.png" aria-label="Adresse de l’image"><button type="button" class="fr-btn fr-btn--sm" id="cfgIcoUrlOk">Appliquer</button></div>'
      + '<input type="file" id="cfgIcoIn" accept="image/*" hidden><input type="file" id="cfgIcoCam" accept="image/*" capture="environment" hidden>'
      + '</div><div class="col">'
      + '<label class="l">Aspect</label>'
      + '<label class="o' + (a === 'document' ? ' on' : '') + (docOk ? '' : ' off') + '"><input type="radio" name="cfgA" value="document"' + (a === 'document' ? ' checked' : '') + (docOk ? '' : ' disabled') + '><span>Suivre le thème du document<small>' + (docOk ? 'Thème détecté : ' + esc(det.nom) : 'Ce document ne porte pas de thème (table Theme_document absente ou sans ligne active).') + '</small></span></label>'
      + '<label class="o' + (a === 'perso' ? ' on' : '') + '"><input type="radio" name="cfgA" value="perso"' + (a === 'perso' ? ' checked' : '') + '><span>Choisir une couleur<small>Le reste du thème (clair et sombre) en est dérivé. Un ThemeDef est alors ajouté au document de l’app.</small></span></label>'
      + (a === 'perso' ? '<div class="co"><label>Principale <input type="color" id="cfgP" value="' + etat.principal + '"></label><label>Secondaire <input type="color" id="cfgS" value="' + (etat.secondaire || '#C83F49') + '"></label></div>' : '')
      + '<label class="o' + (a === 'neutre' ? ' on' : '') + '"><input type="radio" name="cfgA" value="neutre"' + (a === 'neutre' ? ' checked' : '') + '><span>Maison<small>Le thème maison, sans thème du document.</small></span></label>'
      + '</div></div>'
      + blocProfil()
      + '<div id="cfgMsg" role="status"></div><div class="b"><button class="fr-btn fr-btn--sm" id="cfgCreer">Créer mon HTML autonome</button></div></div>';
    boite.querySelector('#cfgTitre').oninput = e => { etat.titre = e.target.value; };
    const sv = boite.querySelector('#cfgVue'); if(sv) sv.onchange = e => { etat.vue = e.target.value; };
    boite.querySelectorAll('input[name=cfgA]').forEach(r => r.onchange = () => { etat.aspect = r.value; essayer(); dessiner(); });
    const P = boite.querySelector('#cfgP'), S = boite.querySelector('#cfgS');
    if(P) P.oninput = () => { etat.principal = P.value; essayer(); };
    if(S) S.oninput = () => { etat.secondaire = S.value; essayer(); };
    boite.querySelector('#cfgCreer').onclick = creer;
    const pr = boite.querySelector('#cfgProfil'), em = boite.querySelector('#cfgEmail');
    if(pr) pr.onchange = () => { etat.profil = pr.value; dessiner(); boite.querySelector('#cfgProfil').focus(); };
    if(em) em.oninput = () => { etat.email = em.value; };
    const fi = boite.querySelector('#cfgIcoIn'), fc = boite.querySelector('#cfgIcoCam');
    boite.querySelector('#cfgIcoFichier').onclick = () => fi.click();
    boite.querySelector('#cfgIcoPhoto').onclick = () => fc.click();
    fi.onchange = fc.onchange = e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if(f) poserIcone(() => iconeDepuisBlob(f)); };
    boite.querySelector('#cfgIcoColler').onclick = async () => {
      const m = boite.querySelector('#cfgMsg');
      try{ const items = await navigator.clipboard.read(); for(const it of items){ const t = it.types.find(x => x.startsWith('image/')); if(t){ const b = await it.getType(t); return poserIcone(() => iconeDepuisBlob(b)); } } m.textContent = 'Aucune image dans le presse-papiers. Copiez une image, puis collez (Ctrl+V).'; }
      catch(_){ m.textContent = 'Le navigateur refuse la lecture du presse-papiers : faites Ctrl+V dans cette fenêtre.'; }
    };
    const bl = boite.querySelector('#cfgIcoAdrBloc'), ur = boite.querySelector('#cfgIcoUrl');
    boite.querySelector('#cfgIcoAdr').onclick = () => { bl.hidden = !bl.hidden; if(!bl.hidden) ur.focus(); };
    const valider = () => { const v = ur.value.trim(); if(v) poserIcone(() => iconeDepuisAdresse(v)); };
    boite.querySelector('#cfgIcoUrlOk').onclick = valider; ur.onkeydown = e => { if(e.key === 'Enter'){ e.preventDefault(); valider(); } };
    boite.querySelector('#cfgIcoRetirer').onclick = () => { etat.icone = null; majApercuIcone(); };
    majApercuIcone();
    essayer();
  }
  let guet = null;
  function fermer(){ if(guet){ guet.disconnect(); guet = null; } if(surColler){ document.removeEventListener('paste', surColler); surColler = null; } if(boite){ boite.remove(); boite = null; } }
  function ouvrir(){
    fermer();
    detruireHotes(); vueCourante = null; ongletDonnees = null;
    document.querySelectorAll('.view-item').forEach(n => n.classList.remove('active'));
    document.getElementById('mainTitle').textContent = 'Créer mon app';
    if(!document.getElementById('cfgIngCss')){ const st = document.createElement('style'); st.id = 'cfgIngCss'; st.textContent = CSS; document.head.append(st); }
    const det = ThemeDoc.detecter();
    if(!etat) etat = { titre: String(window.__nomDoc || 'Application').replace(/\.grist$/i, ''), vue: vues()[0] || '', aspect: det.nom ? 'document' : 'neutre', principal: CLAIR, secondaire: '#C83F49' };
    const corps = document.getElementById('mainBody'); corps.innerHTML = '';
    boite = document.createElement('div'); boite.id = 'cfgIng'; corps.append(boite); dessiner();
    surColler = e => { if(!boite) return; const it = [...(e.clipboardData ? e.clipboardData.items : [])].find(x => x.type && x.type.startsWith('image/')); if(it){ e.preventDefault(); const f = it.getAsFile(); if(f) poserIcone(() => iconeDepuisBlob(f)); } };
    document.addEventListener('paste', surColler);
    // on quitte la page : l'essai de thème s'arrête, le document reprend la main
    guet = new MutationObserver(() => { if(boite && !boite.isConnected){ fermer(); ThemeDoc.essayer(undefined); } });
    guet.observe(corps, { childList: true });
  }
  /** Appelé après chaque ouverture de document par le lecteur seul. */
  function proposer(nom){
    window.__nomDoc = nom; etat = null; fermer();
    const n = document.getElementById('navAspect'); n.style.display = ''; n.onclick = ouvrir;
  }
  return { proposer, ouvrir };
})();

(async () => {
  try{
    const el = document.getElementById('asset-doc'); if(!el || !el.textContent.trim() || !window.COQUE_CFG) return;
    const rep = await fetch('data:application/octet-stream;base64,' + el.textContent.trim());
    const octets = new Uint8Array(await new Response(rep.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    await openBytes(octets, (window.COQUE_CFG.fichier || window.COQUE_CFG.titre || 'app').replace(/\.grist$/i, '') + '.grist', { deConfiance: true }); window.__appOuverte = true;
    const it = __vueItem();
    if(it) it.click();
    Coque.pret();
    Moteur.init().catch(() => {});
  }catch(e){ console.error(e); try{ Coque.erreurBoot('Échec d’ouverture : ' + e.message); }catch(_){} }
})();


/* ?exemple (et ?vitrine=1, l'aperçu de la page publique) : le lecteur s'ouvre sur son document d'exemple */
if(!window.COQUE_CFG && /[?&](exemple\b|vitrine=1)/.test(location.search)) document.getElementById('tryExample').click();
