   Rendre un widget autonome
   Le code du widget, avec ses bibliothèques et ses feuilles de style, est
   copié dans le document au format du Custom Widget Builder : Grist, le
   lecteur et l'app exportée l'exécutent alors sans aller les chercher.
   L'ancienne configuration est gardée pour revenir en arrière.
   ========================================================================= */
const CLE_ORIGINAL = '_lecteur_original';
const URL_BUILDER_DEFAUT = 'https://gristlabs.github.io/grist-widget/custom-widget-builder/index.html';
const BALISE_API_GRIST = '<script src="https://docs.getgrist.com/grist-plugin-api.js"><\/script>';
const PLAFOND_RESSOURCE = 5 * 1024 * 1024;
const RE_ELEMENTS = /<!--[\s\S]*?-->|<script\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)<\/script\s*>|<style\b[\s\S]*?<\/style\s*>|<link\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;

function attribut(balise, nom){
  const m = new RegExp('(?:^|\\s)' + nom + '(?:\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+)))?(?=[\\s/>]|$)', 'i').exec(balise || '');
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : null;
}
const estDistante = u => /^(https?:)?\/\//i.test(u || '');
const tailleLisible = n => n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + ' Ko' : (n / 1048576).toFixed(1).replace('.', ',') + ' Mo';

