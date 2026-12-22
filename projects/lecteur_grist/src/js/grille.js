   Grille : tri, filtres, recherche, choix, références et édition en ligne.
   Une seule grille pour les pages et pour Données. L'état (tri, filtres,
   recherche) est gardé par section et survit aux redessins.
   ========================================================================= */
const ETATS_GRILLE = new Map();
let etatsPour = null, celluleActive = null;
const TYPES_EDITABLES = new Set(['Text','Int','Numeric','Bool','Choice','ChoiceList','Date','DateTime','Ref','RefList','Any']);
const SVG_CADENAS = '<svg class="ic-ds cadenas" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>';
const SVG_ENTONNOIR = '<svg class="ic-ds" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6 7.5V19l-4-2v-4.5z"/></svg>';

function lireJson(t, repli){ try{ const v = JSON.parse(t); return v ?? repli; }catch(e){ return repli; } }
function optionsColonne(f){
  return { ...lireJson(f.col.widgetOptions || '{}', {}), ...lireJson(f.widgetOptions || '{}', {}) };
}
function colEditable(col){
  const t = typeInfo(col.type).type;
  if(!TYPES_EDITABLES.has(t) || (col.isFormula && col.formula) || !estColonneNormale(col)) return false;
  const table = q("SELECT summarySourceTable AS s FROM _grist_Tables WHERE id = ?", [col.parentId]);
  return !(table.length && table[0].s);   // les tables de synthèse sont calculées
}

/* ---------- affichage des choix ---------- */
const COULEUR_SURE = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i;
function puceChoix(col, valeur){
  const o = (lireJson(col.widgetOptions || '{}', {}).choiceOptions || {})[valeur] || {};
  let style = '';
  if(COULEUR_SURE.test(o.fillColor || '')){
    const h = o.fillColor.length === 4 ? o.fillColor.replace(/[0-9a-f]/gi, '$&$&') : o.fillColor;
    const clair = [1,3,5].reduce((s, i, k) => s + parseInt(h.slice(i, i+2), 16) * [0.299,0.587,0.114][k], 0) > 140;
    style = `background:${o.fillColor};color:${COULEUR_SURE.test(o.textColor || '') ? o.textColor : clair ? '#000' : '#fff'}`;   // ds-permis : couleurs du document
  } else if(COULEUR_SURE.test(o.textColor || '')) style = `color:${o.textColor}`;
  return `<span class="choix-puce"${style ? ` style="${style}"` : ''}>${escapeHtml(String(valeur))}</span>`;
}
function listeChoix(raw){
  if(Array.isArray(raw)) return raw[0] === 'L' ? raw.slice(1) : raw;
  if(typeof raw === 'string' && raw.startsWith('[')) return lireJson(raw, [raw]);
  return raw === null || raw === undefined || raw === '' ? [] : [raw];
}

/* ---------- valeurs : libellé, clés de filtre, comparaison ---------- */
function texteCellule(col, raw){
  const t = typeInfo(col.type).type;
  if(t === 'Ref') return raw ? String(refDisplay(col, raw)) : '';
  if(t === 'RefList') return refListDisplay(col, raw).join(', ');
  if(t === 'ChoiceList') return listeChoix(raw).join(', ');
  if(raw === null || raw === undefined || raw === '') return '';
  if(t === 'Bool') return raw ? 'oui' : 'non';
  if((t === 'Date' || t === 'DateTime') && typeof raw === 'number') return new DOMParser().parseFromString(formatCell(col, raw).html, 'text/html').body.textContent;
  if(typeof raw === 'object') return texteObjetGrist(raw);
  return String(raw);
}
function clesFiltre(col, raw){
  const t = typeInfo(col.type).type;
  if(t === 'ChoiceList' || t === 'RefList'){
    const l = t === 'RefList' ? parseRefListRaw(raw) : listeChoix(raw);
    return l.length ? l.map(v => JSON.stringify(v)) : ['null'];
  }
  if(t === 'Bool') return [JSON.stringify(!!raw)];
  if(t === 'Ref') return [JSON.stringify(raw || 0)];
  return [JSON.stringify(raw ?? null)];
}
function libelleCle(col, cle){
  const v = lireJson(cle, null), t = typeInfo(col.type).type;
  if(v === null || v === '' || (t === 'Ref' && !v)) return '(vide)';
  if(t === 'RefList') return String(resolveOne(col.visibleCol, v) ?? '#' + v);
  if(t === 'ChoiceList') return String(v);
  return texteCellule(col, v) || '(vide)';
}
function comparer(col, a, b){
  const t = typeInfo(col.type).type;
  if(['Int','Numeric','Date','DateTime','ManualSortPos','Bool','Id'].includes(t)) return Number(a) - Number(b);
  return texteCellule(col, a).localeCompare(texteCellule(col, b), 'fr', { numeric: true, sensitivity: 'base' });
}
function estVide(col, v){
  const t = typeInfo(col.type).type;
  return v === null || v === undefined || v === '' || (t === 'Ref' && !v) || ((t === 'RefList' || t === 'ChoiceList') && !listeChoix(v).length);
}

