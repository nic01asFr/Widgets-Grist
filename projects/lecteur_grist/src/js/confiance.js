   Accord avant d'exécuter le code d'un document inconnu (widgets, formules).
   Sont connus : l'exemple, le document porté par une app, et tout code déjà
   accepté dans ce navigateur (reconnu par son empreinte).
   ========================================================================= */
const Confiance = (() => {
  const CLE = 'lecteur.codesAcceptes', MEMOIRE = 100;
  let accorde = true, inventaire = { widgets: 0, formules: 0, texte: '' };

  function inventorier(){
    const widgets = q("SELECT * FROM _grist_Views_section WHERE parentKey LIKE 'custom%' ORDER BY id")
      .filter(s => analyserWidget(s).type !== 'aucun');
    const formules = q("SELECT colId, formula FROM _grist_Tables_column WHERE formula != '' ORDER BY id");
    return {
      widgets: widgets.length,
      formules: formules.filter(c => !String(c.colId).startsWith('gristHelper_')).length,
      texte: JSON.stringify([widgets.map(s => s.options), formules.map(c => [c.colId, c.formula])])
    };
  }
  async function empreinte(texte){
    if(!window.crypto?.subtle) return null;
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte));
    return Array.from(new Uint8Array(h), o => o.toString(16).padStart(2, '0')).join('');
  }
  function connues(){
    try{ const l = JSON.parse(localStorage.getItem(CLE)); return Array.isArray(l) ? l : []; }
    catch(_){ return []; }   // stockage refusé ou illisible : on redemandera
  }
  async function retenir(){
    if(!accorde) return;
    const e = await empreinte(inventorier().texte);
    if(!e) return;
    try{ localStorage.setItem(CLE, JSON.stringify([e, ...connues().filter(x => x !== e)].slice(0, MEMOIRE))); }
    catch(_){ /* stockage refusé : l'accord vaut pour cette ouverture */ }
  }
  function question(){
    const s = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
    const contenu = [inventaire.widgets && s(inventaire.widgets, 'widget'), inventaire.formules && s(inventaire.formules, 'formule')].filter(Boolean).join(' et ');
    return new Promise(ok => {
      const d = document.createElement('dialog');
      d.className = 'dialogue-ds';
      d.id = 'dialogueConfiance';
      d.innerHTML = '<h2>Ce document contient du code</h2><p></p><p>Ce code peut lire les données du document et les envoyer sur Internet. Exécutez-le seulement si vous connaissez la provenance du fichier.</p>'
        + '<div class="actions"><button type="button" class="btn" value="non" autofocus>Ouvrir sans exécuter</button><button type="button" class="btn primary" value="oui">Exécuter le code</button></div>';
      d.querySelector('p').textContent = contenu + '.';
      d.querySelectorAll('button').forEach(b => b.onclick = () => d.close(b.value));
      d.addEventListener('close', () => { d.remove(); ok(d.returnValue === 'oui'); });
      document.body.append(d);
      d.showModal();
    });
  }
  async function demander(){
    if(accorde) return true;
    accorde = await question();
    if(accorde) await retenir();
    return accorde;
  }
  /* à l'ouverture d'un document */
  async function evaluer(deConfiance){
    accorde = false;
    inventaire = inventorier();
    if(!inventaire.widgets && !inventaire.formules){ accorde = true; return; }
    const e = await empreinte(inventaire.texte);
    if(deConfiance || (e && connues().includes(e))){ accorde = true; if(deConfiance) await retenir(); return; }
    await demander();
  }
  return { evaluer, demander, retenir, get ok(){ return accorde; } };
})();
async function openBytes(bytes, label, options){
  gristHandle = null; try{ majEtatEnreg(); }catch(_){}
  try{
    setStatus('Ouverture du document…');
    await ensureSql();
    // index des copies gardees par ce navigateur (rien dans le bac a sable)
    await avecDelai(CacheNavigateur.charger(), 2000).catch(() => null);
    detruireHotes();
    currentSections = [];
    etatWidgets.clear();
    Donnees.ouvrir(bytes);
    loadModel();
    await Confiance.evaluer(!!options?.deConfiance);
    document.getElementById('docTitle').textContent = label;
    document.getElementById('hero').style.display = 'none';
    document.getElementById('app').classList.add('active');
    renderViewList();
    try{ ThemeDoc.suivre(); if(!window.COQUE_CFG && typeof ConfigIngestion !== 'undefined') ConfigIngestion.proposer(label); }catch(e){ console.warn('thème', e); }
    try{ if(window.COQUE_CFG && window.COQUE_CFG.vuePrincipale && window.__appOuverte){ if(typeof Coque!=='undefined' && document.body.classList.contains('coque-donnees')){ Coque.retour(); } const _it=__vueItem(); if(_it) _it.click(); } }catch(e){ console.warn('vue principale', e); }
    setStatus('');
  }catch(e){
    console.error(e);
    setStatus('Échec de lecture — ce fichier est-il bien un .grist ? (' + e.message + ')', true);
  }
}

/* --- enregistrement DIRECT dans le .grist pointe (File System Access API) ---
