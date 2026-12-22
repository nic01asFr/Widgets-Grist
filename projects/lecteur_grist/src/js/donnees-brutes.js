   Distinct des "Pages" (vues/widgets) : ici on parcourt la structure reelle du
   document, hors de toute mise en forme choisie par l'auteur. */
function renderDataBrowser(ongletInitial){
  detruireHotes();
  document.getElementById('mainTitle').textContent = 'Données';
  const body = document.getElementById('mainBody');
  body.innerHTML = '';
  body.style.flexDirection = 'column';

  const tabs = document.createElement('div');
  tabs.id = 'dataTabs';
  tabs.innerHTML = `
    <div class="data-tab active" role="tab" data-tab="tables">Tables</div>
    <div class="data-tab" role="tab" data-tab="schema">Schéma relationnel</div>
    <div class="data-tab" role="tab" data-tab="acl">ACL</div>
    <div class="data-tab" role="tab" data-tab="params">Paramètres</div>
    <div class="data-tab" role="tab" data-tab="widgets">Widgets</div>`;
  body.appendChild(tabs);

  const tabBody = document.createElement('div');
  tabBody.id = 'dataTabBody';
  body.appendChild(tabBody);

  function selectTab(name){
    ongletDonnees = name;
    vueCourante = null;
    tabs.querySelectorAll('.data-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
    tabBody.innerHTML = '';
    if(name === 'tables') tabBody.appendChild(buildTablesPane());
    else if(name === 'schema') tabBody.appendChild(buildSchemaPane());
    else if(name === 'acl') tabBody.appendChild(buildAclPane());
    else if(name === 'params') tabBody.appendChild(buildParamsPane());
    else if(name === 'widgets') tabBody.appendChild(buildWidgetsPane());
  }
  tabs.querySelectorAll('.data-tab').forEach(t => t.addEventListener('click', () => selectTab(t.dataset.tab)));
  selectTab(ongletInitial || 'tables');
}

function allUserTables(){
  return q("SELECT id, tableId FROM _grist_Tables WHERE tableId NOT LIKE '\\_grist%' ESCAPE '\\' ORDER BY tableId");
}

function buildTablesPane(){
  const pane = document.createElement('div');
  pane.id = 'tablesPane';
  const tables = allUserTables();
  const list = document.createElement('div');
  list.id = 'tablesList';
  const content = document.createElement('div');
  content.id = 'tablesContent';

  function showTable(tableId, el){
    list.querySelectorAll('.table-item').forEach(n => n.classList.remove('active'));
    if(el) el.classList.add('active');
    content.innerHTML = '';
    const cols = q("SELECT * FROM _grist_Tables_column WHERE parentId = (SELECT id FROM _grist_Tables WHERE tableId=?)", [tableId]);
    const fields = cols.filter(estColonneNormale).sort((a, b) => (a.parentPos ?? a.id) - (b.parentPos ?? b.id)).map(c => ({ col: c }));
    const rows = q(`SELECT * FROM "${tableId}"`);
    const fauxSection = { tableId, fields, id: 'raw-'+tableId };
    const head = document.createElement('div');
    head.className = 'section-head';
    head.innerHTML = `<span class="stitle">${escapeHtml(tableId)}</span><span class="scount">${rows.length}${rows.length>1?' lignes':' ligne'}</span><span class="spacer"></span><input class="search fr-input" type="search" aria-label="Rechercher dans la table" placeholder="Rechercher…"><button class="btn fr-btn fr-btn--tertiary fr-btn--sm" id="rawExport">Exporter CSV</button>`;
    content.appendChild(head);
    content.appendChild(buildGrid(fauxSection, rows));
    const chercher = head.querySelector('.search');
    chercher.value = etatGrille(fauxSection).recherche;
    chercher.addEventListener('input', () => { etatGrille(fauxSection).recherche = chercher.value; content.querySelector('.grille')?.filtrer(); });
    head.querySelector('#rawExport').addEventListener('click', () => exportCsv(fauxSection, content.querySelector('.grille') ? fauxSection._vues : rows));
  }

  tables.forEach((t, idx) => {
    const item = document.createElement('div');
    item.className = 'table-item';
    item.textContent = t.tableId;
    item.onclick = () => showTable(t.tableId, item);
    list.appendChild(item);
    if(idx === 0) setTimeout(() => showTable(t.tableId, item), 0);
  });

  pane.appendChild(list);
  pane.appendChild(content);
  return pane;
}

function buildSchemaPane(){
  const pane = document.createElement('div');
  pane.id = 'schemaPane';
  const tables = allUserTables();
  const grid = document.createElement('div');
  grid.className = 'schema-grid';
  tables.forEach(t => {
    const cols = q("SELECT * FROM _grist_Tables_column WHERE parentId=?", [t.id]);
    const card = document.createElement('div');
    card.className = 'schema-card';
    card.id = 'schema-' + t.tableId;
    let html = `<h4>${escapeHtml(t.tableId)}</h4>`;
    cols.forEach(c => {
      const isRef = (c.type||'').startsWith('Ref:') || (c.type||'').startsWith('RefList:');
      const target = isRef ? c.type.split(':')[1] : null;
      html += `<div class="schema-col-row"><span>${escapeHtml(c.colId)}</span>`;
      if(isRef) html += `<span class="schema-type ref" data-target="${escapeHtml(target)}">${escapeHtml(c.type)}</span>`;
      else html += `<span class="schema-type">${escapeHtml(c.type||'Text')}</span>`;
      html += `</div>`;
    });
    card.innerHTML = html;
    grid.appendChild(card);
  });
  grid.querySelectorAll('.schema-type.ref').forEach(el => {
    el.addEventListener('click', () => {
      const target = document.getElementById('schema-' + el.dataset.target);
      if(!target) return;
      target.scrollIntoView({ behavior:'smooth', block:'center' });
      target.classList.add('flash');
      setTimeout(() => target.classList.remove('flash'), 900);
    });
  });
  pane.appendChild(grid);
  return pane;
}

function buildAclPane(){
  const pane = document.createElement('div');
  pane.id = 'aclPane';
  let rules = [];
  try{
    rules = q(`SELECT r.id, res.tableId, res.colIds, r.aclFormula, r.permissionsText, r.memo
               FROM _grist_ACLRules r LEFT JOIN _grist_ACLResources res ON r.resource = res.id
               ORDER BY r.rulePos`);
  }catch(e){ /* tables ACL absentes de ce doc */ }
  if(!rules.length){
    pane.innerHTML = `<p class="widgets-intro">Aucune règle ACL spécifique dans ce document — accès complet par défaut (comportement standard Grist en l'absence de règles).</p>`;
    return pane;
  }
  const table = document.createElement('table');
  table.className = 'plain fr-table';
  table.innerHTML = `<thead><tr><th>Table</th><th>Colonnes</th><th>Condition</th><th>Permissions</th><th>Mémo</th></tr></thead>`;
  const tbody = document.createElement('tbody');
  rules.forEach(r => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${escapeHtml(r.tableId || '(toutes)')}</td>
                     <td>${escapeHtml(r.colIds || '*')}</td>
                     <td><code>${escapeHtml(r.aclFormula || '(par défaut)')}</code></td>
                     <td>${escapeHtml(r.permissionsText || '—')}</td>
                     <td>${escapeHtml(r.memo || '')}</td>`;
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  pane.appendChild(table);
  return pane;
}

function buildParamsPane(){
  const pane = document.createElement('div');
  pane.id = 'paramsPane';
  let info = [];
  try{ info = q("SELECT * FROM _grist_DocInfo"); }catch(e){}
  if(!info.length){
    pane.innerHTML = `<p class="widgets-intro">Aucun paramètre de document trouvé.</p>`;
    return pane;
  }
  const row = info[0];
  Object.keys(row).forEach(k => {
    if(row[k] === null || row[k] === '') return;
    const kv = document.createElement('div');
    kv.className = 'kv-row';
    kv.innerHTML = `<div class="k">${escapeHtml(k)}</div><div>${escapeHtml(String(row[k]))}</div>`;
    pane.appendChild(kv);
  });
  return pane;
}


function loadView(viewId){
  detruireHotes();
  vueCourante = viewId;
  ongletDonnees = null;
  const secRows = q("SELECT * FROM _grist_Views_section WHERE parentId = ? ORDER BY id", [viewId]);
  currentSections = secRows.map(section => {
    const tableId = tableIdById[section.tableRef];
    let fields = q("SELECT * FROM _grist_Views_section_field WHERE parentId = ? ORDER BY parentPos", [section.id])
      .map(f => ({...f, col: colByRef[f.colRef]})).filter(f => f.col);
    if(!fields.length){
      fields = colonnesDeTable(section.tableRef).filter(estColonneNormale).map(c => ({col:c}));
    }
    const allRows = lireLignes(tableId);
    return { ...section, tableId, fields, allRows, selectedRowId: null, selectedRows: null, allowSelectBy: false, _hote: null };
  });
  // curseur par defaut sur la 1ere ligne de chaque section (comportement Grist
  // reel), dans l'ordre des liens : une section liee part de sa 1ere ligne filtree
  currentSections.forEach(s => ajusterCurseur(s));
  document.getElementById('mainTitle').textContent = q("SELECT name FROM _grist_Views WHERE id=?", [viewId])[0]?.name || '';
  renderPage();
}

function filteredRowsFor(section){
  if(!section.linkSrcSectionRef) return section.allRows;
  const src = currentSections.find(s => s.id === section.linkSrcSectionRef);
  if(!src) return section.allRows;
  // un widget source filtre par les lignes qu'il a choisies (setSelectedRows)
  if(String(src.parentKey).startsWith('custom') && Array.isArray(src.selectedRows)){
    const choisies = new Set(src.selectedRows);
    if(section.linkTargetColRef){
      const tgt = colByRef[section.linkTargetColRef];
      return section.allRows.filter(r => choisies.has(r[tgt.colId]));
    }
    return section.allRows.filter(r => choisies.has(r.id));
  }
  if(src.selectedRowId == null) return section.allRows;
  let keyValue;
  if(section.linkSrcColRef){
    const srcCol = colByRef[section.linkSrcColRef];
    const srcRow = src.allRows.find(r => r.id === src.selectedRowId);
    keyValue = srcRow ? srcRow[srcCol.colId] : null;
  } else {
    keyValue = src.selectedRowId;
  }
  if(section.linkTargetColRef){
    const tgtCol = colByRef[section.linkTargetColRef];
    return section.allRows.filter(r => r[tgtCol.colId] === keyValue);
  }
  return section.allRows.filter(r => r.id === keyValue);
}

function renderPage(){
  const body = document.getElementById('mainBody');
  body.innerHTML = '';
  currentSections.forEach(section => body.appendChild(buildSectionBlock(section)));
}

function buildSectionBlock(section){
  const wrap = document.createElement('div');
  wrap.className = 'section-block';
  wrap.id = 'sec-' + section.id;

  const isCard = section.parentKey === 'single' || section.parentKey === 'detail';
  const isChart = section.parentKey === 'chart';
  const isForm = section.parentKey === 'form';
  const isCustomish = section.parentKey && !['record','single','detail','chart','form','custom','custom.calendar'].includes(section.parentKey);
  const rows = filteredRowsFor(section);
  // tous les widgets custom, Artefactory inclus, et le calendrier natif
  // (custom.calendar : un widget de gristlabs que Grist attache lui-meme)
  const isCasB = section.parentKey === 'custom' || section.parentKey === 'custom.calendar';
  const hasDetail = isCasB || isCustomish; // a quelque chose a montrer dans le tiroir

  const head = document.createElement('div');
  head.className = 'section-head';
  let headHtml = `<span class="stitle">${escapeHtml(section.title || section.tableId)}</span>
                   <span class="scount">${rows.length}${rows.length>1?' lignes':' ligne'}</span>`;
  if(section.linkSrcSectionRef) headHtml += `<span class="link-badge">filtrée par sélection</span>`;
  headHtml += `<span class="spacer"></span>`;
  if(!isCard && !isCasB && !isChart && !isForm){
    headHtml += `<input class="search fr-input" type="search" aria-label="Rechercher dans la section" placeholder="Rechercher…" data-sec="${section.id}">
                 <button class="btn export fr-btn fr-btn--tertiary fr-btn--sm" data-sec="${section.id}">Exporter CSV</button>`;
  }
  if(hasDetail) headHtml += `<button class="icon-btn detail-toggle" title="Détails techniques" aria-label="Détails techniques">⋯</button>`;
  head.innerHTML = headHtml;
  wrap.appendChild(head);

  const stitle = head.querySelector('.stitle');
  stitle.title = 'Double-clic pour renommer';
  stitle.ondblclick = () => {
    stitle.contentEditable = 'true';
    stitle.focus();
    document.execCommand('selectAll', false, null);
    const commit = () => {
      stitle.contentEditable = 'false';
      const newTitle = stitle.textContent.trim();
      if(newTitle && newTitle !== (section.title || section.tableId)){
        Donnees.ecrireMeta('_grist_Views_section', section.id, { title: newTitle });
        section.title = newTitle;
        marquerModifie(true);
      } else {
        stitle.textContent = section.title || section.tableId;
      }
    };
    stitle.onblur = commit;
    stitle.onkeydown = (ev) => {
      if(ev.key === 'Enter'){ ev.preventDefault(); stitle.blur(); }
      if(ev.key === 'Escape'){ stitle.textContent = section.title || section.tableId; stitle.blur(); }
    };
  };

  let detail = null;
  if(hasDetail){
    detail = document.createElement('div');
    detail.className = 'section-detail';
    wrap.appendChild(detail);
    head.querySelector('.detail-toggle').addEventListener('click', () => detail.classList.toggle('open'));
  }

  const content = document.createElement('div');
  content.className = 'section-content';
  wrap.appendChild(content);

  if(isCasB){
    const banner = document.createElement('div');
    banner.className = 'banner';
    content.appendChild(buildCasBBlock(section, detail));
    return wrap;
  }

  if(isCustomish){
    const banner = document.createElement('div');
    banner.className = 'banner';
    banner.textContent = `Vue de type ${section.parentKey} : inconnue du lecteur, données brutes de la table affichées ci-dessous.`;
    content.appendChild(banner);
  }
  if(isChart){
    content.appendChild(rows.length ? buildChart(section, rows) : Object.assign(document.createElement('div'), { className: 'no-rows', textContent: 'Aucune ligne à représenter.' }));
    return wrap;
  }
  if(isForm){
    content.appendChild(buildForm(section));
    return wrap;
  }

  if(!rows.length && (isCard || section.parentKey === 'detail')){
    const empty = document.createElement('div');
    empty.className = 'no-rows';
    empty.textContent = 'Aucune ligne' + (section.linkSrcSectionRef ? ' pour cette sélection.' : ' dans cette table.');
    content.appendChild(empty);
  } else if(section.parentKey === 'detail'){
    content.appendChild(buildCardList(section, rows));
  } else if(isCard){
    content.appendChild(buildCard(section, rows));
  } else {
    content.appendChild(buildGrid(section, rows));
  }

  const searchInput = head.querySelector('.search');
  if(searchInput){
    searchInput.value = etatGrille(section).recherche;
    searchInput.addEventListener('input', e => { etatGrille(section).recherche = e.target.value; content.querySelector('.grille')?.filtrer(); });
  }
  const exportBtn = head.querySelector('.export');
  if(exportBtn) exportBtn.addEventListener('click', () => exportCsv(section, content.querySelector('.grille') ? section._vues : filteredRowsFor(section)));

  return wrap;
}

/* =========================================================================