/* ---------- état d'une grille, initialisé d'après ce que la vue Grist enregistre ---------- */
function etatGrille(section){
  if(etatsPour !== colByRef){ ETATS_GRILLE.clear(); etatsPour = colByRef; celluleActive = null; }
  let e = ETATS_GRILLE.get(section.id);
  if(e) return e;
  e = { tri: [], filtres: new Map(), recherche: '', nouvelles: new Set() };
  lireJson(section.sortColRefs || '[]', []).forEach(s => {
    const m = /^(-?)(\d+)/.exec(String(s)); const col = m && colByRef[Number(m[2])];
    if(col) e.tri.push({ colId: col.colId, desc: m[1] === '-' });
  });
  if(typeof section.id === 'number' && q("SELECT name FROM sqlite_master WHERE name = '_grist_Filters'").length){
    q("SELECT colRef, filter FROM _grist_Filters WHERE viewSectionRef = ?", [section.id]).forEach(f => {
      const col = colByRef[f.colRef], d = lireJson(f.filter || '{}', {});
      if(!col) return;
      const norm = v => JSON.stringify(typeInfo(col.type).type === 'Bool' ? !!v : v);
      if(Array.isArray(d.included)) e.filtres.set(col.colId, { inclus: new Set(d.included.map(norm)) });
      else if(Array.isArray(d.excluded) && d.excluded.length) e.filtres.set(col.colId, { exclus: new Set(d.excluded.map(norm)) });
      else if(d.min !== undefined || d.max !== undefined) e.filtres.set(col.colId, { min: d.min, max: d.max });
    });
  }
  ETATS_GRILLE.set(section.id, e);
  return e;
}
function passeFiltre(col, filtre, raw){
  if(filtre.inclus) return clesFiltre(col, raw).some(k => filtre.inclus.has(k));
  if(filtre.exclus) return clesFiltre(col, raw).some(k => !filtre.exclus.has(k));
  if(typeof raw !== 'number') return false;
  return (typeof filtre.min !== 'number' || raw >= filtre.min) && (typeof filtre.max !== 'number' || raw <= filtre.max);
}
function lignesAffichees(section, base){
  const e = etatGrille(section);
  const champ = id => section.fields.find(f => f.col.colId === id)?.col || Object.values(colByRef).find(c => c.colId === id && tableIdById[c.parentId] === section.tableId);
  let rows = base.filter(r => e.nouvelles.has(r.id) || [...e.filtres].every(([id, f]) => { const c = champ(id); return !c || passeFiltre(c, f, r[id]); }));
  const terme = e.recherche.trim().toLowerCase();
  if(terme) rows = rows.filter(r => e.nouvelles.has(r.id) || section.fields.some(f => texteCellule(f.col, r[f.col.colId]).toLowerCase().includes(terme)));
  const ordre = e.tri.map(t => ({ ...t, col: champ(t.colId) })).filter(t => t.col);
  return rows.slice().sort((a, b) => {
    const na = e.nouvelles.has(a.id), nb = e.nouvelles.has(b.id);
    if(na || nb) return na && nb ? a.id - b.id : na ? 1 : -1;
    for(const t of ordre){
      const x = a[t.colId], y = b[t.colId], vx = estVide(t.col, x), vy = estVide(t.col, y);
      if(vx || vy){ if(vx !== vy) return vx ? 1 : -1; continue; }
      const c = comparer(t.col, x, y);
      if(c) return t.desc ? -c : c;
    }
    return (a.manualSort ?? a.id) - (b.manualSort ?? b.id);
  });
}

