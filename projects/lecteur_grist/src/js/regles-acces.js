   Règles d'accès (ACL) : une app pour un profil
   L'app ne contrôle personne et son fichier se lit en entier. La seule
   protection est de ne pas y mettre ce que le profil ne peut pas lire.
   Dans le doute (condition non évaluable), la donnée est retirée.
   ========================================================================= */
const INCONNU = Symbol('inconnu');
const texteSql = n => '"' + String(n).replace(/"/g, '""') + '"';

function lignesSql(base, sql, params){
  const st = base.prepare(sql), out = [];
  try{ st.bind(params || []); while(st.step()) out.push(st.getAsObject()); }finally{ st.free(); }
  return out;
}
const existeTable = (base, nom) => lignesSql(base, "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", [nom]).length > 0;

/* les règles qui portent sur la lecture, ressources spéciales exclues */
function lireRegles(base){
  if(!existeTable(base, '_grist_ACLRules') || !existeTable(base, '_grist_ACLResources')) return [];
  return lignesSql(base, `SELECT r.*, res.tableId AS tableId, res.colIds AS colIds FROM _grist_ACLRules r
                          JOIN _grist_ACLResources res ON res.id = r.resource ORDER BY r.rulePos, r.id`)
    .filter(r => !String(r.tableId || '').startsWith('*SPECIAL') && (r.userAttributes || r.permissionsText));
}
/* true : autorise la lecture ; false : la refuse ; null : n'en dit rien */
function lecture(permissions){
  const p = String(permissions || '');
  if(p === 'all') return true;
  if(p === 'none') return false;
  let signe = null, valeur = null;
  for(const c of p){
    if(c === '+' || c === '-') signe = c;
    else if(c === 'R') valeur = signe === '+';
  }
  return valeur;
}
const usageEmail = regles => regles.some(r => /user\.Email\b/.test(r.aclFormula || '') || r.userAttributes);

/* la condition, d'après l'arbre que Grist range dans aclFormulaParsed */
function evaluer(n, ctx){
  if(!Array.isArray(n)) return INCONNU;
  const [op, ...a] = n;
  const v = i => evaluer(a[i], ctx);
  if(op === 'Const') return a[0];
  if(op === 'Comment') return v(0);
  if(op === 'List'){ const l = a.map((_, i) => v(i)); return l.includes(INCONNU) ? INCONNU : l; }
  if(op === 'Name'){
    if(a[0] === 'user') return ctx.user;
    if(a[0] === 'rec') return ctx.rec || INCONNU;
    if(a[0] === 'True') return true;
    if(a[0] === 'False') return false;
    if(a[0] === 'None') return null;
    if(a[0] === 'OWNER') return 'owners';
    if(a[0] === 'EDITOR') return 'editors';
    if(a[0] === 'VIEWER') return 'viewers';
    return INCONNU;
  }
  if(op === 'Attr'){
    const o = v(0);
    if(o === INCONNU || o === null || typeof o !== 'object') return INCONNU;
    return Object.prototype.hasOwnProperty.call(o, a[1]) ? o[a[1]] : INCONNU;
  }
  if(op === 'Not'){ const x = v(0); return x === INCONNU ? INCONNU : !vrai(x); }
  if(op === 'And' || op === 'Or'){
    const arret = op === 'Or';
    let doute = false;
    for(let i = 0; i < a.length; i++){
      const x = v(i);
      if(x === INCONNU) doute = true;
      else if(vrai(x) === arret) return arret;
    }
    return doute ? INCONNU : !arret;
  }
  const x = v(0), y = v(1);
  if(x === INCONNU || y === INCONNU) return INCONNU;
  const egal = (p, r) => Array.isArray(p) || Array.isArray(r) ? JSON.stringify(p) === JSON.stringify(r) : p === r;
  if(op === 'Eq' || op === 'Is') return egal(x, y);
  if(op === 'NotEq' || op === 'IsNot') return !egal(x, y);
  if(op === 'In' || op === 'NotIn'){
    if(!Array.isArray(y) && typeof y !== 'string') return INCONNU;
    return (op === 'In') === y.includes(x);
  }
  if(typeof x !== typeof y || (typeof x !== 'number' && typeof x !== 'string')) return INCONNU;
  if(op === 'Lt') return x < y;
  if(op === 'LtE') return x <= y;
  if(op === 'Gt') return x > y;
  if(op === 'GtE') return x >= y;
  return INCONNU;
}
const vrai = x => Array.isArray(x) ? x.length > 0 : !!x;
function condition(regle, ctx){
  if(!String(regle.aclFormula || '').trim()) return true;
  let arbre;
  try{ arbre = JSON.parse(regle.aclFormulaParsed); }catch(_){ return INCONNU; }
  const r = evaluer(arbre, ctx);
  return r === INCONNU ? INCONNU : vrai(r);
}
/* première règle qui tranche : colonne, puis table, puis document ; sans règle, la lecture est permise */
function peutLire(listes, ctx, doutes){
  for(const liste of listes){
    for(const regle of liste){
      const droit = lecture(regle.permissionsText);
      if(droit === null) continue;
      const c = condition(regle, ctx);
      if(c === INCONNU){
        doutes.add(regle.aclFormula);
        if(!droit) return false;
      }else if(c) return droit;
    }
  }
  return true;
}
function valeurDeRegle(brut, type){
  if(type === 'Bool') return !!brut;
  if(typeof brut === 'string' && brut.startsWith('[') && /^(RefList|ChoiceList|Attachments)/.test(type)){
    try{ const l = JSON.parse(brut); return Array.isArray(l) ? l : brut; }catch(_){ return brut; }
  }
  return brut;
}
function videPour(type){
  const t = String(type).split(':')[0];
  return t === 'Text' || t === 'Choice' ? '' : t === 'Ref' || t === 'Bool' || t === 'Numeric' || t === 'Int' ? 0 : null;
}

/* Rend { octets, bilan } : la copie du document sans ce que le profil ne lit pas. */
function expurger(Base, octets, profil){
  const base = new Base(octets);
  const bilan = { tables: [], colonnes: [], lignes: 0, doutes: [] };
  try{
    base.run('PRAGMA secure_delete = ON');
    const regles = lireRegles(base), doutes = new Set();
    const tables = lignesSql(base, 'SELECT * FROM _grist_Tables').filter(t => existeTable(base, t.tableId));
    const colonnes = lignesSql(base, 'SELECT * FROM _grist_Tables_column');
    const donnees = new Map(tables.map(t => [t.tableId, lignesSql(base, 'SELECT * FROM ' + texteSql(t.tableId))]));
    const reelles = new Map(tables.map(t => [t.id, colonnes.filter(c => c.parentId === t.id && c.colId !== 'manualSort' && donnees.has(t.tableId))]));

    const user = { Access: profil.acces, Email: profil.email || '' };
    for(const r of regles.filter(r => r.userAttributes)){
      let d; try{ d = JSON.parse(r.userAttributes); }catch(_){ continue; }
      const table = tables.find(t => t.tableId === d.tableId);
      if(!table) continue;
      const cherche = String(user[d.charId] ?? '').toLowerCase();
      const ligne = cherche && donnees.get(d.tableId).find(l => String(l[d.lookupColId] ?? '').toLowerCase() === cherche);
      const fiche = { id: ligne ? ligne.id : 0 };
      reelles.get(table.id).forEach(c => { fiche[c.colId] = ligne ? valeurDeRegle(ligne[c.colId], c.type) : null; });
      user[d.name] = fiche;
    }
    const acces = regles.filter(r => !r.userAttributes);
    const duDocument = acces.filter(r => r.tableId === '*');

    const masques = new Map();      // table -> { colonne -> Set des lignes masquées, ou 'toutes' }
    const retirees = new Map();     // table -> Set des identifiants retirés
    for(const t of tables){
      const cols = reelles.get(t.id), lignes = donnees.get(t.tableId);
      const deTable = acces.filter(r => r.tableId === t.tableId && r.colIds === '*');
      const parColonne = new Map(cols.map(c => [c.colId, acces.filter(r => r.tableId === t.tableId && String(r.colIds).split(',').includes(c.colId))]));
      const cache = new Map(cols.map(c => [c.colId, new Set()])), hors = new Set();
      for(const ligne of lignes){
        const rec = { id: ligne.id };
        cols.forEach(c => { rec[c.colId] = valeurDeRegle(ligne[c.colId], c.type); });
        let visible = 0;
        for(const c of cols){
          if(peutLire([parColonne.get(c.colId), deTable, duDocument], { user, rec }, doutes)) visible++;
          else cache.get(c.colId).add(ligne.id);
        }
        if(!visible) hors.add(ligne.id);
      }
      // une table vide suit ses règles sans condition sur les lignes
      if(!lignes.length) cols.forEach(c => { if(!peutLire([parColonne.get(c.colId), deTable, duDocument], { user }, doutes)) cache.set(c.colId, 'toutes'); });
      cols.forEach(c => { const s = cache.get(c.colId); if(s !== 'toutes' && lignes.length && s.size === lignes.length) cache.set(c.colId, 'toutes'); });
      masques.set(t.tableId, cache);
      retirees.set(t.tableId, hors);
    }

    // ce qui se calcule à partir d'une donnée retirée part aussi (formules, résumés)
    const restreinte = id => (retirees.get(id)?.size || 0) > 0 || [...(masques.get(id)?.values() || [])].some(s => s === 'toutes' || s.size);
    let change = true;
    while(change){
      change = false;
      const nomsTables = tables.filter(t => restreinte(t.tableId)).map(t => t.tableId);
      const nomsCols = [...masques.values()].flatMap(m => [...m].filter(([, s]) => s === 'toutes' || s.size).map(([c]) => c));
      for(const t of tables){
        const resume = t.summarySourceTable && tables.find(x => x.id === t.summarySourceTable);
        for(const c of reelles.get(t.id)){
          if(masques.get(t.tableId).get(c.colId) === 'toutes') continue;
          const f = c.formula || '';
          // formules calculées et formules de déclenchement : les unes et les autres recopient
          const derive = (resume && restreinte(resume.tableId)) || (f &&
            (nomsTables.some(n => new RegExp('(^|[^\\w$.])' + n + '\\b').test(f)) || nomsCols.some(n => new RegExp('[.$]' + n + '\\b').test(f))));
          if(derive){ masques.get(t.tableId).set(c.colId, 'toutes'); change = true; }
        }
      }
    }

    const videes = new Set();
    for(const t of tables){
      const cols = reelles.get(t.id), cache = masques.get(t.tableId), lignes = donnees.get(t.tableId), hors = retirees.get(t.tableId);
      const entiere = cols.length > 0 && cols.every(c => cache.get(c.colId) === 'toutes');
      const aRetirer = entiere ? lignes.map(l => l.id) : [...hors];
      aRetirer.forEach(id => base.run(`DELETE FROM ${texteSql(t.tableId)} WHERE id = ?`, [id]));
      bilan.lignes += entiere ? 0 : aRetirer.length;
      if(entiere){ videes.add(t.id); bilan.tables.push(t.tableId); }
      for(const c of cols){
        const s = cache.get(c.colId);
        if(s === 'toutes'){
          base.run(`UPDATE ${texteSql(t.tableId)} SET ${texteSql(c.colId)} = ?`, [videPour(c.type)]);
          base.run("UPDATE _grist_Tables_column SET isFormula = 0, formula = '', widgetOptions = '' WHERE id = ?", [c.id]);
          base.run('DELETE FROM _grist_Views_section_field WHERE colRef = ?', [c.id]);
          if(existeTable(base, '_grist_Filters')) base.run('DELETE FROM _grist_Filters WHERE colRef = ?', [c.id]);
          if(!entiere) bilan.colonnes.push(t.tableId + '.' + c.colId);
        }else s.forEach(id => base.run(`UPDATE ${texteSql(t.tableId)} SET ${texteSql(c.colId)} = ? WHERE id = ?`, [videPour(c.type), id]));
      }
    }
    // les sections d'une table interdite disparaissent, puis les pages restées vides
    videes.forEach(id => {
      lignesSql(base, 'SELECT id FROM _grist_Views_section WHERE tableRef = ?', [id]).forEach(s => {
        base.run('DELETE FROM _grist_Views_section_field WHERE parentId = ?', [s.id]);
        base.run('DELETE FROM _grist_Views_section WHERE id = ?', [s.id]);
      });
    });
    lignesSql(base, 'SELECT id FROM _grist_Views WHERE id NOT IN (SELECT parentId FROM _grist_Views_section)').forEach(v => {
      ['_grist_Pages', '_grist_TabBar'].forEach(n => { if(existeTable(base, n)) base.run(`DELETE FROM ${n} WHERE viewRef = ?`, [v.id]); });
      base.run('DELETE FROM _grist_Views WHERE id = ?', [v.id]);
    });

    // tout ce qui garde une trace ailleurs : historique, imports, commentaires, pièces jointes, règles
    lignesSql(base, "SELECT name FROM sqlite_master WHERE type='table' AND (name LIKE '\\_gristsys\\_Action%' ESCAPE '\\' OR name LIKE 'GristHidden%' OR name IN ('_grist_Cells', '_gristsys_PluginData'))")
      .forEach(t => base.run('DELETE FROM ' + texteSql(t.name)));
    if(existeTable(base, '_grist_Attachments')){
      const gardees = new Set();
      for(const t of tables){
        reelles.get(t.id).filter(c => c.type === 'Attachments').forEach(c => {
          lignesSql(base, `SELECT ${texteSql(c.colId)} AS v FROM ${texteSql(t.tableId)}`).forEach(l => {
            const liste = valeurDeRegle(l.v, 'Attachments');
            if(Array.isArray(liste)) liste.forEach(x => gardees.add(x));
          });
        });
      }
      lignesSql(base, 'SELECT id FROM _grist_Attachments').forEach(p => { if(!gardees.has(p.id)) base.run('DELETE FROM _grist_Attachments WHERE id = ?', [p.id]); });
      if(existeTable(base, '_gristsys_Files')) base.run('DELETE FROM _gristsys_Files WHERE ident NOT IN (SELECT fileIdent FROM _grist_Attachments)');
    }
    if(existeTable(base, '_grist_ACLRules')) base.run('DELETE FROM _grist_ACLRules');
    if(existeTable(base, '_grist_ACLResources')) base.run('DELETE FROM _grist_ACLResources');
    base.run('VACUUM');      // sans quoi les données effacées restent lisibles dans le fichier
    bilan.doutes = [...doutes];
    return { octets: base.export(), bilan };
  }finally{
    base.close();
  }
}
function phraseExpurgation(b){
  const s = n => n > 1 ? 's' : '';
  const morceaux = [];
  if(b.tables.length) morceaux.push(`table${s(b.tables.length)} vidée${s(b.tables.length)} : ${b.tables.join(', ')}`);
  if(b.colonnes.length) morceaux.push(`colonne${s(b.colonnes.length)} vidée${s(b.colonnes.length)} : ${b.colonnes.join(', ')}`);
  if(b.lignes) morceaux.push(`${b.lignes} ligne${s(b.lignes)} retirée${s(b.lignes)}`);
  let phrase = morceaux.length ? 'Retiré pour ce profil : ' + morceaux.join(' ; ') + '.' : 'Les règles ne retirent rien à ce profil.';
  if(b.doutes.length) phrase += ` ${b.doutes.length} condition${s(b.doutes.length)} non évaluée${s(b.doutes.length)} : par prudence, ce qu’elle${s(b.doutes.length)} protège${b.doutes.length > 1 ? 'nt' : ''} a été retiré.`;
  return phrase;
}
async function exporterPourApp(avancement){
  const bilan = { prets: 0, total: 0, restes: [] };
  if(!pagesModifiables()) return { octets: Donnees.exporter(), bilan };
  const widgets = q("SELECT * FROM _grist_Views_section WHERE parentKey IN ('custom', 'custom.calendar')")
    .map(section => ({ section, info: analyserWidget(section) })).filter(w => w.info.type !== 'aucun');
  bilan.total = widgets.length;
  const changes = [], copies = new Map();
  for(const [i, { section, info }] of widgets.entries()){
    const nom = section.title || info.nom || 'widget ' + section.id;
    avancement(`Widgets ${i + 1}/${widgets.length}…`);
    try{
      const lu = lireCustomView(section), cv = { ...lu.cv }, wo = { ...(lireWidgetOptions(lu.cv) || {}) };
      let laissees = [], change = false;
      if(info.type === 'externe' || info.type === 'externe-hors-ligne'){
        if(info.type === 'externe'){
          if(urlPorteSecret(info.url)) throw new Error('son adresse porte un jeton, il reste chargé par Internet');
          let copie = copies.get(info.url);
          if(!copie){
            const E = reseauUtilisable() ? recuperateur() : null;
            try{
              if(!E) throw new Error('pas de réseau');
              const r = await E(info.url, { fetch: (u, o) => ReseauWidgets.fetch(u, o) });
              copie = window.EmbarqueurWidgets?.valeurARanger && r?.html ? window.EmbarqueurWidgets.valeurARanger(r) : (r?.copie || r);
              if(!copie?.html) throw new Error(r?.erreur || r?.message || 'aucune page rendue');
            }catch(e){
              copie = await CacheNavigateur.lire(info.url);
              if(!copie?.html) throw e;
            }
            copies.set(info.url, copie);
          }
          cv[CLE_HORS_LIGNE] = { version: 1, source: copie.source || info.url, recupere_le: copie.recupere_le || new Date().toISOString(),
            sha256: copie.sha256 || null, html: copie.html, manquants: copie.manquants || [] };
          change = true;
        }
      }else if(ressourcesInlinables(info.html).length){
        const r = await inlinerRessources(info.html);
        laissees = r.laissees;
        if(info.type === 'builder'){
          // le code du Builder est dans _html ; _js reste tel quel
          if(wo._html != null){ const p = await inlinerRessources(String(wo._html)); cv.widgetOptions = { ...wo, _html: p.html }; change = true; }
        }else if(/^data:/i.test(info.url || '')){
          const u = 'data:text/html;charset=utf-8,' + encodeURIComponent(r.html);
          if(cv.url) cv.url = u;
          if(cv.widgetDef) cv.widgetDef = { ...cv.widgetDef, url: u };
          change = true;
        }else{
          const champ = wo._html ? '_html' : '_content';
          const p = await inlinerRessources(String(wo[champ]));
          cv.widgetOptions = { ...wo, [champ]: p.html }; change = true;
        }
      }
      if(change){
        const opts = { ...lu.opts, customView: lu.enTexte ? JSON.stringify(cv) : cv };
        changes.push({ id: section.id, avant: section.options, apres: JSON.stringify(lu.conteneur === 'customView' ? opts : cv) });
      }
      if(laissees.length) bilan.restes.push(`${nom} : ${laissees.length} fichier${laissees.length > 1 ? 's' : ''} reste${laissees.length > 1 ? 'nt' : ''} sur Internet`);
      else bilan.prets++;
    }catch(e){
      bilan.restes.push(`${nom} : ${e.message}`);
    }
  }
  const ecrire = (id, options) => db.run('UPDATE _grist_Views_section SET options = ? WHERE id = ?', [options, id]);
  try{
    changes.forEach(c => ecrire(c.id, c.apres));
    return { octets: Donnees.exporter(), bilan };
  }finally{
    changes.forEach(c => ecrire(c.id, c.avant));
  }
}

const ETATS_WIDGET = {
  ok: 'Fonctionne sans réseau', partiel: 'Fonctionne en partie', reseau: 'Demande le réseau', bloque: 'Ne fonctionne pas',
};
/* une phrase : ce qu'il faut savoir ; le détail reste replié */
function resumeWidget(info, st){
  const s = n => n > 1 ? 's' : '';
  if(info.type === 'aucun') return 'Ni adresse ni code dans le document.';
  if(info.type === 'externe' || info.type === 'externe-hors-ligne'){
    if(st.injoignable) return 'Son adresse ne répond pas et aucune copie n’est disponible.';
    if(st.niveau === 'bloque') return 'Sa page reste vide.';
    if(info.type === 'externe-hors-ligne') return st.niveau === 'partiel' ? 'La copie rangée dans le document est incomplète.' : 'Une copie est rangée dans le document.';
    return copieNavigateurConnue(info.url) ? 'Hors ligne, il dépend d’une copie gardée par ce navigateur seulement.' : 'En ligne, il se charge par son adresse. Aucune copie pour le hors ligne.';
  }
  const e = info.externes.length, p = (info.relatives || []).length;
  const morceaux = [];
  if(e) morceaux.push(`${e} fichier${s(e)} encore chargé${s(e)} depuis Internet`);
  if(p) morceaux.push(`${p} fichier${s(p)} introuvable${s(p)}`);
  return morceaux.length ? morceaux.join(', ') + '.' : 'Son code est dans le document.';
}
function repli(titre, ...contenu){
  const d = document.createElement('details'); d.className = 'repli';
  const s = document.createElement('summary'); s.textContent = titre;
  d.append(s, ...contenu);
  return d;
}
function ficheWidget(w, st, progres){
  const { section: s, info } = w;
  const li = document.createElement('li'); li.className = 'fiche-widget';
  li.dataset.section = s.id;
  const tete = document.createElement('div'); tete.className = 'fiche-widget-tete';
  const titre = document.createElement('h3');
  const page = s.nomPage || '(hors page)', nom = s.title || w.tableId;
  titre.textContent = page;
  if(nom !== page){ const c = document.createElement('span'); c.textContent = nom; titre.append(c); }
  const badge = document.createElement('span'); badge.className = 'statut ' + st.niveau; badge.textContent = ETATS_WIDGET[st.niveau];
  tete.append(titre, badge);
  const resume = document.createElement('p'); resume.textContent = resumeWidget(info, st);
  const actions = document.createElement('div'); actions.className = 'fiche-widget-actions';
  if(s.parentId) actions.append(bouton('Ouvrir', () => allerALaSection(s.parentId, s.id)));
  boutonsAutonomie(actions, s, info, progres);
  if(info.type === 'externe' && reseauUtilisable() && !urlPorteSecret(info.url) && !st.injoignable){
    actions.append(bouton('Garder une copie hors ligne', ev => {
      ev.currentTarget.disabled = true;
      lancerRecuperation(sectionsARecuperer().filter(x => normaliserUrl(x.info.url) === normaliserUrl(info.url)), progres);
    }));
  }
  const dl = document.createElement('dl');
  const ligne = (k, v) => {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.append(v);
    dl.append(dt, dd);
    return dd;
  };
  ligne('Table', w.tableId);
  ligne('Type', LIBELLES_TYPE[info.type] + (info.nom ? ' — ' + info.nom : ''));
  if(info.url) ligne('Adresse', /^data:/i.test(info.url) ? 'data:text/html (' + info.url.length + ' caractères)' : masquerUrl(info.url));
  ligne('Accès', info.accesDeclare || 'non déclaré (tout)');
  const colonnes = texteMappings(info.columnsMapping);
  if(colonnes) ligne('Colonnes associées', colonnes);
  if(info.type === 'externe-hors-ligne'){
    const bloq = manquantsBloquants(info.horsLigne);
    ligne('Copie', `du ${info.horsLigne.recupere_le || '?'}` + (info.horsLigne.miroir ? ` (par ${info.horsLigne.miroir})` : '') +
      (bloq.length ? ` ; manquants : ${bloq.map(texteManquant).join(' ; ')}` : ' ; rien de manquant'));
    const emp = ligne('Empreinte', 'vérification…');
    verifierEmpreinte(info.horsLigne).then(r => { emp.textContent = r; });
  }
  ligne('Diagnostic', st.texte);
  const remede = remedeWidget(info, st);
  if(remede) ligne('Marche à suivre', remede);
  li.append(tete, resume, actions, repli('Détails', dl));
  return li;
}
function buildWidgetsPane(){
  const pane = document.createElement('div');
  pane.id = 'widgetsPane';
  const liste = inventaireWidgets();
  if(!liste.length){
    const vide = document.createElement('p'); vide.className = 'widgets-intro';
    vide.textContent = 'Aucun widget personnalisé dans ce document.';
    pane.append(vide);
    return pane;
  }
  const statuts = liste.map(w => statutWidget(w.section, w.info));
  const ok = statuts.filter(fonctionneIci).length;
  const partiels = statuts.filter(s => s.niveau === 'partiel').length;
  const tete = document.createElement('div');
  tete.className = 'widgets-couverture' + (ok === liste.length && !partiels ? ' complete' : '');
  const chiffre = document.createElement('div');
  chiffre.className = 'widgets-chiffre';
  chiffre.textContent = `${ok} widget${ok > 1 ? 's' : ''} sur ${liste.length} fonctionne${ok > 1 ? 'nt' : ''} sans réseau` +
    (partiels ? `, dont ${partiels} en partie` : '');
  const progres = document.createElement('div');
  progres.className = 'widgets-progres';
  tete.append(chiffre);
  const aRecuperer = sectionsARecuperer();
  if(aRecuperer.length && (reseauUtilisable() || aRecuperer.some(w => copieNavigateurConnue(w.info.url)))){
    const tout = bouton('Garder une copie de tous les widgets', () => { tout.disabled = true; lancerRecuperation(sectionsARecuperer(), progres); }, 'primary');
    tout.id = 'rendreAutonome';
    tout.disabled = recuperationEnCours;
    tete.append(tout);
  }
  pane.append(tete, progres);
  if(dernierBilan) pane.append(construireBilan(dernierBilan));

  const ul = document.createElement('ul'); ul.className = 'widgets-liste';
  liste.forEach((w, i) => ul.append(ficheWidget(w, statuts[i], progres)));
  pane.append(ul);

  const nCopies = CacheNavigateur.index.size;
  const explication = document.createElement('p'); explication.className = 'widgets-intro';
  explication.textContent = (EN_ARTEFACT
      ? 'Page servie par l’Atelier, sans réseau : les widgets externes tournent depuis la copie rangée dans le document. '
      : 'En ligne, un widget externe se charge par son adresse, comme dans Grist ; hors ligne, depuis sa copie (celle du document, sinon celle que ce navigateur a gardée). ') +
    '« Garder une copie hors ligne » conserve l’adresse et range une copie à côté. « Rendre autonome » remplace le widget par une copie de son code, qui tourne aussi dans Grist. ' +
    'Les deux partent avec « Enregistrer .grist ».' +
    (nCopies ? ` Ce navigateur garde ${nCopies} copie${nCopies > 1 ? 's' : ''} de widget${nCopies > 1 ? 's' : ''}.` : '');
  const autres = document.createElement('div'); autres.className = 'fiche-widget-actions';
  autres.append(bouton('Importer des copies préparées ailleurs (pack .json)', () => document.getElementById('packInput').click()));
  if(nCopies) autres.append(bouton('Oublier les copies de ce navigateur', async () => { await CacheNavigateur.oublier(); miseEnCacheFaite.clear(); rafraichirAffichage(); }));
  pane.append(repli('Comment ça marche et autres actions', explication, autres));
  return pane;
}

/* --- sidebar --- */
