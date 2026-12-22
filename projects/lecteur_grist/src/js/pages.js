/* =========================================================================
   Pages : ordre de Grist (_grist_Pages), renommer, déplacer, supprimer.
   Seules les métadonnées changent : les tables et leurs données restent.
   ========================================================================= */
const SVG_PLUS_ACTIONS = '<svg class="ic-ds" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg>';
const aTable = n => q("SELECT name FROM sqlite_master WHERE name = ?", [n]).length > 0;
function listePages(){
  if(!aTable('_grist_Pages')) return q("SELECT id, name, NULL AS pageId, 0 AS indentation FROM _grist_Views ORDER BY id");
  return q("SELECT v.id, v.name, p.id AS pageId, IFNULL(p.indentation, 0) AS indentation FROM _grist_Views v LEFT JOIN _grist_Pages p ON p.viewRef = v.id ORDER BY p.pagePos IS NULL, p.pagePos, v.id");
}
const pagesModifiables = () => Donnees === SourceMemoire;
/* une page et ses sous-pages, qui la suivent avec une indentation plus forte */
function blocDePage(pages, i){
  let j = i + 1;
  while(j < pages.length && pages[j].indentation > pages[i].indentation) j++;
  return j - i;
}
function apresChangementPages(viewId){
  marquerModifie(true);
  const liste = document.getElementById('viewList'), haut = liste.scrollTop;
  renderViewList(true);
  liste.scrollTop = haut;
  if(viewId) liste.querySelector(`[data-view-id="${viewId}"]`)?.focus();
  if(document.getElementById('cfgIng')) document.getElementById('navAspect').click();
}
function deplacerPage(viewId, cibleId, apres){
  const pages = listePages().filter(p => p.pageId);
  const i = pages.findIndex(p => p.id === viewId), c0 = pages.findIndex(p => p.id === cibleId);
  if(i < 0 || c0 < 0) return;
  const n = blocDePage(pages, i);
  if(c0 >= i && c0 < i + n) return;              // on ne se dépose pas dans ses propres sous-pages
  const bloc = pages.splice(i, n);
  let c = pages.findIndex(p => p.id === cibleId);
  const ecart = pages[c].indentation - bloc[0].indentation;
  if(apres) c += blocDePage(pages, c);
  bloc.forEach(p => { p.indentation += ecart; });
  pages.splice(c, 0, ...bloc);
  pages.forEach((p, rang) => db.run("UPDATE _grist_Pages SET pagePos = ?, indentation = ? WHERE id = ?", [rang + 1, p.indentation, p.pageId]));
  apresChangementPages(viewId);
}
function decalerPage(viewId, sens){
  const pages = listePages().filter(p => p.pageId);
  const i = pages.findIndex(p => p.id === viewId);
  if(i < 0) return;
  const niveau = pages[i].indentation;
  let c = sens < 0 ? i - 1 : i + blocDePage(pages, i);
  if(sens < 0) while(c >= 0 && pages[c].indentation > niveau) c--;
  if(c >= 0 && c < pages.length && pages[c].indentation === niveau) deplacerPage(viewId, pages[c].id, sens > 0);
}
function supprimerPage(page){
  const toutes = listePages();
  if(toutes.length < 2){ setStatus('Un document garde au moins une page.', true); return; }
  const sections = q("SELECT id FROM _grist_Views_section WHERE parentId = ?", [page.id]).map(s => s.id);
  const d = document.createElement('dialog'); d.className = 'dialogue-ds';
  d.innerHTML = `<h2>Supprimer la page « ${escapeHtml(page.name)} » ?</h2><p>La page et ${sections.length > 1 ? 'ses ' + sections.length + ' sections sont supprimées' : 'sa section sont supprimées'}. Les tables et leurs données restent dans le document.</p>`;
  const barre = document.createElement('div'); barre.className = 'actions';
  const non = bouton('Annuler', () => d.close()); non.autofocus = true;
  barre.append(non, bouton('Supprimer la page', () => d.close('oui'), 'primary'));
  d.append(barre);
  d.addEventListener('close', () => {
    d.remove();
    if(d.returnValue !== 'oui') return;
    const courante = vueCourante === page.id;
    if(courante){ detruireHotes(); currentSections = []; }
    db.run('SAVEPOINT supprimer_page');
    try{
      sections.forEach(id => {
        db.run("DELETE FROM _grist_Views_section_field WHERE parentId = ?", [id]);
        if(aTable('_grist_Filters')) db.run("DELETE FROM _grist_Filters WHERE viewSectionRef = ?", [id]);
        db.run("DELETE FROM _grist_Views_section WHERE id = ?", [id]);
      });
      if(aTable('_grist_Pages')){
        const pages = listePages().filter(p => p.pageId), i = pages.findIndex(p => p.id === page.id);
        if(i >= 0) pages.slice(i + 1, i + blocDePage(pages, i)).forEach(p => db.run("UPDATE _grist_Pages SET indentation = ? WHERE id = ?", [p.indentation - 1, p.pageId]));
        db.run("DELETE FROM _grist_Pages WHERE viewRef = ?", [page.id]);
      }
      if(aTable('_grist_TabBar')) db.run("DELETE FROM _grist_TabBar WHERE viewRef = ?", [page.id]);
      if(q("SELECT 1 FROM pragma_table_info('_grist_Tables') WHERE name = 'primaryViewId'").length) db.run("UPDATE _grist_Tables SET primaryViewId = 0 WHERE primaryViewId = ?", [page.id]);
      db.run("DELETE FROM _grist_Views WHERE id = ?", [page.id]);
      db.run('RELEASE supprimer_page');
    }catch(e){
      db.run('ROLLBACK TO supprimer_page'); db.run('RELEASE supprimer_page');
      console.error(e); setStatus('Suppression refusée : ' + e.message, true); return;
    }
    apresChangementPages();
    if(courante) document.querySelector('#viewList .view-item')?.click();
  });
  document.body.append(d); d.showModal();
}