/* ---------- panneau flottant (filtres, listes de choix et de références) ---------- */
let flottant = null;
function fermerFlottant(valider){
  if(!flottant) return;
  const f = flottant; flottant = null;
  f.el.remove(); document.removeEventListener('pointerdown', f.dehors, true);
  if(f.auFermer) f.auFermer(valider);
}
function ouvrirFlottant(ancre, titre, contenu, auFermer){
  fermerFlottant(true);
  const el = document.createElement('div');
  el.className = 'flottant'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', titre);
  el.append(...contenu);
  document.body.append(el);
  const r = ancre.getBoundingClientRect();
  el.style.left = Math.max(8, Math.min(r.left, innerWidth - el.offsetWidth - 8)) + 'px';
  el.style.top = Math.max(8, r.bottom + el.offsetHeight > innerHeight - 8 ? Math.min(r.top - el.offsetHeight, innerHeight - el.offsetHeight - 8) : r.bottom + 4) + 'px';
  const dehors = ev => { if(!el.contains(ev.target)) fermerFlottant(true); };
  document.addEventListener('pointerdown', dehors, true);
  flottant = { el, dehors, auFermer };
  el.addEventListener('keydown', ev => {
    ev.stopPropagation();
    if(ev.key === 'Escape'){ ev.preventDefault(); fermerFlottant(false); ancre.focus(); }
  });
  (el.querySelector('input[type=search]') || el.querySelector('input, button'))?.focus();
  return el;
}
/* liste à cocher avec recherche : [{cle, html, texte}] ; unique = un seul choix, qui valide aussitôt */
function listeSelection(options, choisis, unique, auChoix){
  const cherche = document.createElement('input');
  cherche.type = 'search'; cherche.placeholder = 'Rechercher…'; cherche.setAttribute('aria-label', 'Rechercher une valeur');
  const liste = document.createElement('div'); liste.className = 'flottant-liste';
  const MAX = 200;
  const dessiner = () => {
    const t = cherche.value.trim().toLowerCase();
    const vus = options.filter(o => !t || o.texte.toLowerCase().includes(t));
    liste.replaceChildren(...vus.slice(0, MAX).map(o => {
      const l = document.createElement('label'); l.className = 'flottant-option';
      const c = document.createElement('input'); c.type = unique ? 'radio' : 'checkbox'; c.name = 'sel'; c.checked = choisis.has(o.cle);
      c.addEventListener('change', () => {
        if(unique) choisis.clear();
        if(c.checked) choisis.add(o.cle); else choisis.delete(o.cle);
        if(auChoix) auChoix(o.cle);
      });
      const s = document.createElement('span'); s.innerHTML = o.html;
      l.append(c, s); return l;
    }));
    if(vus.length > MAX) liste.append(Object.assign(document.createElement('div'), { className: 'no-rows', textContent: `${MAX} valeurs sur ${vus.length} : précisez la recherche.` }));
    if(!vus.length) liste.append(Object.assign(document.createElement('div'), { className: 'no-rows', textContent: 'Aucune valeur.' }));
  };
  cherche.addEventListener('input', dessiner);
  dessiner();
  return { cherche, liste, dessiner };
}
function bouton(texte, action, classe){
  const b = document.createElement('button'); b.type = 'button'; b.className = 'btn' + (classe ? ' ' + classe : ''); b.textContent = texte; b.addEventListener('click', action); return b;
}
function barreActions(...boutons){ const d = document.createElement('div'); d.className = 'flottant-actions'; d.append(...boutons); return d; }

function ouvrirFiltre(ancre, section, col, base, redessiner){
  const e = etatGrille(section);
  const toutes = [...new Set(base.flatMap(r => clesFiltre(col, r[col.colId])))];
  const actuel = e.filtres.get(col.colId);
  const choisis = new Set(toutes.filter(k => !actuel || (actuel.inclus ? actuel.inclus.has(k) : actuel.exclus ? !actuel.exclus.has(k) : passeFiltre(col, actuel, lireJson(k, null)))));
  const options = toutes.map(k => { const t = libelleCle(col, k); return { cle: k, texte: t, html: /Choice/.test(col.type) && t !== '(vide)' ? puceChoix(col, t) : escapeHtml(t) }; })
    .sort((a, b) => a.texte.localeCompare(b.texte, 'fr', { numeric: true }));
  const appliquer = () => {
    if(toutes.every(k => choisis.has(k))) e.filtres.delete(col.colId); else e.filtres.set(col.colId, { inclus: new Set(choisis) });
    e.nouvelles.clear();
    redessiner();
  };
  const s = listeSelection(options, choisis, false, appliquer);
  ouvrirFlottant(ancre, 'Filtrer ' + col.label, [s.cherche, s.liste, barreActions(
    bouton('Tout', () => { toutes.forEach(k => choisis.add(k)); s.dessiner(); appliquer(); }),
    bouton('Aucun', () => { choisis.clear(); s.dessiner(); appliquer(); }),
    bouton('Fermer', () => fermerFlottant(false), 'primary'))]);
}

