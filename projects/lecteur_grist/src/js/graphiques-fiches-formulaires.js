   Graphiques natifs (sections « chart »)
   Grist les dessine avec Plotly, charge depuis son serveur : rien de tel
   ici. Le lecteur les redessine en SVG, en suivant ChartView.ts pour lire
   les donnees : champs visibles dans l'ordre ; sans « multiseries », le
   premier est l'axe X (les etiquettes pour pie, donut, scatter) et les
   suivants les series ; avec, le premier groupe les lignes, le deuxieme est
   l'axe X, les suivants les series. Une reference se montre par sa colonne
   d'affichage. Options lues : multiseries, stacked, orientation 'h',
   invertYAxis, logYAxis (ignore), lineConnectGaps, donutHoleSize.
   kaplan_meier n'est pas redessine (signale).
   ========================================================================= */
const COULEURS_GRAPHIQUE = ['#4477AA', '#EE6677', '#228833', '#CCBB44', '#66CCEE', '#AA3377', '#332288', '#999933', '#882255'];   // ds-permis : palette de données Tol (vive puis sourde)
const TIRETS_GRAPHIQUE = ['', '10 5', '3 4', '14 4 3 4'];
const TYPES_GRAPHIQUE = { bar: 'barres', line: 'lignes', area: 'aires', scatter: 'nuage de points', pie: 'camembert', donut: 'anneau', kaplan_meier: 'Kaplan-Meier' };
function valeurGraphique(col, raw){
  const ti = typeInfo(col.type);
  if(ti.type === 'Ref') return raw ? (refDisplay(col, raw) || '#' + raw) : '';
  if(ti.type === 'RefList') return refListDisplay(col, raw).join(', ');
  if(ti.type === 'Date' || ti.type === 'DateTime'){
    if(typeof raw !== 'number') return raw == null ? '' : String(raw);
    const d = new Date(raw * 1000);
    return ti.type === 'Date' ? d.toISOString().slice(0, 10) : d.toISOString().slice(0, 16).replace('T', ' ');
  }
  if(ti.type === 'ChoiceList' && typeof raw === 'string' && raw.startsWith('[')){
    try{ return JSON.parse(raw).join(', '); }catch(e){}
  }
  if(ti.type === 'Bool') return raw ? 'vrai' : 'faux';
  return raw == null ? '' : raw;
}
function estNumerique(col){ return ['Numeric', 'Int'].includes(typeInfo(col.type).type); }
function nombre(v){ const n = typeof v === 'number' ? v : Number(v); return Number.isFinite(n) ? n : null; }
function graduations(min, max, n){
  if(min === max){ min -= 1; max += 1; }
  const brut = (max - min) / Math.max(1, n);
  const p = Math.pow(10, Math.floor(Math.log10(brut)));
  const pas = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= brut) || brut;
  const debut = Math.floor(min / pas) * pas, fin = Math.ceil(max / pas) * pas;
  const out = [];
  for(let v = debut; v <= fin + pas / 2; v += pas) out.push(Number(v.toPrecision(12)));
  return out;
}
function nombreCourt(v){
  const a = Math.abs(v);
  if(a >= 1e9) return (v / 1e9).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' G';
  if(a >= 1e6) return (v / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' M';
  if(a >= 1e4) return (v / 1e3).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' k';
  return v.toLocaleString('fr-FR', { maximumFractionDigits: 2, useGrouping: false });
}
/* series : [{ nom, x: [...], y: [...] }] ; etiquettes (scatter) */
function donneesGraphique(section, rows, options, type){
  const champs = section.fields.filter(f => f.col);
  const multi = !!options.multiseries;
  const debutY = multi ? 2 : 1;
  const valeurs = f => rows.map(r => valeurGraphique(f.col, r[f.col.colId]));
  if(champs.length < debutY + 1) return { erreur: `il faut au moins ${debutY + 1} champs visibles (${champs.length} ici)` };
  const ys = champs.slice(debutY).filter(f => estNumerique(f.col) || ['Any', 'Formula'].includes(typeInfo(f.col.type).type) || !['Text', 'Choice', 'ChoiceList', 'Ref', 'RefList', 'Bool', 'Date', 'DateTime'].includes(typeInfo(f.col.type).type));
  if(!ys.length) return { erreur: 'aucune série numérique parmi les champs visibles' };
  const series = [];
  if(!multi){
    const x = valeurs(champs[0]);
    ys.forEach(f => series.push({ nom: f.col.label, x, y: rows.map(r => nombre(r[f.col.colId])) }));
    return { series, axeX: champs[0].col.label, axeY: ys.length === 1 ? ys[0].col.label : '', xNumerique: typeInfo(champs[0].col.type).type === 'Numeric' };
  }
  const groupes = new Map();
  const g = valeurs(champs[0]), x = valeurs(champs[1]);
  rows.forEach((r, i) => {
    const k = String(g[i]);
    if(!groupes.has(k)) groupes.set(k, []);
    groupes.get(k).push(i);
  });
  const cles = [...groupes.keys()].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
  cles.forEach(k => {
    const idx = groupes.get(k);
    ys.forEach(f => series.push({ nom: ys.length > 1 ? `${k} · ${f.col.label}` : k, x: idx.map(i => x[i]), y: idx.map(i => nombre(rows[i][f.col.colId])) }));
  });
  return { series, axeX: champs[1].col.label, axeY: ys.length === 1 ? ys[0].col.label : '', xNumerique: typeInfo(champs[1].col.type).type === 'Numeric' };
}
function buildChart(section, rows){
  const NS = 'http://www.w3.org/2000/svg';
  const el = (nom, attrs, parent, texteEl) => {
    const e = document.createElementNS(NS, nom);
    Object.entries(attrs || {}).forEach(([k, v]) => e.setAttribute(k, v));
    if(texteEl != null) e.textContent = texteEl;
    if(parent) parent.appendChild(e);
    return e;
  };
  const bulle = (e, t) => el('title', {}, e, t);
  const wrap = document.createElement('div');
  wrap.className = 'graphique';
  let options = {};
  try{ options = JSON.parse(section.options || '{}') || {}; }catch(e){}
  const type = section.chartType || 'bar';
  const signaler = t => { const b = document.createElement('div'); b.className = 'banner'; b.textContent = t; wrap.appendChild(b); wrap.appendChild(buildGrid(section, rows)); return wrap; };
  if(type === 'kaplan_meier') return signaler('Graphique Kaplan-Meier : pas encore redessiné par le lecteur. Données de la section ci-dessous.');
  if(!TYPES_GRAPHIQUE[type]) return signaler(`Graphique de type « ${type} » inconnu du lecteur. Données de la section ci-dessous.`);
  const d = donneesGraphique(section, rows, options, type);
  if(d.erreur) return signaler(`Graphique (${TYPES_GRAPHIQUE[type]}) non dessiné : ${d.erreur}. Données de la section ci-dessous.`);
  const L = 820, H = 380;
  const svg = el('svg', { viewBox: `0 0 ${L} ${H}`, role: 'img', 'aria-label': `Graphique ${TYPES_GRAPHIQUE[type]} : ${section.title || section.tableId}` });
    wrap.appendChild(svg);
  const legende = document.createElement('div');
  legende.className = 'graphique-legende';
  const couleur = i => COULEURS_GRAPHIQUE[i % COULEURS_GRAPHIQUE.length];
  const ajouterLegende = (noms) => noms.forEach((n, i) => {
    const s = document.createElement('span');
    let c;
    if(type === 'line' || type === 'area'){
      c = el('svg', { viewBox: '0 0 32 10', 'aria-hidden': 'true' });
      el('line', { x1: 0, x2: 32, y1: 5, y2: 5, class: 'g-filet' }, c);
      el('line', { x1: 0, x2: 32, y1: 5, y2: 5, stroke: couleur(i), 'stroke-width': 2.5, 'stroke-dasharray': TIRETS_GRAPHIQUE[i % TIRETS_GRAPHIQUE.length] }, c);
    } else { c = document.createElement('i'); c.style.background = couleur(i); }
    s.append(c, document.createTextNode(String(n)));
    legende.appendChild(s);
  });

  if(type === 'pie' || type === 'donut'){
    const s0 = d.series[0];
    const parts = s0.x.map((lab, i) => ({ lab: String(lab), v: Math.max(0, s0.y[i] || 0) })).filter(p => p.v > 0);
    const total = parts.reduce((a, p) => a + p.v, 0);
    if(!total) return signaler('Graphique sans valeur positive à représenter.');
    const cx = L / 2, cy = H / 2, R = H / 2 - 20, r = type === 'donut' ? R * (options.donutHoleSize ?? 0.75) : 0;
    let a0 = -Math.PI / 2;
    parts.forEach((p, i) => {
      const a1 = a0 + 2 * Math.PI * p.v / total;
      const grand = a1 - a0 > Math.PI ? 1 : 0;
      const pt = (rr, a) => `${cx + rr * Math.cos(a)} ${cy + rr * Math.sin(a)}`;
      const dPath = parts.length === 1
        ? `M ${pt(R, 0)} A ${R} ${R} 0 1 1 ${pt(R, Math.PI)} A ${R} ${R} 0 1 1 ${pt(R, 0)}` + (r ? ` M ${pt(r, 0)} A ${r} ${r} 0 1 0 ${pt(r, Math.PI)} A ${r} ${r} 0 1 0 ${pt(r, 0)}` : '')
        : r ? `M ${pt(R, a0)} A ${R} ${R} 0 ${grand} 1 ${pt(R, a1)} L ${pt(r, a1)} A ${r} ${r} 0 ${grand} 0 ${pt(r, a0)} Z`
            : `M ${cx} ${cy} L ${pt(R, a0)} A ${R} ${R} 0 ${grand} 1 ${pt(R, a1)} Z`;
      bulle(el('path', { d: dPath, fill: couleur(i), class: 'g-contour', 'fill-rule': 'evenodd' }, svg),
        `${p.lab} : ${nombreCourt(p.v)} (${(100 * p.v / total).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %)`);
      const am = (a0 + a1) / 2, rm = r ? (R + r) / 2 : R * 0.65;
      if(p.v / total > 0.04) el('text', { x: cx + rm * Math.cos(am), y: cy + rm * Math.sin(am), 'text-anchor': 'middle', 'dominant-baseline': 'middle', class: 'g-part' }, svg,
        (100 * p.v / total).toLocaleString('fr-FR', { maximumFractionDigits: 0 }) + ' %');
      a0 = a1;
    });
    if(type === 'donut') el('text', { x: cx, y: cy, 'text-anchor': 'middle', 'dominant-baseline': 'middle', class: 'g-total' }, svg, nombreCourt(total));
    ajouterLegende(parts.map(p => p.lab));
    wrap.appendChild(legende);
    return wrap;
  }

  const horizontal = type === 'bar' && options.orientation === 'h';
  const m = { g: horizontal ? 130 : 64, d: 16, h: 14, b: horizontal ? 40 : 70 };
  const W = L - m.g - m.d, HH = H - m.h - m.b;
  let series = d.series;
  let etiquettes = null;
  if(type === 'scatter'){
    // premier champ : etiquettes ; X = premiere serie, Y = les suivantes
    if(series.length < 2) return signaler('Nuage de points : il faut un champ X et au moins un champ Y numériques après les étiquettes.');
    etiquettes = series[0].x;
    const x = series[0].y;
    series = series.slice(1).map(s => ({ ...s, x }));
  }
  const xNum = type === 'scatter' || (d.xNumerique && type !== 'bar');
  const categories = xNum ? null : [...new Set(series.flatMap(s => s.x.map(String)))];
  const empile = !!options.stacked && (type === 'bar' || type === 'area');
  // domaine Y
  let yMin = 0, yMax = 0;
  if(empile){
    categories.forEach(c => {
      let pos = 0, neg = 0;
      series.forEach(s => s.x.forEach((x, i) => { if(String(x) === c && s.y[i] != null){ if(s.y[i] >= 0) pos += s.y[i]; else neg += s.y[i]; } }));
      yMax = Math.max(yMax, pos); yMin = Math.min(yMin, neg);
    });
  } else {
    series.forEach(s => s.y.forEach(v => { if(v != null){ yMax = Math.max(yMax, v); yMin = Math.min(yMin, v); } }));
    if(type === 'scatter' || type === 'line'){
      const tous = series.flatMap(s => s.y).filter(v => v != null);
      if(tous.length){ yMin = Math.min(...tous); yMax = Math.max(...tous); }
    }
  }
  const gy = graduations(yMin, yMax, 5);
  const y0 = gy[0], y1 = gy[gy.length - 1];
  const inverse = !!options.invertYAxis;
  const echelleV = v => (horizontal ? W : HH) * (inverse ? (v - y0) / (y1 - y0) : 1 - (v - y0) / (y1 - y0));
  let echelleX, gx = null;
  if(xNum){
    const xs = series.flatMap(s => s.x.map(nombre)).filter(v => v != null);
    gx = graduations(Math.min(...xs), Math.max(...xs), 6);
    echelleX = v => W * (nombre(v) - gx[0]) / (gx[gx.length - 1] - gx[0]);
  } else {
    const n = categories.length, pas = (horizontal ? HH : W) / Math.max(1, n);
    echelleX = v => pas * (categories.indexOf(String(v)) + 0.5);
    echelleX.pas = pas;
  }
  const g = el('g', { transform: `translate(${m.g},${m.h})` }, svg);
  // grille et axe des valeurs
  gy.forEach(v => {
    const p = echelleV(v);
    if(horizontal){
      const px = W - p;
      el('line', { x1: px, x2: px, y1: 0, y2: HH, class: 'g-grille' }, g);
      el('text', { x: px, y: HH + 14, 'text-anchor': 'middle' }, g, nombreCourt(v));
    } else {
      el('line', { x1: 0, x2: W, y1: p, y2: p, class: 'g-grille' }, g);
      el('text', { x: -6, y: p, 'text-anchor': 'end', 'dominant-baseline': 'middle' }, g, nombreCourt(v));
    }
  });
  // axe des categories / X
  const tronquer = t => { t = String(t); return t.length > 18 ? t.slice(0, 17) + '…' : t; };
  if(xNum){
    gx.forEach(v => {
      const p = echelleX(v);
      el('line', { x1: p, x2: p, y1: 0, y2: HH, class: 'g-grille' }, g);
      el('text', { x: p, y: HH + 14, 'text-anchor': 'middle' }, g, nombreCourt(v));
    });
  } else {
    const n = categories.length, saut = Math.ceil(n / (horizontal ? 18 : 24));
    categories.forEach((c, i) => {
      if(i % saut) return;
      const p = echelleX(c);
      if(horizontal) el('text', { x: -6, y: p, 'text-anchor': 'end', 'dominant-baseline': 'middle' }, g, tronquer(c));
      else el('text', { x: p, y: HH + 12, 'text-anchor': n > 8 ? 'end' : 'middle', transform: n > 8 ? `rotate(-35 ${p} ${HH + 12})` : '' }, g, tronquer(c));
    });
  }
  if(d.axeY && !horizontal) el('text', { x: -m.g + 12, y: HH / 2, transform: `rotate(-90 ${-m.g + 12} ${HH / 2})`, 'text-anchor': 'middle', class: 'g-titre' }, g, d.axeY);
  // traces
  const base = echelleV(Math.max(y0, Math.min(0, y1)));
  if(type === 'bar'){
    const pas = echelleX.pas, nS = series.length;
    const largeur = empile ? pas * 0.7 : pas * 0.8 / nS;
    const cumulPos = new Map(), cumulNeg = new Map();
    series.forEach((s, k) => s.x.forEach((x, i) => {
      const v = s.y[i];
      if(v == null) return;
      const c = String(x);
      let a = 0;
      if(empile){ const m2 = v >= 0 ? cumulPos : cumulNeg; a = m2.get(c) || 0; m2.set(c, a + v); }
      const p0 = echelleV(a), p1 = echelleV(a + v);
      const centre = echelleX(c) + (empile ? 0 : (k - (nS - 1) / 2) * largeur);
      const r = horizontal
        ? { x: W - Math.max(p0, p1), y: centre - largeur / 2, width: Math.abs(p1 - p0), height: largeur }
        : { x: centre - largeur / 2, y: Math.min(p0, p1), width: largeur, height: Math.abs(p1 - p0) };
      bulle(el('rect', { ...r, fill: couleur(k), class: 'g-contour' }, g), `${s.nom} — ${x} : ${nombreCourt(v)}`);
    }));
  } else {
    const cumul = new Map();
    series.forEach((s, k) => {
      const pts = s.x.map((x, i) => ({ x, v: s.y[i] })).filter(p => xNum ? nombre(p.x) != null : true);
      if(xNum && type !== 'scatter') pts.sort((a, b) => nombre(a.x) - nombre(b.x));
      const coords = pts.map(p => {
        if(p.v == null) return null;
        let v = p.v;
        if(empile){ const c = String(p.x); const a = cumul.get(c) || 0; v = a + p.v; cumul.set(c, v); }
        return [echelleX(p.x), echelleV(v)];
      });
      if(type === 'scatter'){
        coords.forEach((c, i) => {
          if(!c) return;
          bulle(el('circle', { cx: c[0], cy: c[1], r: 5, fill: couleur(k), class: 'g-contour' }, g),
            `${etiquettes ? etiquettes[i] + ' — ' : ''}${pts[i].x} ; ${nombreCourt(pts[i].v)}`);
        });
        return;
      }
      // coupe aux trous, sauf lineConnectGaps
      const morceaux = [[]];
      coords.forEach(c => { if(c) morceaux[morceaux.length - 1].push(c); else if(!options.lineConnectGaps) morceaux.push([]); });
      morceaux.filter(mc => mc.length).forEach(mc => {
        const ligne = mc.map((c, i) => (i ? 'L' : 'M') + c[0] + ' ' + c[1]).join(' ');
        if(type === 'area') el('path', { d: ligne + ` L ${mc[mc.length - 1][0]} ${base} L ${mc[0][0]} ${base} Z`, fill: couleur(k), 'fill-opacity': 0.25, stroke: 'none' }, g);
        el('path', { d: ligne, class: 'g-filet' }, g);
        el('path', { d: ligne, fill: 'none', stroke: couleur(k), 'stroke-width': 2.5, 'stroke-dasharray': TIRETS_GRAPHIQUE[k % TIRETS_GRAPHIQUE.length] }, g);
      });
      coords.forEach((c, i) => { if(c) bulle(el('circle', { cx: c[0], cy: c[1], r: 4, fill: couleur(k), class: 'g-contour' }, g), `${s.nom} — ${pts[i].x} : ${nombreCourt(pts[i].v)}`); });
    });
  }
  el('line', { x1: horizontal ? W - base : 0, x2: horizontal ? W - base : W, y1: horizontal ? 0 : base, y2: horizontal ? HH : base, class: 'g-axe' }, g);
  if(d.axeX) el('text', { x: horizontal ? -m.g + 4 : W / 2, y: horizontal ? -4 : HH + m.b - 6, 'text-anchor': horizontal ? 'start' : 'middle', class: 'g-titre' }, g, d.axeX);
  if(series.length > 1 || options.multiseries) ajouterLegende(series.map(s => s.nom));
  wrap.appendChild(legende);
  return wrap;
}

/* =========================================================================
   Liste de fiches (sections « detail ») : toutes les lignes en fiches,
   comme la « Card List » de Grist ; un clic choisit la ligne (liens).
   ========================================================================= */
function buildCardList(section, rows){
  const wrap = document.createElement('div');
  wrap.className = 'liste-fiches';
  const max = 200;
  rows.slice(0, max).forEach(r => {
    const card = document.createElement('div');
    card.className = 'card clickable' + (section.selectedRowId === r.id ? ' selected' : '');
    section.fields.forEach(f => {
      const { html } = formatCell(f.col, r[f.col.colId]);
      const row = document.createElement('div');
      row.className = 'field-row';
      row.innerHTML = `<div class="field-label">${escapeHtml(f.col.label)}</div><div class="field-value">${html || '—'}</div>`;
      card.appendChild(row);
    });
    card.addEventListener('click', () => selectionner(section, r.id));
    wrap.appendChild(card);
  });
  if(rows.length > max){
    const n = document.createElement('div');
    n.className = 'no-rows';
    n.textContent = `${max} fiches affichées sur ${rows.length} ; toutes les lignes sont dans Données.`;
    wrap.appendChild(n);
  }
  return wrap;
}

/* =========================================================================
   Formulaires (sections « form »)
   Mise en page lue dans layoutSpec (FormView.ts) : Layout > Paragraph,
   Section, Columns, Field (leaf = id du champ), Separator, Submit ; textes
   submitText / successText. Par champ (widgetOptions) : question,
   formRequired, formTextFormat (multiline), formSelectFormat (radio),
   formToggleFormat, formOptionsSortOrder. Sans mise en page : tous les
   champs, puis Envoyer. L'envoi ajoute une ligne a la table, en memoire
   (« Enregistrer .grist » la garde) ; il n'y a pas de serveur pour publier
   le formulaire. Les pieces jointes ne sont pas prises.
   ========================================================================= */
function buildForm(section){
  const wrap = document.createElement('div');
  wrap.className = 'formulaire-grist';
  let spec = null;
  try{ spec = JSON.parse(section.layoutSpec || 'null'); }catch(e){}
  const champsParId = new Map(section.fields.filter(f => f.id != null).map(f => [f.id, f]));
  if(!spec || spec.type !== 'Layout'){
    spec = { type: 'Layout', children: [
      { type: 'Section', children: section.fields.map(f => ({ type: 'Field', leaf: f.id })) },
      { type: 'Submit' },
    ] };
  }
  const form = document.createElement('form');
  form.noValidate = false;
  const lecteurs = [];
  const opts = f => { try{ return JSON.parse(f.widgetOptions || '{}') || {}; }catch(e){ return {}; } };
  const optsCol = c => { try{ return JSON.parse(c.widgetOptions || '{}') || {}; }catch(e){ return {}; } };
  function champ(f){
    const col = f.col;
    const o = opts(f), oc = optsCol(col);
    const ti = typeInfo(col.type);
    const bloc = document.createElement('div');
    bloc.className = 'form-champ';
    const lab = document.createElement('label');
    lab.className = 'form-question';
    lab.textContent = o.question || col.label || col.colId;
    const requis = !!o.formRequired;
    if(requis){ const e = document.createElement('span'); e.className = 'form-requis'; e.textContent = ' *'; lab.appendChild(e); }
    bloc.appendChild(lab);
    if(col.description){ const d = document.createElement('div'); d.className = 'form-description'; d.textContent = col.description; bloc.appendChild(d); }
    const id = 'f' + section.id + '_' + col.colId;
    lab.htmlFor = id;
    let entree, lire;
    const choixDe = liste => {
      const l = Array.isArray(liste) ? liste.slice() : [];
      if(o.formOptionsSortOrder === 'ascending') l.sort((a, b) => String(a).localeCompare(String(b), 'fr'));
      if(o.formOptionsSortOrder === 'descending') l.sort((a, b) => String(b).localeCompare(String(a), 'fr'));
      return l;
    };
    const selectOuRadio = (valeurs, libelles) => {
      if(o.formSelectFormat === 'radio'){
        entree = document.createElement('div');
        valeurs.forEach((v, i) => {
          const l = document.createElement('label'); l.className = 'form-option';
          const r = document.createElement('input'); r.type = 'radio'; r.name = id; r.value = String(i); if(requis) r.required = true;
          l.append(r, document.createTextNode(' ' + libelles[i]));
          entree.appendChild(l);
        });
        lire = () => { const c = entree.querySelector('input:checked'); return c ? valeurs[Number(c.value)] : null; };
      } else {
        entree = document.createElement('select'); entree.id = id; if(requis) entree.required = true;
        entree.appendChild(new Option('Choisir…', ''));
        valeurs.forEach((v, i) => entree.appendChild(new Option(libelles[i], String(i))));
        lire = () => entree.value === '' ? null : valeurs[Number(entree.value)];
      }
    };
    switch(ti.type){
      case 'Bool':
        entree = document.createElement('input'); entree.type = 'checkbox'; entree.id = id;
        if(o.formToggleFormat !== 'checkbox') entree.className = 'form-interrupteur';
        lire = () => entree.checked;
        break;
      case 'Int': case 'Numeric':
        entree = document.createElement('input'); entree.type = 'number'; entree.id = id; entree.step = ti.type === 'Int' ? '1' : 'any';
        lire = () => entree.value === '' ? null : Number(entree.value);
        break;
      case 'Date':
        entree = document.createElement('input'); entree.type = 'date'; entree.id = id;
        lire = () => entree.value ? Date.parse(entree.value + 'T00:00:00Z') / 1000 : null;
        break;
      case 'DateTime':
        entree = document.createElement('input'); entree.type = 'datetime-local'; entree.id = id;
        lire = () => entree.value ? Date.parse(entree.value) / 1000 : null;
        break;
      case 'Choice': {
        const c = choixDe(oc.choices);
        selectOuRadio(c, c);
        break;
      }
      case 'ChoiceList': {
        const c = choixDe(oc.choices);
        entree = document.createElement('div');
        c.forEach(v => {
          const l = document.createElement('label'); l.className = 'form-option';
          const b = document.createElement('input'); b.type = 'checkbox'; b.value = v;
          l.append(b, document.createTextNode(' ' + v));
          entree.appendChild(l);
        });
        lire = () => { const v = [...entree.querySelectorAll('input:checked')].map(b => b.value); return v.length ? ['L', ...v] : null; };
        break;
      }
      case 'Ref': {
        const cible = ti.arg;
        const vis = col.visibleCol ? colByRef[col.visibleCol] : null;
        let lignes = [];
        try{ lignes = lireLignes(cible); }catch(e){}
        const libelle = r => vis ? String(valeurGraphique(vis, r[vis.colId]) ?? r.id) : '#' + r.id;
        lignes.sort((a, b) => libelle(a).localeCompare(libelle(b), 'fr', { numeric: true }));
        selectOuRadio(lignes.map(r => r.id), lignes.map(libelle));
        break;
      }
      case 'Attachments':
        entree = document.createElement('div'); entree.className = 'form-description';
        entree.textContent = 'Pièces jointes : non prises par le lecteur.';
        lire = () => null;
        break;
      default:
        if(o.formTextFormat === 'multiline'){ entree = document.createElement('textarea'); entree.rows = 3; }
        else { entree = document.createElement('input'); entree.type = 'text'; }
        entree.id = id;
        lire = () => entree.value === '' ? null : entree.value;
    }
    if(requis && entree.tagName !== 'DIV' && entree.type !== 'checkbox') entree.required = true;
    bloc.appendChild(entree);
    lecteurs.push({ col, lire, requis, bloc });
    return bloc;
  }
  function boite(b, parent){
    if(!b || typeof b !== 'object') return;
    switch(b.type){
      case 'Layout': (b.children || []).forEach(c => boite(c, parent)); break;
      case 'Paragraph': {
        const p = document.createElement('div');
        p.className = 'form-paragraphe';
        if(b.alignment) p.style.textAlign = b.alignment;
        // Markdown : titres « # » et paragraphes, en texte (rien d'interprete en HTML)
        String(b.text || '').split(/\n{2,}/).forEach(bloc => {
          const m = /^(#{1,4})\s+(.*)$/s.exec(bloc.trim());
          const e = document.createElement(m ? 'h' + Math.min(4, m[1].length + 1) : 'p');
          e.textContent = (m ? m[2] : bloc).replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1');
          p.appendChild(e);
        });
        parent.appendChild(p);
        break;
      }
      case 'Section': {
        const s = document.createElement('fieldset'); s.className = 'form-section';
        (b.children || []).forEach(c => boite(c, s));
        parent.appendChild(s);
        break;
      }
      case 'Columns': {
        const s = document.createElement('div'); s.className = 'form-colonnes';
        (b.children || []).forEach(c => { const d = document.createElement('div'); boite(c, d); s.appendChild(d); });
        parent.appendChild(s);
        break;
      }
      case 'Separator': parent.appendChild(document.createElement('hr')); break;
      case 'Field': {
        const f = champsParId.get(Number(b.leaf));
        if(f && f.col) parent.appendChild(champ(f));
        break;
      }
      case 'Submit': {
        const bt = document.createElement('button'); bt.type = 'submit'; bt.className = 'btn primary';
        bt.textContent = spec.submitText || 'Envoyer';
        parent.appendChild(bt);
        break;
      }
    }
  }
  boite(spec, form);
  if(!form.querySelector('button[type=submit]')){
    const bt = document.createElement('button'); bt.type = 'submit'; bt.className = 'btn primary'; bt.textContent = spec.submitText || 'Envoyer';
    form.appendChild(bt);
  }
  const avis = document.createElement('div');
  avis.className = 'banner';
  avis.style.display = 'none';
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    const manque = lecteurs.filter(l => l.requis && (l.lire() == null || l.lire() === false));
    if(manque.length){
      avis.className = 'banner error-banner'; avis.style.display = 'block';
      avis.textContent = 'Champs obligatoires à remplir : ' + manque.map(l => l.col.label).join(', ') + '.';
      return;
    }
    const champs = {};
    lecteurs.forEach(l => { const v = l.lire(); if(v !== null && v !== undefined) champs[l.col.colId] = v; });
    Promise.resolve().then(() => appliquerActions([['AddRecord', section.tableId, null, champs]])).then(r => {
      avis.className = 'banner'; avis.style.display = 'block';
      avis.textContent = (spec.successText || 'Merci ! Votre réponse a été enregistrée.') +
        ` (ligne ${r.retValues[0]} ajoutée à ${section.tableId}, ${Donnees === SourceMemoire ? 'en mémoire : « Enregistrer .grist » la garde' : 'par ' + Donnees.nom}.)`;
      form.reset();
      rafraichirApresEcriture();
    }, e => {
      avis.className = 'banner error-banner'; avis.style.display = 'block';
      avis.textContent = 'Envoi refusé : ' + e.message;
    });
  });
  wrap.append(form, avis);
  return wrap;
}

function exportCsv(section, rows){
  const esc = v => { const s = v===null||v===undefined?'':String(v); return /[",\n]/.test(s) ? '"'+s.replace(/"/g,'""')+'"' : s; };
  const header = section.fields.map(f => esc(f.col.label)).join(',');
  const lines = rows.map(r => section.fields.map(f => {
    const raw = r[f.col.colId]; const t = f.col.type || '';
    let val = raw;
    if(t.startsWith('RefList:')) val = refListDisplay(f.col, raw).join('; ');
    else if(t.startsWith('Ref:')) val = raw ? refDisplay(f.col, raw) : '';
    else if(t === 'ChoiceList') val = listeChoix(raw).join('; ');
    return esc(val);
  }).join(','));
  const csv = '\uFEFF' + [header, ...lines].join('\n');
  telecharger(new Blob([csv], { type:'text/csv;charset=utf-8' }), (section.tableId || 'export') + '.csv');
}

/* la page affichée au démarrage d'une app */
function __vueItem(){
  const items = [...document.querySelectorAll('#viewList .view-item, .view-item')];
  const C = window.COQUE_CFG || {};
  return items.find(n => (n.textContent||'').includes(C.vuePrincipale || '')) || null;
}
/* =========================================================================