/* actions d'une page : menu, glisser-déposer, et au clavier F2, Suppr, Alt + flèches */
let pageGlissee = null;
function outillerPage(item, page, renommer){
  const menu = document.createElement('button');
  menu.type = 'button'; menu.className = 'page-actions'; menu.innerHTML = SVG_PLUS_ACTIONS;
  menu.setAttribute('aria-label', 'Actions de la page ' + page.name);
  menu.addEventListener('keydown', ev => ev.stopPropagation());
  menu.addEventListener('click', ev => {
    ev.stopPropagation();
    const choix = (texte, action) => bouton(texte, () => { fermerFlottant(false); action(); });
    const actions = [choix('Renommer', renommer)];
    if(pagesModifiables() && page.pageId) actions.push(choix('Monter', () => decalerPage(page.id, -1)), choix('Descendre', () => decalerPage(page.id, 1)));
    if(pagesModifiables()) actions.push(choix('Supprimer', () => supprimerPage(page)));
    ouvrirFlottant(menu, 'Actions de la page ' + page.name, actions);
  });
  item.append(menu);
  if(page.indentation) item.style.marginLeft = `calc(var(--espace-2) + ${page.indentation} * var(--espace-4))`;
  item.addEventListener('keydown', ev => {
    if(ev.target !== item) return;
    if(ev.key === 'F2'){ ev.preventDefault(); renommer(); }
    else if(ev.key === 'Delete' && pagesModifiables()){ ev.preventDefault(); supprimerPage(page); }
    else if(ev.altKey && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && pagesModifiables()){ ev.preventDefault(); decalerPage(page.id, ev.key === 'ArrowUp' ? -1 : 1); }
  });
  if(!pagesModifiables() || !page.pageId) return;
  item.draggable = true;
  const moitie = ev => {
    const r = item.getBoundingClientRect(), enLigne = getComputedStyle(item.parentElement).flexDirection === 'row' && getComputedStyle(item.parentElement).display === 'flex';
    return enLigne ? ev.clientX > r.left + r.width / 2 : ev.clientY > r.top + r.height / 2;
  };
  const effacer = () => item.classList.remove('depot-avant', 'depot-apres');
  item.addEventListener('dragstart', ev => { pageGlissee = page.id; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', page.name); });
  item.addEventListener('dragend', () => { pageGlissee = null; });
  item.addEventListener('dragover', ev => {
    if(!pageGlissee || pageGlissee === page.id) return;
    ev.preventDefault(); ev.stopPropagation(); effacer(); item.classList.add(moitie(ev) ? 'depot-apres' : 'depot-avant');
  });
  item.addEventListener('dragleave', effacer);
  item.addEventListener('drop', ev => {
    if(!pageGlissee) return;
    ev.preventDefault(); ev.stopPropagation(); effacer();
    const id = pageGlissee; pageGlissee = null;
    deplacerPage(id, page.id, moitie(ev));
  });
}

function renderViewList(garder){
  const views = listePages();
  const list = document.getElementById('viewList');
  list.innerHTML = '';
  views.forEach((v, idx) => {
    const secs = q("SELECT parentKey FROM _grist_Views_section WHERE parentId = ?", [v.id]);
    const kinds = [...new Set(secs.map(s => s.parentKey || 'record'))];
    const label = kinds.length > 1 ? 'Multi' :
      ({record:'Grid', single:'Card', detail:'Cards', custom:'Custom', 'custom.calendar':'Calendar', chart:'Chart', form:'Form'})[kinds[0]] || 'Grid';
    const item = document.createElement('div');
    item.className = 'view-item' + ((garder ? v.id === vueCourante : idx===0) ? ' active' : '');
    item.dataset.viewId = v.id;
    const nameSpan = document.createElement('span');
    nameSpan.textContent = v.name;
    nameSpan.title = 'Double-clic pour renommer';
    item.innerHTML = `<span class="kind">${label}</span>`;
    item.appendChild(nameSpan);
    item.onclick = () => {
      document.querySelectorAll('.view-item').forEach(n=>n.classList.remove('active'));
      document.getElementById('navData').classList.remove('active');
      item.classList.add('active');
      loadView(v.id);
    };
    const renommer = () => {
      item.draggable = false;
      nameSpan.contentEditable = 'true';
      nameSpan.focus();
      document.execCommand('selectAll', false, null);
      const commit = () => {
        nameSpan.contentEditable = 'false';
        item.draggable = pagesModifiables() && !!v.pageId;
        const newName = nameSpan.textContent.trim() || v.name;
        nameSpan.textContent = newName;
        if(newName !== v.name){
          Donnees.ecrireMeta('_grist_Views', v.id, { name: newName });
          v.name = newName;
          marquerModifie(true);
          if(item.classList.contains('active')) document.getElementById('mainTitle').textContent = newName;
        }
      };
      nameSpan.onblur = commit;
      nameSpan.onkeydown = (ev) => {
        ev.stopPropagation();
        if(ev.key === 'Enter'){ ev.preventDefault(); nameSpan.blur(); }
        if(ev.key === 'Escape'){ nameSpan.textContent = v.name; nameSpan.blur(); }
      };
    };
    nameSpan.ondblclick = e => { e.stopPropagation(); renommer(); };
    outillerPage(item, v, renommer);
    list.appendChild(item);
  });
  document.getElementById('navWidgets').onclick = () => {
    document.querySelectorAll('.view-item').forEach(n=>n.classList.remove('active'));
    document.getElementById('navWidgets').classList.add('active');
    renderDataBrowser('widgets');
  };
  majCouvertureBarre();
  document.getElementById('navData').onclick = () => {
    document.querySelectorAll('.view-item').forEach(n=>n.classList.remove('active'));
    document.getElementById('navData').classList.add('active');
    renderDataBrowser();
  };
  if(views.length && !garder) loadView(views[0].id);
}

/* --- mode Donnees : tables brutes, schema relationnel navigable, ACL, parametres ---