/* ---------- références : puce cliquable et fiche de la ligne visée ---------- */
function puceRef(col, id){
  const cible = typeInfo(col.type).arg;
  const nom = String(resolveOne(col.visibleCol, id) ?? '#' + id);
  return `<button type="button" class="ref-chip" data-ref="${escapeHtml(cible)}" data-id="${Number(id)}" title="Voir la fiche (${escapeHtml(cible)})">${escapeHtml(nom || '#' + id)}</button>`;
}
function ouvrirFiche(table, id){
  fermerFlottant(true);
  document.getElementById('ficheRef')?.remove();
  const t = q("SELECT id FROM _grist_Tables WHERE tableId = ?", [table]);
  const ligne = t.length && q(`SELECT * FROM "${table.replace(/"/g, '""')}" WHERE id = ?`, [id])[0];
  const p = document.createElement('aside');
  p.id = 'ficheRef'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Fiche ' + table);
  const tete = document.createElement('div'); tete.className = 'section-head';
  const retour = document.activeElement;
  const fermer = () => { p.remove(); if(retour?.isConnected) retour.focus(); };
  const bFermer = bouton('Fermer', fermer);
  tete.innerHTML = `<span class="stitle">${escapeHtml(table)} · ligne ${Number(id)}</span><span class="spacer"></span>`;
  tete.append(bFermer); p.append(tete);
  const corps = document.createElement('div'); corps.className = 'fiche-corps';
  if(!ligne) corps.textContent = 'Ligne introuvable.';
  else colonnesDeTable(t[0].id).filter(estColonneNormale).forEach(col => {
    const d = document.createElement('div'); d.className = 'field-row';
    d.innerHTML = `<div class="field-label">${escapeHtml(col.label)}</div><div class="field-value">${formatCell(col, ligne[col.colId]).html || '—'}</div>`;
    corps.append(d);
  });
  p.append(corps);
  p.addEventListener('keydown', ev => { if(ev.key === 'Escape'){ ev.stopPropagation(); fermer(); } });
  document.body.append(p); bFermer.focus();
}
document.addEventListener('click', ev => {
  const c = ev.target.closest?.('button.ref-chip[data-ref]');
  if(!c) return;
  ev.stopPropagation(); ev.preventDefault();
  ouvrirFiche(c.dataset.ref, Number(c.dataset.id));
}, true);

/* ---------- dates : Grist range des secondes ; DateTime s'édite dans le fuseau de la colonne ---------- */
function decalage(fuseau, ms){
  try{
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: fuseau || 'UTC', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
  }catch(e){ return 0; }
}
function dateVersChamp(s, fuseau, avecHeure){
  if(typeof s !== 'number') return '';
  const d = new Date(s * 1000 + (avecHeure ? decalage(fuseau, s * 1000) : 0));
  return isNaN(d) ? '' : d.toISOString().slice(0, avecHeure ? 16 : 10);
}
function champVersDate(v, fuseau, avecHeure){
  if(!v) return null;
  const mur = Date.parse(avecHeure ? v + 'Z' : v + 'T00:00Z');
  if(!avecHeure) return mur / 1000;
  return Math.round((mur - decalage(fuseau, mur - decalage(fuseau, mur))) / 1000);
}

