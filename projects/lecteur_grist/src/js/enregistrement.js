   Chrome / Edge : on garde la poignee du fichier ouvert et on le reecrit sur place.
   Ailleurs (Firefox, Safari) : retour au telechargement. */
let gristHandle = null, docModifie = false;
function marquerModifie(v){ docModifie = v; majEtatEnreg(); if(v) document.title = '● ' + document.title.replace(/^● /,''); else document.title = document.title.replace(/^● /,''); }
function majEtatEnreg(txt){
  const b = document.getElementById('saveGrist'); if(!b) return;
  const verbe = document.createElement('span'), ext = document.createElement('span');
  verbe.textContent = (docModifie ? '● ' : '') + 'Enregistrer';
  ext.textContent = '.grist';
  b.replaceChildren(verbe, ext);
  b.title = (gristHandle ? 'Écrit dans ' + gristHandle.name : 'Enregistre une copie .grist') + ' (Ctrl+S)' + (docModifie ? ' : modifications non enregistrées' : '');
  if(txt) setStatus(txt);
}
async function ecrireDansHandle(h, bytes){
  if(h.queryPermission){
    let p = await h.queryPermission({mode:'readwrite'});
    if(p !== 'granted') p = await h.requestPermission({mode:'readwrite'});
    if(p !== 'granted') throw new Error('écriture refusée sur ' + h.name);
  }
  const w = await h.createWritable();
  await w.write(bytes);
  await w.close();
}
async function saveGristFile(){
  await Confiance.retenir();   // vos propres changements ne doivent pas redemander l'accord
  const bytes = Donnees.exporter();
  let title = (document.getElementById('docTitle').textContent || 'document').trim();
  if(!title.toLowerCase().endsWith('.grist')) title += '.grist';
  try{
    if(!gristHandle && window.showSaveFilePicker){
      gristHandle = await window.showSaveFilePicker({ suggestedName: title, types:[{ description:'Document Grist', accept:{'application/octet-stream':['.grist']} }] });
    }
    if(gristHandle){
      await ecrireDansHandle(gristHandle, bytes);
      marquerModifie(false); majEtatEnreg('Enregistré dans ' + gristHandle.name + ' (' + new Date().toLocaleTimeString() + ')');
      return;
    }
  }catch(e){
    if(e && e.name === 'AbortError') return;
    console.error(e); setStatus('Échec de l’enregistrement direct : ' + e.message + ' — téléchargement à la place.', true);
  }
  telecharger(new Blob([bytes], { type: 'application/octet-stream' }), title); marquerModifie(false);
}
window.addEventListener('message', e => {
  if(e.data && e.data.lecteurSauver === true && document.getElementById('app').classList.contains('active')) sauvegardeRapide();
});
document.addEventListener('keydown', e => {
  if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && document.getElementById('app').classList.contains('active')){
    e.preventDefault(); sauvegardeRapide();
  }
});
async function ouvrirHandle(h){
  const f = await h.getFile();
  const buf = new Uint8Array(await f.arrayBuffer());
  await openBytes(buf, f.name);
  gristHandle = h; majEtatEnreg();
}
var sauvegardeRapide = function(){ return saveGristFile(); };
document.getElementById('saveGrist').addEventListener('click', saveGristFile);
document.getElementById('packInput').addEventListener('change', e => {
  const f = e.target.files[0];
  if(f) lireFichierPack(f);
  e.target.value = '';
});
/* un pack .json glisse n'importe ou sur l'application ouverte */
document.getElementById('app').addEventListener('dragover', e => { e.preventDefault(); });
document.getElementById('app').addEventListener('drop', async e => {
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if(!f) return;
  if(/\.grist$/i.test(f.name) && docModifie && !await confirmerPerte()) return;
  if(/\.json$/i.test(f.name) || f.type === 'application/json') lireFichierPack(f);
  else if(/\.grist$/i.test(f.name)){
    const reader = new FileReader();
    reader.onload = ev => openBytes(new Uint8Array(ev.target.result), f.name);
    reader.readAsArrayBuffer(f);
  }
});

document.getElementById('fileInput').addEventListener('click', e => e.stopPropagation());   // l'input est dans la zone : sans cela son clic remonte et relance le sélecteur en boucle
document.getElementById('dropzone').addEventListener('click', async () => {
  let h = null;
  if(window.showOpenFilePicker){
    try{ [h] = await window.showOpenFilePicker({ types:[{ description:'Document Grist', accept:{'application/octet-stream':['.grist']} }] }); }
    catch(e){ if(e && e.name === 'AbortError') return; console.warn('picker natif indisponible', e); h = null; }
  }
  if(!h){ document.getElementById('fileInput').click(); return; }
  try{ await ouvrirHandle(h); }
  catch(e){ console.error(e); afficherToast('Ouverture impossible : ' + (e && e.message || e), true); }
});
document.getElementById('fileInput').addEventListener('change', e => {
  const file = e.target.files[0]; if(!file) return;
  const reader = new FileReader();
  reader.onload = ev => openBytes(new Uint8Array(ev.target.result), file.name);
  reader.readAsArrayBuffer(file);
});
['dragover','dragenter'].forEach(evt => document.getElementById('dropzone').addEventListener(evt, e => { e.preventDefault(); document.getElementById('dropzone').classList.add('drag'); }));
['dragleave','drop'].forEach(evt => document.getElementById('dropzone').addEventListener(evt, e => { e.preventDefault(); document.getElementById('dropzone').classList.remove('drag'); }));
document.getElementById('dropzone').addEventListener('drop', async e => {
  const it = e.dataTransfer.items && e.dataTransfer.items[0];
  if(it && it.getAsFileSystemHandle){
    try{ const h = await it.getAsFileSystemHandle(); if(h && h.kind === 'file') return ouvrirHandle(h); }catch(err){ console.warn(err); }
  }
  const file = e.dataTransfer.files[0]; if(!file) return;
  const reader = new FileReader();
  reader.onload = ev => openBytes(new Uint8Array(ev.target.result), file.name);
  reader.readAsArrayBuffer(file);
});
document.getElementById('tryExample').addEventListener('click', async () => {
  await openBytes(b64ToUint8(FIXTURE_B64), 'Suivi de projet — exemple.grist', { deConfiance: true });
  // les dates de l'exemple sont ramenées autour d'aujourd'hui
  const ecart = Math.floor(Date.now() / 86400000) * 86400 - Date.UTC(2026, 11, 22) / 1000;
  if(!ecart) return;
  ['Tasks', 'Projects'].forEach(t => db.run(`UPDATE ${t} SET dateDebut = dateDebut + ?, ${t === 'Tasks' ? 'dateEcheance = dateEcheance' : 'dateFin = dateFin'} + ?`, [ecart, ecart]));
  document.querySelector('#viewList .view-item')?.click();
});