/* les scripts et feuilles de style externes d'une page, hors API de Grist */
function ressourcesInlinables(html){
  const liste = [];
  for(const m of String(html).matchAll(RE_ELEMENTS)){
    const [tout, attrsScript, , attrsLien] = m;
    if(attrsScript !== undefined){
      const src = attribut(attrsScript, 'src');
      if(!estDistante(src) || /grist-plugin-api(\.min)?\.js/i.test(src)) continue;
      liste.push({ genre: 'script', url: src, debut: m.index, texte: tout, integrite: attribut(attrsScript, 'integrity'),
        module: /module/i.test(attribut(attrsScript, 'type') || ''), differe: attribut(attrsScript, 'defer') !== null });
    }else if(attrsLien !== undefined){
      const href = attribut(attrsLien, 'href');
      if(!estDistante(href) || !/(^|\s)stylesheet(\s|$)/i.test(attribut(attrsLien, 'rel') || '')) continue;
      liste.push({ genre: 'style', url: href, debut: m.index, texte: tout, integrite: attribut(attrsLien, 'integrity'),
        media: attribut(attrsLien, 'media') });
    }
  }
  return liste;
}
async function telecharger(r){
  const url = new URL(r.url, 'https://invalide.invalid/');
  if(url.protocol !== 'https:') throw new Error('adresse non chiffrée (http)');
  const interdit = window.EmbarqueurWidgets?.hoteInterdit?.(url.hostname);
  if(interdit) throw new Error('adresse refusée : ' + interdit);
  const rep = await ReseauWidgets.fetch(url.href, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if(!rep.ok) throw new Error('réponse ' + rep.status);
  if(/text\/html/i.test(rep.headers.get('content-type') || '')) throw new Error('la réponse est une page web, pas une bibliothèque');
  const octets = await rep.arrayBuffer();
  if(octets.byteLength > PLAFOND_RESSOURCE) throw new Error('plus de ' + tailleLisible(PLAFOND_RESSOURCE));
  const attendue = /sha(256|384|512)-([A-Za-z0-9+/=]+)/.exec(r.integrite || '');
  if(attendue){
    const h = await crypto.subtle.digest('SHA-' + attendue[1], octets);
    if(btoa(String.fromCharCode(...new Uint8Array(h))) !== attendue[2]) throw new Error('empreinte différente de celle déclarée par le widget');
  }
  return { texte: new TextDecoder().decode(octets), url: url.href, octets: octets.byteLength };
}
async function inlinerRessources(html){
  const embarquees = [], laissees = [], remplacements = [], differes = [];
  for(const r of ressourcesInlinables(html)){
    try{
      if(r.module) throw new Error('module ES : ses imports resteraient à charger');
      const t = await telecharger(r);
      let element;
      if(r.genre === 'script'){
        element = '<script data-embarque="' + escapeHtml(t.url) + '">' + t.texte.replace(/<\/script/gi, '<\\/script') + '<\/script>';
      }else{
        const css = t.texte.replace(/url\(\s*(['"]?)(?!data:|#)([^'")]+)\1\s*\)/gi, (_, g, u) => 'url("' + new URL(u, t.url).href + '")');
        element = '<style data-embarque="' + escapeHtml(t.url) + '"' + (r.media ? ' media="' + escapeHtml(r.media) + '"' : '') + '>' + css.replace(/<\/style/gi, '<\\/style') + '</style>';
        if(/url\("https?:|@import/i.test(css)) laissees.push({ url: t.url, raison: 'feuille embarquée, mais ses polices ou images restent sur Internet' });
      }
      // un script « defer » s'exécute après la page : il est replacé à la fin
      if(r.differe) differes.push(element);
      remplacements.push({ ...r, element: r.differe ? '' : element });
      embarquees.push({ url: t.url, octets: t.octets });
    }catch(e){
      laissees.push({ url: r.url, raison: e instanceof TypeError ? 'téléchargement refusé ou impossible' : e.message });
    }
  }
  let sortie = html;
  remplacements.sort((a, b) => b.debut - a.debut).forEach(r => { sortie = sortie.slice(0, r.debut) + r.element + sortie.slice(r.debut + r.texte.length); });
  if(differes.length){
    const fin = sortie.lastIndexOf('</body>');
    sortie = fin >= 0 ? sortie.slice(0, fin) + differes.join('') + sortie.slice(fin) : sortie + differes.join('');
  }
  return { html: sortie, embarquees, laissees };
}

function adresseBuilder(){
  for(const s of q("SELECT * FROM _grist_Views_section WHERE parentKey = 'custom'")){
    const { cv } = lireCustomView(s);
    const u = cv && (cv.url || cv.widgetDef?.url);
    if(u && !/^data:/i.test(u) && estUrlBuilder(u, null)) return u;
  }
  return URL_BUILDER_DEFAUT;
}
/* la page à copier, selon la forme actuelle du widget */
async function pageDuWidget(section, info){
  const { cv } = lireCustomView(section);
  const wo = lireWidgetOptions(cv) || {};
  if(info.type === 'builder') return { html: wo._html ?? null, js: wo._js ?? BUILDER_JS_DEFAUT };
  if(info.type === 'embarque') return { html: info.html, js: '' };
  let html = info.horsLigne?.correspond ? info.horsLigne.html : null;
  let manquants = info.horsLigne?.manquants || [];
  let telechargees = [];
  if(!html){
    const E = reseauUtilisable() ? recuperateur() : null;
    if(!E) throw new Error('pas de réseau pour télécharger le widget');
    const r = await E(info.url, { fetch: (u, o) => ReseauWidgets.fetch(u, o) });
    const copie = window.EmbarqueurWidgets?.valeurARanger && r?.html ? window.EmbarqueurWidgets.valeurARanger(r) : (r?.copie || r);
    if(!copie?.html) throw new Error(r?.erreur || r?.message || 'aucune page rendue');
    html = copie.html; manquants = copie.manquants || [];
    telechargees = (r.ressources || []).filter(x => x.role !== 'page');
  }
  // la copie hors ligne remplace l'API de Grist par une marque propre au lecteur : on la rend
  let rendue = false;
  html = html.replace(RE_MARQUE_API, () => { if(rendue) return ''; rendue = true; return BALISE_API_GRIST; });
  return { html, js: '', telechargees, manquants: normaliserManquants(manquants).filter(m => !MANQUANTS_INFORMATIFS.has(m.type)) };
}
function appliquerCustomView(section, nouveau){
  const lu = lireCustomView(section);
  if(lu.illisible) throw new Error('options de la section illisibles');
  const { opts, enTexte } = lu;
  opts.customView = enTexte || lu.conteneur !== 'customView' ? JSON.stringify(nouveau) : nouveau;
  const texte = JSON.stringify(opts);
  Donnees.ecrireMeta('_grist_Views_section', section.id, { options: texte });
  section.options = texte;
  const vivante = currentSections.find(c => c.id === section.id);
  if(vivante) vivante.options = texte;
  marquerModifie(true);
  rafraichirAffichage();
}
function configurationAutonome(section, info, page, html){
  const { cv } = lireCustomView(section);
  const avant = { ...cv };
  // l'original se récupère à son adresse : sa copie hors ligne ne sert plus
  delete avant[CLE_HORS_LIGNE];
  const wo = { ...(lireWidgetOptions(cv) || {}) };
  delete wo[CLE_HORS_LIGNE];
  if(avant.widgetOptions) avant.widgetOptions = Object.keys(wo).length ? { ...wo } : null;
  const nouveau = { ...avant };
  delete nouveau.pluginId;
  delete nouveau.widgetId;
  Object.assign(nouveau, {
    mode: 'url', url: null,
    widgetDef: { name: 'Custom widget builder', url: adresseBuilder(), widgetId: '@berhalak/custom-widget-builder', published: true },
    widgetOptions: { ...wo, _html: html, _js: page.js },
    access: cv.access || info.acces,
  });
  nouveau[CLE_ORIGINAL] = cv[CLE_ORIGINAL] || { nom: info.nom, adresse: info.url, copie_le: new Date().toISOString(), configuration: avant };
  return nouveau;
}
function originalDe(section){
  return lireCustomView(section).cv?.[CLE_ORIGINAL] || null;
}

function dialogueAutonome(titre, corps, libelle, faire){
  const d = document.createElement('dialog'); d.className = 'dialogue-ds';
  const h = document.createElement('h2'); h.textContent = titre;
  d.append(h, ...corps);
  const barre = document.createElement('div'); barre.className = 'actions';
  const non = bouton('Annuler', () => d.close()); non.autofocus = true;
  barre.append(non, bouton(libelle, () => d.close('oui'), 'primary'));
  d.append(barre);
  d.addEventListener('close', () => { d.remove(); if(d.returnValue === 'oui') faire(); });
  document.body.append(d); d.showModal();
}
function paragraphe(texte){ const p = document.createElement('p'); p.textContent = texte; return p; }
function listeTexte(lignes){
  const ul = document.createElement('ul'); ul.className = 'liste-ressources';
  lignes.forEach(t => { const li = document.createElement('li'); li.textContent = t; ul.append(li); });
  return ul;
}

async function rendreWidgetAutonome(section, info, progres){
  progres.textContent = 'Préparation de la copie autonome…';
  let page, resultat;
  try{
    page = await pageDuWidget(section, info);
    if(page.html == null) throw new Error('ce widget n’a pas de code enregistré');
    resultat = await inlinerRessources(page.html);
  }catch(e){
    progres.textContent = 'Copie impossible : ' + e.message;
    return;
  }
  progres.textContent = '';
  const corps = [paragraphe('Le code du widget est copié dans le document, au format du Custom Widget Builder. Vous pourrez revenir à l’original.')];
  const embarquees = [...(page.telechargees || []), ...resultat.embarquees];
  if(embarquees.length) corps.push(paragraphe('Embarqué :'), listeTexte(embarquees.map(r => `${r.url} (${tailleLisible(r.octets)})`)));
  else if(!/^(builder|embarque)$/.test(info.type)) corps.push(paragraphe('La page est reprise de la copie hors ligne, bibliothèques comprises.'));
  const restes = [...resultat.laissees.map(r => `${r.url} : ${r.raison}`), ...(page.manquants || []).map(texteManquant)];
  if(restes.length) corps.push(paragraphe('Reste sur Internet ou manque :'), listeTexte(restes));
  if(/\b(setOptions|clearOptions)\s*\(/.test(page.html)) corps.push(paragraphe('Attention : ce code contient setOptions ou clearOptions. S’il les appelle, le Builder peut perdre le code copié.'));
  corps.push(paragraphe(`Poids de la copie : ${tailleLisible(new Blob([resultat.html, page.js]).size)}. La copie ne reçoit plus les corrections de l’auteur, et dans Grist la page du Builder reste chargée depuis Internet.`));
  dialogueAutonome('Rendre ce widget autonome ?', corps, 'Rendre autonome', () => {
    try{ appliquerCustomView(section, configurationAutonome(section, info, page, resultat.html)); }
    catch(e){ console.error(e); setStatus('Copie refusée : ' + e.message, true); }
  });
}
function revenirALOriginal(section){
  const origine = originalDe(section);
  if(!origine) return;
  dialogueAutonome('Revenir au widget d’origine ?',
    [paragraphe('La copie autonome et les modifications faites à son code sont retirées. Les données des tables ne changent pas.')],
    'Revenir à l’original', () => appliquerCustomView(section, origine.configuration));
}
function boutonsAutonomie(cellule, section, info, progres){
  if(!pagesModifiables() || info.illisible) return;
  const origine = originalDe(section);
  const ajouter = (libelle, classe, faire) => {
    const b = bouton(libelle, ev => { ev.stopPropagation(); faire(b); });
    b.classList.add(classe);
    cellule.append(b);
  };
  if(origine){
    const note = document.createElement('div'); note.className = 'widgets-note';
    note.textContent = `Copie autonome du ${String(origine.copie_le).slice(0, 10)}` + (origine.adresse && !/^data:/i.test(origine.adresse) ? ' de ' + masquerUrl(origine.adresse) : '');
    cellule.append(note);
    ajouter('Revenir à l’original', 'revenir', () => revenirALOriginal(section));
  }
  const aEmbarquer = info.html != null && ressourcesInlinables(info.html).length > 0;
  const adresseCopiable = (info.type === 'externe' || info.type === 'externe-hors-ligne') && /^https?:/i.test(info.url) && !urlPorteSecret(info.url);
  if(aEmbarquer || adresseCopiable) ajouter('Rendre autonome', 'autonome', async b => { b.disabled = true; await rendreWidgetAutonome(section, info, progres); b.disabled = false; });
}
/* À la création d'une app : embarque ce que chaque widget irait chercher, puis
   exporte. Seul le fichier exporté reçoit ces copies ; le document ouvert est
   remis dans son état juste après l'export. */
/* =========================================================================