/* ---------- édition en ligne : un champ adapté à chaque type ---------- */
function validerCellule(section, r, col, valeur, apres){
  try{
    const p = appliquerActions([['UpdateRecord', section.tableId, r.id, { [col.colId]: valeur }]]);
    Promise.resolve(p).then(() => { rafraichirApresEcriture(); if(apres) apres(); },
      e => { setStatus('Modification refusée : ' + e.message, true); if(apres) apres(); });
  }catch(e){ console.error(e); setStatus('Modification refusée : ' + e.message, true); if(apres) apres(); }
}
function editerCellule(section, r, f, td, redessiner){
  const col = f.col;
  if(!colEditable(col)){ setStatus('« ' + col.label + ' » est en lecture seule (formule, pièce jointe ou type non éditable ici).'); return; }
  if(td.classList.contains('en-edition')) return;
  const { type: t, arg } = typeInfo(col.type);
  const avant = r[col.colId];
  const ecrire = v => validerCellule(section, r, col, v, redessiner);
  const rendreFocus = () => { redessiner(); };
  if(t === 'Bool') return ecrire(!avant);

  if(t === 'Ref' || t === 'RefList' || t === 'ChoiceList'){
    const multiple = t !== 'Ref';
    let options;
    if(t === 'ChoiceList'){
      const connus = [...new Set([...(optionsColonne(f).choices || []), ...listeChoix(avant)])];
      options = connus.map(v => ({ cle: v, texte: String(v), html: puceChoix(col, v) }));
    } else {
      const vis = colByRef[col.visibleCol];
      options = lireLignes(arg).map(l => { const n = vis ? String(l[vis.colId] ?? '') : ''; return { cle: l.id, texte: n || '#' + l.id, html: escapeHtml(n || '#' + l.id) }; })
        .sort((a, b) => a.texte.localeCompare(b.texte, 'fr', { numeric: true }));
      if(!multiple) options.unshift({ cle: 0, texte: '(vide)', html: '(vide)' });
    }
    const initial = t === 'Ref' ? [avant || 0] : t === 'RefList' ? parseRefListRaw(avant) : listeChoix(avant);
    const choisis = new Set(initial);
    const finir = valider => {
      td.classList.remove('en-edition');
      const nouveau = [...choisis];
      if(!valider || JSON.stringify(nouveau) === JSON.stringify(initial)) return rendreFocus();
      ecrire(t === 'Ref' ? (nouveau[0] || 0) : nouveau.length ? ['L', ...nouveau] : null);
    };
    td.classList.add('en-edition');
    const s = listeSelection(options, choisis, !multiple, multiple ? null : () => setTimeout(() => fermerFlottant(true)));
    const actions = multiple ? [bouton('Annuler', () => fermerFlottant(false)), bouton('Valider', () => fermerFlottant(true), 'primary')]
                             : [bouton('Annuler', () => fermerFlottant(false))];
    ouvrirFlottant(td, col.label, [s.cherche, s.liste, barreActions(...actions)], finir);
    return;
  }

  let champ;
  const opts = optionsColonne(f);
  if(t === 'Choice'){
    champ = document.createElement('select');
    [...new Set(['', ...(opts.choices || []), ...(avant ? [avant] : [])])].forEach(v => champ.add(new Option(v || '(vide)', v)));
    champ.value = avant ?? '';
  } else if(t === 'Text' && /\n/.test(avant || '') || t === 'Any' && /\n/.test(String(avant ?? ''))){
    champ = document.createElement('textarea'); champ.rows = 4; champ.value = avant ?? '';
  } else {
    champ = document.createElement('input');
    champ.type = t === 'Date' ? 'date' : t === 'DateTime' ? 'datetime-local' : t === 'Int' || t === 'Numeric' ? 'number' : 'text';
    if(champ.type === 'number'){ champ.step = t === 'Int' ? '1' : 'any'; champ.inputMode = t === 'Int' ? 'numeric' : 'decimal'; }
    champ.value = t === 'Date' || t === 'DateTime' ? dateVersChamp(avant, arg, t === 'DateTime') : (avant ?? '');
  }
  champ.className = 'cellule-edition'; champ.setAttribute('aria-label', col.label);
  const initial = champ.value;
  td.classList.add('en-edition');
  const sous = document.createElement('span'); sous.className = 'sous-champ'; sous.append(...td.childNodes);
  td.append(sous, champ); champ.focus({ preventScroll: true }); if(champ.select && champ.type !== 'date') champ.select();
  let fini = false;
  const finir = (valider, sens) => {
    if(fini) return;
    if(valider && champ.validity && !champ.validity.valid){ setStatus('Valeur invalide pour « ' + col.label + ' ».', true); valider = false; }
    fini = true; td.classList.remove('en-edition');
    if(sens && celluleActive){ celluleActive.deplacer = sens; celluleActive.editer = !!sens[1]; }
    if(!valider || champ.value === initial) return rendreFocus();
    let v = champ.value;
    if(t === 'Int' || t === 'Numeric') v = v === '' ? null : Number(v);
    else if(t === 'Date' || t === 'DateTime') v = champVersDate(v, arg, t === 'DateTime');
    ecrire(v);
  };
  champ.addEventListener('keydown', ev => {
    ev.stopPropagation();
    if(ev.key === 'Enter' && !(champ.tagName === 'TEXTAREA' && ev.shiftKey)){ ev.preventDefault(); finir(true, [1, 0]); }
    else if(ev.key === 'Tab'){ ev.preventDefault(); finir(true, [0, ev.shiftKey ? -1 : 1]); }
    else if(ev.key === 'Escape'){ ev.preventDefault(); finir(false); }
  });
  champ.addEventListener('click', ev => ev.stopPropagation());
  if(t === 'Choice') champ.addEventListener('change', () => finir(true));
  champ.addEventListener('blur', () => { if(champ.isConnected) finir(true); });
}

