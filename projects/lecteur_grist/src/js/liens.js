   Selection et liens entre sections, sans recharger les widgets
   ========================================================================= */
function detruireHotes(){ currentSections.forEach(s => { if(s._hote) s._hote.detruire(); }); }
function sectionsDependantes(src){
  const out = [], vues = new Set([src.id]);
  let front = [src];
  while(front.length){
    const suivant = [];
    for(const s of currentSections){
      if(!vues.has(s.id) && front.some(f => f.id === s.linkSrcSectionRef)){ vues.add(s.id); out.push(s); suivant.push(s); }
    }
    front = suivant;
  }
  return out;
}
function ajusterCurseur(s){
  const rows = filteredRowsFor(s);
  if(!rows.some(r => r.id === s.selectedRowId)) s.selectedRowId = rows.length ? rows[0].id : null;
}
function majCompte(s){
  const el = document.querySelector(`#sec-${s.id} .scount`);
  if(el){ const n = filteredRowsFor(s).length; el.textContent = n + (n > 1 ? ' lignes' : ' ligne'); }
}
function rafraichirSection(s){
  if(s._hote){ s._hote.envoyerTable(false); majCompte(s); return; }
  const ancien = document.getElementById('sec-' + s.id);
  if(ancien) ancien.replaceWith(buildSectionBlock(s));
}
function rafraichirDependants(src){
  for(const s of sectionsDependantes(src)){ ajusterCurseur(s); rafraichirSection(s); }
}
function selectionner(s, rowId){
  if(s.selectedRowId === rowId) return;
  s.selectedRowId = rowId;
  if(s._hote) s._hote.envoyerCurseur(); else if(!marquerSelection(s)) rafraichirSection(s);
  rafraichirDependants(s);
}
/* apres une ecriture : toutes les sections relisent leur table ; les
   widgets sont prevenus (dataChange), les grilles reconstruites */
function rafraichirApresEcriture(){
  marquerModifie(true);
  setTimeout(() => document.querySelectorAll('#tablesContent .grille').forEach(g => g.redessiner()), 0);
  currentSections.forEach(s => { s.allRows = lireLignes(s.tableId); ajusterCurseur(s); });
  currentSections.forEach(s => {
    if(s._hote){ const h = s._hote; setTimeout(() => { if(s._hote === h) h.envoyerTable(false); majCompte(s); }, 0); }
    else if(s.parentKey === 'form') majCompte(s); // le formulaire garde son message d'envoi
    else rafraichirSection(s);
  });
}

/* =========================================================================
   Flechage : inventaire des widgets du document (mode Donnees)
   ========================================================================= */
function inventaireWidgets(){
  const secs = q(`SELECT s.*, v.name AS nomPage FROM _grist_Views_section s
                  LEFT JOIN _grist_Views v ON v.id = s.parentId
                  WHERE s.parentKey IN ('custom', 'custom.calendar') ORDER BY s.parentId, s.id`);
  return secs.map(s => ({ section: s, tableId: tableIdById[s.tableRef] || '?', info: analyserWidget(s) }));
}
/* Pack de widgets : { version: 1, widgets: [{ source, recupere_le, sha256,
   html, manquants }] }, produit par outils/embarquer_widgets.py --pack.
   Chaque section externe dont l'adresse correspond a une source du pack, et
   qui n'a pas deja de copie utilisable, recoit la copie dans ses options
   (cle _lecteur_hors_ligne) : ecrite dans le document en memoire, elle part
   avec « Enregistrer .grist », et le document devient autonome. */
function importerPack(texte){
  let pack;
  try{ pack = JSON.parse(texte); }catch(e){ throw new Error('ce fichier n’est pas du JSON lisible'); }
  if(!pack || pack.version !== 1 || !Array.isArray(pack.widgets)) throw new Error('ce n’est pas un pack de widgets (version 1, liste « widgets » attendue)');
  const parSource = new Map();
  pack.widgets.forEach(w => {
    if(w && typeof w.source === 'string' && typeof w.html === 'string' && w.html) parSource.set(normaliserUrl(w.source), w);
  });
  const servis = new Set(), poses = [], deja = [];
  q("SELECT * FROM _grist_Views_section WHERE parentKey IN ('custom', 'custom.calendar')").forEach(s => {
    const info = analyserWidget(s);
    if(!info.url || info.type === 'embarque' || info.type === 'builder') return;
    const w = parSource.get(normaliserUrl(info.url));
    if(!w) return;
    servis.add(w);
    if(info.type === 'externe-hors-ligne'){ deja.push(s.title || '#' + s.id); return; }
    poserCopie(s, w);
    poses.push(s.title || '#' + s.id);
  });
  return { poses, deja, inutilises: pack.widgets.length - servis.size };
}
function lireFichierPack(fichier){
  const lecteur = new FileReader();
  lecteur.onload = () => {
    try{
      const r = importerPack(String(lecteur.result));
      montrerAvis(`Pack « ${fichier.name} » : ` +
        (r.poses.length ? `copie hors ligne rangée pour ${r.poses.length} section${r.poses.length > 1 ? 's' : ''} (${r.poses.join(', ')}). ` : 'aucune section à compléter. ') +
        (r.deja.length ? `${r.deja.length} avai${r.deja.length > 1 ? 'ent' : 't'} déjà sa copie. ` : '') +
        (r.inutilises ? `${r.inutilises} widget${r.inutilises > 1 ? 's' : ''} du pack sans section correspondante. ` : '') +
        (r.poses.length ? 'Enregistrez le .grist pour garder ces copies.' : ''));
      rafraichirAffichage();
    }catch(e){
      montrerAvis(`Pack « ${fichier.name} » refusé : ${e.message}.`);
    }
  };
  lecteur.readAsText(fichier);
}
/* --- Rendre le document autonome : le lecteur recupere lui-meme les widgets ---
