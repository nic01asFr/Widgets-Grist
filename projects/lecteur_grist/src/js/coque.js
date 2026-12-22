   Coque — composant standard « Données et paramètres » injecté dans une app .grist.
   Le contenu (le widget de l'app) occupe toute la page. Un seul bouton discret
   ouvre la page des tables, du schéma et des paramètres du document (comme dans
   Grist) ; un bouton Retour ramène à l'app. window.COQUE_CFG = { titre, couleur, accent, vuePrincipale }.
   ========================================================================= */
const Coque = (() => {
  const CFG = Object.assign({ titre: 'Application', couleur: '#3E5DE7', accent: '#C83F49' }, window.COQUE_CFG || {});
  let bouton, barre, derniere = null, installee = false, avise = false, railOk = false, instantane = null, cadre = null, clicEnAttente = null;
  const $ = (t, a, ...k) => { const e = document.createElement(t); Object.entries(a || {}).forEach(([n, v]) => n === 'class' ? e.className = v : n.startsWith('on') ? e.addEventListener(n.slice(2), v) : e.setAttribute(n, v)); k.flat().forEach(x => e.append(x)); return e; };
  const heure = () => new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const CSS = `
  body.coque-on.coque-vue-app .section-block{ border:0 !important; margin:0 !important; }
  body.coque-on.coque-vue-app .section-content > div{ padding:0 !important; }
  body.coque-on.coque-vue-app .section-content iframe{ border:0 !important; border-radius:0 !important; }
  body.coque-on #hero, body.coque-on #sidebar, body.coque-on #mainHeader{ display:none !important; }
  body.coque-on.coque-vue-app .section-head, body.coque-on.coque-vue-app .banner:not(.error-banner){ display:none !important; }
  #coqueBtn{ position:fixed; top:8px; right:22px; z-index:50; min-height:44px; padding:0 16px; display:flex; align-items:center; gap:8px; border:1px solid var(--kit-bord-champ); border-radius:var(--rayon-pastille);
    background:var(--kit-surface); color:var(--kit-accent); font:700 var(--fs-1) var(--ff-texte); cursor:pointer; box-shadow:0 1px 4px var(--kit-ombre); }
  #coqueBtn:hover, #coqueBtn:focus-visible{ background:var(--kit-accent-fond); border-color:var(--kit-accent); }
  #coqueBtn i{ width:10px; height:10px; border-radius:50%; background:var(--kit-ok); } #coqueBtn.mod i{ border-radius:0; background:var(--kit-attention); }
  #coqueBtn.calc i{ background:var(--kit-info); animation:cq 1s infinite alternate; } #coqueBtn.err i{ background:var(--kit-alerte); clip-path:polygon(50% 0,100% 100%,0 100%); border-radius:0; }
  @keyframes cq{ from{opacity:.25} to{opacity:1} }
  body.coque-donnees #coqueBtn{ display:none !important; }
  #coqueBarre{ flex-shrink:0; display:none; align-items:center; gap:8px; padding:8px 16px; background:var(--kit-surface); color:var(--kit-texte); border-bottom:1px solid var(--kit-bord); font:var(--fs-1) var(--ff-texte); flex-wrap:wrap; }
  body.coque-donnees #coqueBarre{ display:flex; }
  #coqueBarre > span:not(.sp):not(.et){ font:700 var(--fs-3) var(--ff-titre); }
  #coqueBarre .sp{ flex:1; } #coqueBarre .et{ color:var(--kit-texte-2); } #coqueBarre label{ display:flex; align-items:center; gap:4px; cursor:pointer; min-height:44px; color:var(--kit-texte-2); }
  body.coque-donnees #app #main{ background:var(--kit-surface); }
  body.coque-cadre #coqueCadre{ position:fixed; inset:0; width:100%; height:100%; border:0; z-index:1; }
  body.coque-cadre #coqueBarre{ position:fixed; left:var(--cq-l,0px); top:var(--cq-t,0px); width:var(--cq-w,100%); box-sizing:border-box; z-index:3; }
  body.coque-cadre #app{ position:fixed; left:var(--cq-l,0px); top:calc(var(--cq-t,0px) + var(--cq-b,46px)); width:var(--cq-w,100%); height:calc(var(--cq-h,100vh) - var(--cq-b,46px)); z-index:3; box-sizing:border-box; }
  body.coque-cadre #coqueBtn{ display:none !important; }
  `;
  function nomCibles(){ const c = []; if(window.__htmlHandle) c.push('HTML'); if(typeof gristHandle !== 'undefined' && gristHandle) c.push(gristHandle.name); return c; }
  function texteEtat(){
    const e = (typeof Moteur !== 'undefined' && Moteur.etat) || {}; const cibles = nomCibles(); const modif = typeof docModifie !== 'undefined' && docModifie;
    if(e.phase === 'erreur') return ['err', e.texte];
    if(modif && !cibles.length) return ['mod', 'Modifications non enregistrées'];
    if(modif) return ['mod', 'Enregistrement…'];
    if(e.phase === 'calcul') return ['calc', 'Calcul des formules…'];
    if(derniere) return ['', 'Enregistré à ' + derniere.heure + ' (' + derniere.cibles + ')'];
    return ['', cibles.length ? 'Enregistrement automatique actif (' + cibles.join(' + ') + ')' : 'Document à jour'];
  }
  function majEtat(){
    if(!bouton) return;
    const [cls, txt] = texteEtat();
    bouton.className = cls; bouton.title = 'Données et paramètres — ' + txt;
    const et = barre && barre.querySelector('.et'); if(et) et.textContent = txt;
    const a = barre && barre.querySelector('#coqueAuto'); if(a && window.Auto) a.checked = !!Auto.actif;
    const h = barre && barre.querySelector('#coqueHtml'); if(h) h.textContent = window.__htmlHandle ? 'Fichier HTML : auto ✓' : 'Auto-enregistrer dans ce HTML';
    const g = barre && barre.querySelector('#coqueGrist'); if(g) g.textContent = (typeof gristHandle !== 'undefined' && gristHandle) ? '.grist : ' + gristHandle.name : 'Enregistrer dans un .grist';
  }

  function poserRect(r){
    const s = document.documentElement.style; if(!r) return;
    s.setProperty('--cq-l', r[0] + 'px'); s.setProperty('--cq-t', r[1] + 'px'); s.setProperty('--cq-w', r[2] + 'px'); s.setProperty('--cq-h', r[3] + 'px');
    const b = document.getElementById('coqueBarre'); if(b) s.setProperty('--cq-b', Math.max(40, b.offsetHeight) + 'px');
  }
  const SCRIPT_CADRE = "(function(){var v=document.getElementById('s2e-vue');function rect(){if(!v)return;var r=v.getBoundingClientRect();parent.postMessage({coqueCadreRect:[r.left,r.top,r.width,r.height]},'*');}"
    + "document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-ci]');if(!b)return;e.preventDefault();e.stopPropagation();if(b.classList.contains('coque-rail-btn'))return;"
    + "if(b.classList.contains('repli')){var n=document.querySelector('nav.s2e-rail');if(n)n.classList.toggle('replie');setTimeout(rect,380);return;}"
    + "parent.postMessage({coqueCadreClic:+b.getAttribute('data-ci')},'*');},true);addEventListener('resize',rect);if(window.ResizeObserver&&v)new ResizeObserver(rect).observe(v);rect();setTimeout(rect,400);})();";
  function monterCadre(){
    if(!instantane || cadre) return false;
    const S = instantane, f = document.createElement('iframe'); f.id = 'coqueCadre'; f.setAttribute('sandbox', 'allow-scripts'); f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
    f.srcdoc = '<!doctype html><html lang="' + S.lang + '" class="' + S.hc + '" style="' + S.hs.replace(/"/g, '&quot;') + '"><head><meta charset="utf-8"><style>' + S.css + '</style><style>html,body{overflow:hidden}</style></head><body class="' + S.bc + '" style="' + S.bs.replace(/"/g, '&quot;') + '">' + S.html + '<script>' + SCRIPT_CADRE + '<\/script></body></html>';
    f.style.background = S.bg; document.body.append(f); cadre = f; document.body.classList.add('coque-cadre');
    document.documentElement.style.setProperty('--cq-fond', S.bg); return true;
  }
  function demonterCadre(){
    document.body.classList.remove('coque-cadre'); if(cadre){ cadre.remove(); cadre = null; }
    ['--cq-l', '--cq-t', '--cq-w', '--cq-h', '--cq-b'].forEach(k => document.documentElement.style.removeProperty(k));
  }
  function ouvrirDonnees(){
    document.body.classList.add('coque-donnees'); document.body.classList.remove('coque-vue-app');
    monterCadre();
    document.getElementById('navData').click(); majEtat(); setTimeout(() => poserRect(null), 0); try{ ThemeDoc.etiquette(); }catch(_){}
  }
  function retour(){
    demonterCadre(); document.body.classList.remove('coque-donnees'); document.body.classList.add('coque-vue-app');
    const it = (typeof __vueItem === 'function' ? __vueItem() : null) || [...document.querySelectorAll('#viewList .view-item')].find(n => n.textContent.includes(CFG.vuePrincipale)) || document.querySelector('#viewList .view-item');
    if(it) it.click(); majEtat();
  }
  function installer(){
    if(installee) return; installee = true;
    document.head.append($('style', { id: 'coqueStyle' }, CSS));
    document.body.classList.add('coque-on', 'coque-vue-app');
    bouton = $('button', { id: 'coqueBtn', 'aria-label': 'Données et paramètres', onclick: ouvrirDonnees }, $('i'), 'Données');
    const auto = $('input', { type: 'checkbox', id: 'coqueAuto' }); auto.checked = true;
    auto.addEventListener('change', () => { Auto.actif = auto.checked; if(Auto.actif) planifierAuto(); });
    barre = $('div', { id: 'coqueBarre' },
      $('button', { class: 'fr-btn fr-btn--tertiary fr-btn--sm', onclick: retour }, '← Retour à ' + CFG.titre),
      $('span', {}, 'Données et paramètres'), $('span', { class: 'sp' }), $('span', { class: 'et' }, ''),
      $('label', { for: 'coqueAuto' }, auto, 'Auto'),
      $('button', { class: 'fr-btn fr-btn--tertiary fr-btn--sm', id: 'coqueHtml', onclick: () => choisirHtml() }, 'Auto-enregistrer dans ce HTML'),
      $('button', { class: 'fr-btn fr-btn--tertiary fr-btn--sm', id: 'coqueGrist', onclick: () => saveGristFile().then(majEtat) }, 'Enregistrer dans un .grist'),
      $('button', { class: 'fr-btn fr-btn--tertiary fr-btn--sm', onclick: () => { const o = document.getElementById('openGrist'); if(o) o.click(); } }, 'Ouvrir un .grist…'));
    bouton.style.display = 'none'; document.body.prepend(barre); document.body.append(bouton);
    window.addEventListener('message', e => {
      const m = e.data || {};
      if(m.coqueDonnees){ if(m.snap) instantane = m.snap; ouvrirDonnees(); }
      if(m.coqueRail){ railOk = true; bouton.style.display = 'none'; if(clicEnAttente !== null && e.source){ const i = clicEnAttente; clicEnAttente = null; setTimeout(() => { try{ e.source.postMessage({ coqueClick: i }, '*'); }catch(_){} }, 600); } }
      if(m.coqueCadreRect) poserRect(m.coqueCadreRect);
      if(typeof m.coqueCadreClic === 'number'){ clicEnAttente = m.coqueCadreClic; retour(); }
    });
    setTimeout(() => { if(!railOk) bouton.style.display = 'flex'; }, 6000);
    const vl = document.getElementById('viewList'); if(vl) vl.addEventListener('click', () => { document.body.classList.add('coque-vue-app'); });
    if(typeof Moteur !== 'undefined') Moteur.surEtat = () => majEtat();
    majEtat();
  }
  return { installer, majEtat, ouvrirDonnees, retour,
    enregistre(cibles){ derniere = { heure: heure(), cibles }; majEtat(); },
    avertir(){ if(avise) return; avise = true; afficherToast('Modifications non enregistrées — Ctrl+S pour choisir où (HTML ou .grist), puis tout s’enregistre seul.'); },
    pret(){ const s = document.getElementById('coqueSplash'); if(s){ s.style.opacity = '0'; setTimeout(() => s.remove(), 300); } installer(); },
    erreurBoot(msg){ const s = document.getElementById('coqueSplash'); if(s) s.querySelector('.m').textContent = msg; },
  };
})();

const COQUE_RAIL = `(function(){
  var ICONE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="6" rx="8" ry="3"></ellipse><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6"></path><path d="M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"></path></svg>';
  function style(){
    if(document.getElementById('coque-rail-css')) return;
    var st = document.createElement('style'); st.id = 'coque-rail-css';
    st.textContent = 'nav.s2e-rail{overflow-x:hidden !important} nav.s2e-rail.replie{overflow-y:auto;scrollbar-width:none} nav.s2e-rail.replie::-webkit-scrollbar{display:none} nav.s2e-rail .coque-rail-btn{flex:0 0 auto}';
    (document.head || document.documentElement).appendChild(st);
  }
  function installer(){
    style();
    var nav = document.querySelector('nav.s2e-rail'); if(!nav) return;
    if(nav.querySelector('.coque-rail-btn')) return;
    var cible = nav.querySelector('.bas');
    if(!cible) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'coque-rail-btn';
    b.title = 'Données et tables du document'; b.setAttribute('aria-label', 'Données');
    b.innerHTML = ICONE + '<span class="lbl">Données</span>';
    b.addEventListener('click', function(e){ e.preventDefault(); e.stopPropagation(); try{ parent.postMessage({ coqueDonnees: true, snap: instantane() }, '*'); }catch(_){} });
    cible.insertBefore(b, cible.firstChild);
    try{ parent.postMessage({ coqueRail: true }, '*'); }catch(_){}
  }

  /* instantané visuel : l'hôte redessine la même barre et le même rail quand le widget est démonté (page Données) */
  var SEL = '.s2e-topbar button,.s2e-topbar [role=button],.s2e-topbar a,nav.s2e-rail button';
  function instantane(){
    try{
      var app = document.getElementById('app'), vue = document.getElementById('s2e-vue'); if(!app || !vue) return null;
      var cl = app.cloneNode(true), v = cl.querySelector('#s2e-vue'); if(v) v.innerHTML = '';
      [].slice.call(cl.querySelectorAll('script')).forEach(function(x){ x.remove(); });
      [].slice.call(cl.querySelectorAll(SEL)).forEach(function(b, i){ b.setAttribute('data-ci', i); });
      [].slice.call(cl.querySelectorAll('nav.s2e-rail button.on')).forEach(function(b){ b.classList.remove('on'); });
      var d = cl.querySelector('.coque-rail-btn'); if(d) d.classList.add('on');
      var css = [].slice.call(document.querySelectorAll('style')).map(function(x){ return x.textContent; }).join('\\n');
      var de = document.documentElement, bo = document.body;
      return { css: css, html: cl.outerHTML, hc: de.className, hs: de.getAttribute('style') || '', bc: bo.className, bs: bo.getAttribute('style') || '',
        bg: getComputedStyle(vue).backgroundColor, lang: de.lang || 'fr' };
    }catch(e){ return null; }
  }
  window.addEventListener('message', function(e){
    var m = e.data || {}; if(typeof m.coqueClick !== 'number') return;
    var b = document.querySelectorAll(SEL)[m.coqueClick]; if(b) b.click();
  });
  new MutationObserver(installer).observe(document.documentElement, { childList: true, subtree: true });
  installer();
})();`;


/* ---------- enregistrement : dans ce HTML (auto), dans un .grist (auto), chooser, Ctrl+S ---------- */