/* ---------- lignes : ajout et suppression à la main ---------- */
function tableCalculee(tableId){
  const t = q("SELECT summarySourceTable AS s FROM _grist_Tables WHERE tableId = ?", [tableId]);
  return !t.length || !!t[0].s;
}
/* valeurs d'une ligne neuve : dans une vue liée, elle prend la sélection ; null = ajout impossible ici */
function champsNouvelleLigne(section){
  if(tableCalculee(section.tableId)) return null;
  if(!section.linkSrcSectionRef) return {};
  const src = currentSections.find(s => s.id === section.linkSrcSectionRef);
  if(!src) return {};
  if(String(src.parentKey).startsWith('custom') && Array.isArray(src.selectedRows)) return null;
  if(src.selectedRowId == null) return {};
  const cible = colByRef[section.linkTargetColRef];
  if(!cible || (cible.isFormula && cible.formula)) return null;
  let cle = src.selectedRowId;
  if(section.linkSrcColRef){
    const c = colByRef[section.linkSrcColRef];
    cle = src.allRows.find(x => x.id === src.selectedRowId)?.[c.colId];
  }
  return { [cible.colId]: typeInfo(cible.type).type === 'RefList' ? ['L', cle] : cle };
}
function ajouterLigne(section, redessiner){
  const champs = champsNouvelleLigne(section);
  if(!champs) return;
  const echec = e => { console.error(e); setStatus('Ajout refusé : ' + e.message, true); };
  try{
    Promise.resolve(appliquerActions([['AddRecord', section.tableId, null, champs]])).then(res => {
      const id = res.retValues[0];
      etatGrille(section).nouvelles.add(id);
      const premier = section.fields.find(f => colEditable(f.col) && typeInfo(f.col.type).type !== 'Bool' && !(f.col.colId in champs));
      celluleActive = { sec: section.id, row: id, col: (premier || section.fields[0]).col.colId, editer: !!premier };
      section.selectedRowId = id;
      rafraichirApresEcriture();
      redessiner();
    }, echec);
  }catch(e){ echec(e); }
}
/* les références vers la ligne supprimée sont vidées, comme le fait Grist */
function actionsSuppression(tableId, id){
  const actions = [];
  q("SELECT * FROM _grist_Tables_column").forEach(col => {
    const { type, arg } = typeInfo(col.type);
    const table = tableIdById[col.parentId];
    if(arg !== tableId || !table || (type !== 'Ref' && type !== 'RefList') || (col.isFormula && col.formula) || tableCalculee(table)) return;
    lireLignes(table).forEach(l => {
      if(type === 'Ref'){ if(l[col.colId] === id) actions.push(['UpdateRecord', table, l.id, { [col.colId]: 0 }]); return; }
      const liste = parseRefListRaw(l[col.colId]);
      if(!liste.includes(id)) return;
      const reste = liste.filter(x => x !== id);
      actions.push(['UpdateRecord', table, l.id, { [col.colId]: reste.length ? ['L', ...reste] : null }]);
    });
  });
  actions.push(['RemoveRecord', tableId, id]);
  return actions;
}
function supprimerLigne(section, id, redessiner){
  const actions = actionsSuppression(section.tableId, id);
  const n = actions.length - 1;
  const d = document.createElement('dialog'); d.className = 'dialogue-ds';
  d.innerHTML = `<h2>Supprimer la ligne ${Number(id)} ?</h2><p>Table ${escapeHtml(section.tableId)}.${n ? ` ${n} référence${n > 1 ? 's' : ''} vers cette ligne ${n > 1 ? 'seront vidées' : 'sera vidée'}.` : ''}</p>`;
  const barre = document.createElement('div'); barre.className = 'actions';
  const non = bouton('Annuler', () => d.close());
  non.autofocus = true;
  barre.append(non, bouton('Supprimer', () => d.close('oui'), 'primary'));
  d.append(barre);
  d.addEventListener('close', () => {
    d.remove();
    if(d.returnValue !== 'oui') return;
    const echec = e => { console.error(e); setStatus('Suppression refusée : ' + e.message, true); };
    try{
      Promise.resolve(appliquerActions(actions)).then(() => {
        celluleActive = null;
        if(section.selectedRowId === id) section.selectedRowId = null;
        rafraichirApresEcriture();
        redessiner();
      }, echec);
    }catch(e){ echec(e); }
  });
  document.body.append(d); d.showModal();
}

/* ---------- la grille ---------- */
function marquerSelection(s){
  const g = document.querySelector(`#sec-${s.id} .grille`);
  if(!g) return false;
  g.querySelectorAll('tbody tr').forEach(tr => tr.classList.toggle('selected', Number(tr.dataset.id) === s.selectedRowId));
  return true;
}
function buildGrid(section, rows){
  const boite = document.createElement('div');
  boite.className = 'grille';
  const puces = document.createElement('div'); puces.className = 'filtres-actifs';
  const defile = document.createElement('div'); defile.className = 'tableau-defile';
  boite.append(puces, defile);
  const relire = () => section.allRows ? filteredRowsFor(section) : lireLignes(section.tableId);
  let base = rows;

  function replacer(){ const d = etatGrille(section).defilement; if(d && defile.isConnected){ defile.scrollLeft = d[0]; defile.scrollTop = d[1]; } }
  defile.addEventListener('scroll', () => { if(defile.isConnected) etatGrille(section).defilement = [defile.scrollLeft, defile.scrollTop]; });
  function redessiner(){
    if(!boite.isConnected) return;
    if(boite.querySelector('.en-edition')) return;   // on ne retire pas un champ en cours de saisie
    base = relire(); dessiner();
  }
  function dessiner(){
    const e = etatGrille(section);
    const vues = lignesAffichees(section, base);
    section._vues = vues;

    puces.replaceChildren();
    for(const [id] of e.filtres){
      const col = section.fields.find(f => f.col.colId === id)?.col;
      const b = bouton('Filtre : ' + (col ? col.label : id) + ' ×', () => { e.filtres.delete(id); dessiner(); }, 'puce-filtre');
      b.setAttribute('aria-label', 'Retirer le filtre ' + (col ? col.label : id));
      puces.append(b);
    }
    puces.hidden = !e.filtres.size;

    const table = document.createElement('table'); table.className = 'grid';
    const enTete = table.createTHead().insertRow();
    section.fields.forEach(f => {
      const col = f.col, i = e.tri.findIndex(t => t.colId === col.colId), th = document.createElement('th');
      if(i >= 0) th.setAttribute('aria-sort', e.tri[i].desc ? 'descending' : 'ascending');
      const d = document.createElement('div'); d.className = 'th-contenu';
      const tri = document.createElement('button'); tri.type = 'button'; tri.className = 'th-tri';
      tri.title = 'Trier (Maj + clic : trier aussi sur cette colonne)';
      const fige = !colEditable(col);
      if(fige){ th.classList.add('lecture-seule'); tri.title += '. Colonne en lecture seule'; }
      tri.innerHTML = `${fige ? SVG_CADENAS : ''}<span>${escapeHtml(col.label)}</span>${fige ? '<span class="visually-hidden">(lecture seule)</span>' : ''}<span class="th-sens" aria-hidden="true">${i < 0 ? '' : (e.tri[i].desc ? '↓' : '↑') + (e.tri.length > 1 ? i + 1 : '')}</span>`;
      tri.addEventListener('click', ev => {
        const nouveau = i < 0 ? { colId: col.colId, desc: false } : !e.tri[i].desc ? { colId: col.colId, desc: true } : null;
        if(ev.shiftKey){ if(i < 0) e.tri.push(nouveau); else if(nouveau) e.tri[i] = nouveau; else e.tri.splice(i, 1); }
        else e.tri = nouveau ? [nouveau] : [];
        e.nouvelles.clear();
        dessiner();
        defile.querySelectorAll('.th-tri')[section.fields.indexOf(f)]?.focus();
      });
      const filtre = document.createElement('button'); filtre.type = 'button';
      filtre.className = 'th-filtre' + (e.filtres.has(col.colId) ? ' actif' : '');
      filtre.innerHTML = SVG_ENTONNOIR; filtre.setAttribute('aria-label', 'Filtrer ' + col.label);
      filtre.addEventListener('click', () => ouvrirFiltre(filtre, section, col, base, () => dessiner()));
      d.append(tri, filtre); th.append(d); enTete.append(th);
    });

    const tbody = table.createTBody();
    vues.forEach(r => {
      const tr = tbody.insertRow();
      tr.dataset.id = r.id;
      tr.className = section.selectedRowId === r.id ? 'selected' : '';
      section.fields.forEach(f => {
        const col = f.col, td = tr.insertCell();
        const { html, cls } = formatCell(col, r[col.colId]);
        const editable = colEditable(col);
        td.className = cls + (editable ? ' editable' : ' lecture-seule');
        if(!editable) td.setAttribute('aria-readonly', 'true');
        td.dataset.col = col.colId;
        td.innerHTML = html;
        const estBool = typeInfo(col.type).type === 'Bool';
        if(estBool && editable){
          const c = document.createElement('input'); c.type = 'checkbox'; c.checked = !!r[col.colId]; c.tabIndex = -1;
          c.setAttribute('aria-label', col.label);
          c.addEventListener('click', ev => { ev.stopPropagation(); ev.preventDefault(); activer(td, r); validerCellule(section, r, col, !r[col.colId], redessiner); });
          td.replaceChildren(c);
        }
        td.tabIndex = -1;
        td.addEventListener('click', ev => {
          if(td.classList.contains('en-edition') || ev.target.closest('.piece-chip')) return;
          const deja = celluleActive && celluleActive.sec === section.id && celluleActive.row === r.id && celluleActive.col === col.colId;
          activer(td, r);
          if(deja && editable && !estBool) editerCellule(section, r, f, td, redessiner);
        });
        td.addEventListener('dblclick', () => { if(!estBool) editerCellule(section, r, f, td, redessiner); });
        td.addEventListener('keydown', ev => {
          if(td.classList.contains('en-edition') || ev.target !== td) return;
          const pas = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[ev.key];
          if(pas){ ev.preventDefault(); aller(td, pas); }
          else if(editable && ev.key.length === 1 && ev.key !== ' ' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && ['Text','Int','Numeric','Any'].includes(typeInfo(col.type).type)){
            ev.preventDefault();
            editerCellule(section, r, f, td, redessiner);
            const c = td.querySelector('.cellule-edition');
            if(c && (c.type !== 'number' || /[0-9-]/.test(ev.key))) c.value = ev.key;
          }
          else if(ev.key === 'Enter' || ev.key === 'F2' || ev.key === ' '){
            ev.preventDefault();
            const ref = ev.key === ' ' && td.querySelector('button.ref-chip');
            if(ref) ref.click(); else editerCellule(section, r, f, td, redessiner);
          }
        });
      });
    });
    defile.replaceChildren(table);
    if(!vues.length) defile.append(Object.assign(document.createElement('div'), { className: 'no-rows', textContent: base.length ? 'Aucune ligne ne correspond.' : 'Aucune ligne' + (section.linkSrcSectionRef ? ' pour cette sélection.' : ' dans cette table.') }));
    if(!tableCalculee(section.tableId)){
      const barre = document.createElement('div'); barre.className = 'barre-lignes';
      if(champsNouvelleLigne(section)) barre.append(bouton('+ Ajouter une ligne', () => ajouterLigne(section, redessiner), 'ajout-ligne'));
      const suppr = bouton('Supprimer la ligne', () => { if(celluleActive?.sec === section.id) supprimerLigne(section, celluleActive.row, redessiner); }, 'suppr-ligne');
      suppr.hidden = !(celluleActive?.sec === section.id && vues.some(v => v.id === celluleActive.row));
      barre.append(suppr);
      defile.append(barre);
    }
    replacer();
    queueMicrotask(replacer);   // la section vient parfois d'être reconstruite : pas encore dans la page

    // une seule cellule est dans l'ordre de tabulation : les flèches font le reste
    const a = celluleActive && celluleActive.sec === section.id && table.querySelector(`tr[data-id="${celluleActive.row}"] td[data-col="${CSS.escape(celluleActive.col)}"]`);
    const premiere = a || table.querySelector('tbody td');
    if(premiere) premiere.tabIndex = 0;
    if(a){
      const d = celluleActive.deplacer, ouvrir = celluleActive.editer; celluleActive.deplacer = null; celluleActive.editer = false;
      queueMicrotask(() => {
        if(!a.isConnected) return;
        if(!flottant) a.focus({ preventScroll: true });
        let cible = a;
        if(d) cible = aller(a, d);
        if(ouvrir && cible?.classList.contains('editable')){ cible.scrollIntoView({ block: 'nearest', inline: 'nearest' }); cible.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); }
      });
    }
    queueMicrotask(() => {
      const bloc = boite.closest('.section-block, #tablesContent');
      const n = bloc && bloc.querySelector('.section-head .scount');
      if(n) n.textContent = vues.length + (vues.length > 1 ? ' lignes' : ' ligne') + (vues.length !== base.length ? ' / ' + base.length : '');
    });
  }
  function activer(td, r){
    const table = td.closest('table');
    table.querySelectorAll('td[tabindex="0"]').forEach(x => x.tabIndex = -1);
    td.tabIndex = 0;
    celluleActive = { sec: section.id, row: r.id, col: td.dataset.col };
    td.focus({ preventScroll: true });
    const suppr = defile.querySelector('.suppr-ligne');
    if(suppr) suppr.hidden = false;
    if(section.allRows) selectionner(section, r.id);
    else table.querySelectorAll('tbody tr').forEach(tr => tr.classList.toggle('selected', Number(tr.dataset.id) === r.id));
  }
  function aller(td, [dl, dc]){
    const tr = td.parentElement, cible = dl ? (dl > 0 ? tr.nextElementSibling : tr.previousElementSibling) : tr;
    const c = cible && cible.cells[td.cellIndex + dc];
    if(c){ activer(c, section._vues.find(r => r.id === Number(cible.dataset.id))); c.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    return c || null;
  }
  boite.redessiner = redessiner;
  boite.filtrer = () => { etatGrille(section).nouvelles.clear(); dessiner(); };
  dessiner();
  return boite;
}

function buildCard(section, rows){
  const idx = Math.max(0, rows.findIndex(r => r.id === section.selectedRowId));
  const r = rows[idx] || rows[0];
  const wrap = document.createElement('div');
  wrap.id = 'cardWrap';
  const card = document.createElement('div');
  card.className = 'card';
  section.fields.forEach(f => {
    const { html } = formatCell(f.col, r[f.col.colId]);
    const row = document.createElement('div');
    row.className = 'field-row';
    row.innerHTML = `<div class="field-label">${escapeHtml(f.col.label)}</div><div class="field-value">${html || '—'}</div>`;
    card.appendChild(row);
  });
  wrap.appendChild(card);
  const nav = document.createElement('div');
  nav.id = 'cardNav';
  nav.innerHTML = `<button ${idx===0?'disabled':''} data-dir="-1">&larr; précédent</button>
                    <span>${idx+1} / ${rows.length}</span>
                    <button ${idx===rows.length-1?'disabled':''} data-dir="1">suivant &rarr;</button>`;
  nav.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    selectionner(section, rows[idx + Number(b.dataset.dir)].id);
  }));
  wrap.appendChild(nav);
  return wrap;
}

/* =========================================================================
