   Bloc d'une section custom
   ========================================================================= */
function buildCasBBlock(section, detailEl){
  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex; flex-direction:column; flex:1; min-height:0; padding:0 22px 14px;';
  const diag = document.createElement('div');
  diag.className = 'banner';
  diag.style.display = 'none';
  const avertissement = document.createElement('div');
  avertissement.className = 'banner';
  avertissement.style.display = 'none';
  const messages = document.createElement('div');
  messages.className = 'widget-messages';
  messages.append(diag, avertissement);
  const bloquant = document.createElement('div');
  wrap.appendChild(bloquant);
  const entete = detailEl && detailEl.parentNode && detailEl.parentNode.querySelector('.section-head');
  const indicateur = document.createElement('button');
  indicateur.type = 'button';
  indicateur.className = 'indicateur-widget';
  indicateur.setAttribute('aria-expanded', 'false');
  let origineAffichee = 'Widget';
  if(entete){
    detailEl.prepend(messages);
    const bascule = entete.querySelector('.detail-toggle');
    if(bascule) bascule.replaceWith(indicateur); else entete.append(indicateur);
    indicateur.addEventListener('click', () => indicateur.setAttribute('aria-expanded', String(detailEl.classList.toggle('open'))));
  }else wrap.appendChild(messages);
  function majIndicateur(){
    const visibles = [diag, avertissement].filter(e => e.style.display !== 'none');
    const erreur = visibles.some(e => e.classList.contains('error-banner'));
    const limites = visibles.filter(e => e.dataset.niveau === 'limite').length;
    indicateur.className = 'indicateur-widget statut ' + (erreur ? 'bloque' : limites ? 'partiel' : 'ok');
    indicateur.textContent = erreur ? 'Indisponible' : origineAffichee + (limites ? ` · ${limites} limite${limites > 1 ? 's' : ''}` : '');
    indicateur.title = 'Informations sur ce widget';
  }
  const texte = t => document.createTextNode(t);
  // toute adresse affichee passe par masquerUrl : jamais de jeton en clair
  const code = t => { const c = document.createElement('code'); c.textContent = masquerUrl(t); c.style.wordBreak = 'break-all'; return c; };
  const bouton = (t, f) => { const b = document.createElement('button'); b.className = 'btn'; b.style.marginLeft = '8px'; b.textContent = t; b.addEventListener('click', f); return b; };
  // niveau : 'info' et 'limite' restent derrière l'indicateur ; une erreur ou une 'action' s'affiche sur la page
  function montrer(el, noeuds, erreur, niveau){
    el.className = 'banner' + (erreur ? ' error-banner' : niveau === 'limite' || niveau === 'action' ? '' : ' discret');
    el.dataset.niveau = niveau || 'info';
    el.replaceChildren(...noeuds);
    el.style.display = 'block';
    if(erreur || niveau === 'action') bloquant.appendChild(el); else messages.appendChild(el);
    majIndicateur();
  }
  const zone = document.createElement('div');
  zone.style.cssText = 'display:flex; flex-direction:column; flex:1; min-height:0;';
  wrap.appendChild(zone);

  let hote = null, chargement = null;
  function vider(){
    chargement = null;
    if(hote){ hote.detruire(); hote = null; }
    zone.replaceChildren();
    diag.style.display = 'none';
    avertissement.style.display = 'none';
    majIndicateur();
  }
  function donneesBrutes(){
    const rows = filteredRowsFor(section);
    if(rows.length) zone.appendChild(buildGrid(section, rows));
    else { const v = document.createElement('div'); v.className = 'no-rows'; v.textContent = 'Aucune ligne.'; zone.appendChild(v); }
  }
  function cadre(info){
    const frame = document.createElement('iframe');
    frame.style.cssText = 'flex:1; min-height:320px; border:1px solid var(--kit-bord); border-radius:var(--rayon-grand); background:var(--kit-papier);';
    frame.setAttribute('allow', 'camera; microphone; clipboard-write');
    zone.appendChild(frame);
    hote = new HoteWidget(section, frame, info);
    hote.surDemandeAcces = niveau => montrer(avertissement, [
      texte(`Ce widget demande l’accès « ${niveau} » ; le document lui accorde « ${hote.acces} ». `),
      bouton(`Accorder « ${niveau} »`, () => {
        // comme Grist quand on accepte : le niveau est ecrit dans le document
        modifierCustomView(section, cv => { cv.access = niveau; });
        charger(analyserWidget(section));
      })], false, 'action');
    hote.surJeton = () => montrer(avertissement, [texte('Ce widget demande un jeton d’accès à l’API REST de Grist (getAccessToken). '
      + 'Ce fichier n’a pas de serveur Grist derrière lui : les appels du widget à cette API échoueront. Ce qui passe par grist-plugin-api (lecture, écriture, sélection) marche.')], false, 'limite');
    hote.surMappings = () => {
      const manquantes = hote.colonnesManquantes();
      if(manquantes.length){
        montrer(avertissement, [texte('Colonnes demandées par le widget et non associées dans le document : ' + manquantes.join(', ') +
          '. Grist masquerait le widget ; le lecteur le laisse tourner (l’association des colonnes se règle dans Grist).')], false, 'limite');
      }
    };
    return frame;
  }
  /* Surveille le Ready : sans lui apres le delai, le widget est dit muet,
     avec ce qu'on sait ; secours() propose une autre facon de le charger. */
  function surveiller(h, delai, message, secours){
    setTimeout(() => {
      if(hote !== h || h.pret) return;
      // sans grist.ready, un widget peut tres bien tourner (il ne lit pas le
      // document) : on ne s'alarme que si sa page n'affiche rien (srcdoc, ou
      // le remplacant du plugin-api le dit), ou si on ne sait rien d'elle
      // et qu'un secours existe
      const vide = h.contenu ? (h.contenu.texte === 0 && h.contenu.visibles === 0) : null;
      etatWidgets.set(section.id, vide ? 'vide' : 'muet');
      majCouvertureBarre();
      if(vide === false || (vide === null && !secours)) return;
      const noeuds = [texte(message)];
      if(secours) noeuds.push(bouton(secours.libelle, secours.action));
      montrer(diag, noeuds, vide === true, 'limite');
    }, delai);
  }
  /* Page tenue dans le document ou le navigateur, ou construite depuis son
     adresse : srcdoc, dans une origine a part (pas d'allow-same-origin) ;
     le widget ne voit du lecteur que ce que grain-rpc lui donne. */
  function executerHtml(info, html, origine, options){
    options = options || {};
    const prep = preparerWidgetEmbarque(html, options);
    const frame = cadre(info);
    frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-popups allow-modals allow-downloads');
    const h = hote;
    frame.srcdoc = prep.html;
    const bloquees = EN_ARTEFACT ? prep.externes : [];
    const manquants = options.copie ? manquantsBloquants(options.copie) : [];
    const perdues = [...prep.relatives, ...manquants.filter(m => m.url).map(m => m.url)];
    // ce que le code charge a l'execution (fetch, XHR, workers, tuiles) :
    // la copie ne le contient pas, il manquera sans reseau
    const aLExecution = manquants.filter(m => !m.url).length;
    const noeuds = [texte(origine + '.')];
    if(bloquees.length){
      noeuds.push(texte(' Ressources externes bloquées ici : '), ...bloquees.slice(0, 5).flatMap((u, i) => [texte(i ? ', ' : ''), code(u)]),
        texte(bloquees.length > 5 ? ` (et ${bloquees.length - 5} autres).` : '.'));
    }
    if(perdues.length){
      noeuds.push(texte(' Ressources absentes : '), ...perdues.slice(0, 5).flatMap((u, i) => [texte(i ? ', ' : ''), code(u)]),
        texte(perdues.length > 5 ? ` (et ${perdues.length - 5} autres).` : '.'));
    }
    if(aLExecution) noeuds.push(texte(` Ce que la page charge elle-même à l’exécution (${aLExecution} appel${aLExecution > 1 ? 's' : ''} : données, tuiles de carte, API) n’est pas dans la copie : sans réseau, cela manque.`));
    if(options.toujoursDire || bloquees.length || perdues.length) montrer(diag, noeuds, false, bloquees.length || perdues.length ? 'limite' : 'info');
    else majIndicateur();
    (options.boutons || []).forEach(b => { diag.appendChild(bouton(b.libelle, b.action)); diag.style.display = 'block'; });
    const dependances = [...bloquees, ...perdues];
    surveiller(h, 6000, 'Le widget n’affiche rien et n’a pas appelé grist.ready après 6 s. ' +
      (dependances.length ? 'Il dépend peut-être de : ' + dependances.slice(0, 3).map(masquerUrl).join(', ') + '.' : ''), options.secours);
  }
  /* Par son adresse, comme Grist : un cadre a l'adresse reelle du widget
     (son origine, son propre grist-plugin-api.js, ses propres requetes),
     sans sandbox, comme WidgetFrame ; le lecteur tient le cote hote de
     grain-rpc. */
  function executerAdresse(info, sonde, copie){
    const frame = cadre(info);
    frame.setAttribute('allow', 'clipboard-write');
    const h = hote;
    // la page s'est chargee depuis son adresse : en garder une copie pour le
    // hors ligne (en arriere-plan, une fois par session, jamais avec un jeton)
    frame.addEventListener('load', () => { if(hote === h) garderCopieNavigateur(info.url); }, { once: true });
    frame.src = adresseDuCadre(info.url, info.acces);
    modeWidgets.set(section.id, { mode: 'adresse', raison: sonde.cors ? 'page lue' : 'hôte joignable' });
    const noeuds = [texte('Chargé par son adresse, comme dans Grist : '), code(info.url), texte('.')];
    origineAffichee = 'En ligne';
    montrer(diag, noeuds);
    if(info.type === 'externe' && reseauUtilisable() && !urlPorteSecret(info.url)){
      diag.appendChild(bouton('Garder une copie hors ligne', () => {
        lancerRecuperation(sectionsARecuperer().filter(x => normaliserUrl(x.info.url) === normaliserUrl(info.url)), null);
      }));
    }
    if(copie) diag.appendChild(bouton('Utiliser la copie hors ligne', () => executerCopie(info, copie, null)));
    surveiller(h, 15000, 'Le widget n’a pas appelé grist.ready après 15 s : normal s’il ne lit pas le document. S’il reste vide, '
      + (urlPorteSecret(info.url) || !hoteGithub(info.url) ? 'son serveur est peut-être arrêté ou attend autre chose (connexion, jeton). ' : 'sa page a peut-être une erreur (voir la console). '),
      copie ? { libelle: 'Utiliser la copie hors ligne', action: () => executerCopie(info, copie, null) } : null);
  }
  function executerCopie(info, copie, raison){
    vider();
    origineAffichee = 'Copie hors ligne';
    const ouCopie = copie.lieu === 'navigateur' ? 'copie gardée par ce navigateur' : 'copie rangée dans le document';
    modeWidgets.set(section.id, { mode: copie.lieu === 'navigateur' ? 'copie-navigateur' : 'copie-document', injoignable: !!raison, raison: raison || '' });
    const boutons = [];
    if(!EN_ARTEFACT) boutons.push({ libelle: 'Recharger par son adresse', action: () => { sondes.delete(normaliserUrl(info.url)); charger(info); } });
    executerHtml(info, copie.html, (raison ? 'Adresse injoignable (' + raison + ') : ' : (EN_ARTEFACT ? 'Sans réseau : ' : '')) +
      ouCopie + ' de ' + masquerUrl(copie.source || info.url) + ', récupérée le ' + (copie.recupere_le || '?'),
      { copie, toujoursDire: true, boutons });
    majCouvertureBarre();
  }
  async function copieDisponible(info){
    if(info.type === 'externe-hors-ligne' && info.horsLigne && info.horsLigne.html) return { ...info.horsLigne, lieu: 'document' };
    const nav = await CacheNavigateur.lire(info.url);
    if(nav && typeof nav.html === 'string' && nav.html) return { ...lireHorsLigne(nav, info.url), lieu: 'navigateur' };
    return null;
  }
  async function charger(info, force){
    vider();
    if(!Confiance.ok && info && info.type !== 'aucun'){
      origineAffichee = 'Non exécuté';
      montrer(diag, [texte('Le code de ce widget n’est pas exécuté. Données brutes de sa table ci-dessous. '),
        bouton('Exécuter le code du document', async () => { if(await Confiance.demander()) charger(info, force); })], false, 'action');
      donneesBrutes();
      return;
    }
    if(!info || info.type === 'aucun'){
      montrer(diag, [texte('Ce widget n’a ni adresse ni code dans le document : données brutes de sa table ci-dessous.')]);
      donneesBrutes();
      return;
    }
    if(info.type !== 'externe' && info.type !== 'externe-hors-ligne'){
      origineAffichee = 'Dans le document';
      executerHtml(info, info.html, 'Source : ' + info.origine);
      return;
    }
    // widget externe : en ligne par son adresse, sinon une copie
    const jeton = {};
    chargement = jeton;
    montrer(diag, [texte('Chargement de '), code(info.url), texte('…')]);
    const copie = await copieDisponible(info);
    if(chargement !== jeton) return;
    if(force === 'copie' && copie){ executerCopie(info, copie, null); return; }
    const sonde = await sonderAdresse(info.url, force === 'adresse');
    if(chargement !== jeton) return;
    if(sonde.etat === 'ok'){ executerAdresse(info, sonde, copie); return; }
    if(sonde.etat === 'texte'){
      // « build si besoin » : la page est la, mais servie en texte ; le
      // lecteur l'execute depuis son code, chemins relatifs rattaches a
      // son adresse, avec son propre grist-plugin-api
      modeWidgets.set(section.id, { mode: 'construit', raison: 'page servie en ' + sonde.type.split(';')[0] });
      origineAffichee = 'En ligne';
      executerHtml(info, sonde.html, 'Page servie en texte (' + sonde.type.split(';')[0] + ') par ' + masquerUrl(info.url) +
        ' : Grist l’afficherait telle quelle, le lecteur l’exécute depuis son code', { base: sonde.url, garderApi: true, toujoursDire: true });
      garderCopieNavigateur(info.url);
      return;
    }
    if(copie){ executerCopie(info, copie, sonde.etat === 'hors-ligne' ? null : sonde.raison); return; }
    modeWidgets.set(section.id, { mode: 'aucun', injoignable: true, raison: sonde.raison });
    majCouvertureBarre();
    const noeuds = [texte('Widget non disponible : '), code(info.url), texte(' — ' + sonde.raison + '. ')];
    if(info.horsLigne && info.horsLigne.invalide) noeuds.push(texte('Le document en porte une copie, mais ' + info.horsLigne.invalide + '. '));
    else if(info.horsLigne && !info.horsLigne.correspond) noeuds.push(texte('Le document en porte une copie, mais pour une autre adresse : '), code(info.horsLigne.source || '?'), texte('. '));
    else noeuds.push(texte(EN_ARTEFACT
      ? 'Pour qu’il tourne ici, il faut en ranger une copie dans le document (« Garder une copie de tous les widgets » sur une machine connectée). '
      : 'Aucune copie hors ligne, ni dans le document ni dans ce navigateur. '));
    noeuds.push(texte('Données brutes de sa table ci-dessous.'));
    montrer(diag, noeuds, true);
    if(!EN_ARTEFACT) diag.appendChild(bouton('Réessayer', () => charger(info, 'adresse')));
    donneesBrutes();
  }

  const source = analyserWidget(section);
  if(detailEl){
    const infoEl = document.createElement('div');
    infoEl.style.cssText = 'font-size:var(--fs-1); margin-bottom:var(--espace-2); color:var(--kit-texte-2); line-height:1.6;';
    const ligne = (k, v) => { const d = document.createElement('div'); const b = document.createElement('b'); b.textContent = k + ' : '; d.append(b, v instanceof Node ? v : texte(v)); infoEl.appendChild(d); return d; };
    ligne('Type', LIBELLES_TYPE[source.type] + (source.nom ? ` — ${source.nom}` : ''));
    if(source.url) ligne('Adresse', code(source.url));
    ligne('Accès', source.accesDeclare || 'non déclaré (le lecteur accorde tout)');
    ligne('Colonnes associées', texteMappings(source.columnsMapping) || 'aucune');
    if(source.horsLigne && !source.horsLigne.invalide){
      const bloq = manquantsBloquants(source.horsLigne), nInfo = source.horsLigne.manquants.length - bloq.length;
      ligne('Copie hors ligne', `récupérée le ${source.horsLigne.recupere_le || '?'}` + (source.horsLigne.miroir ? ` par ${source.horsLigne.miroir}` : '') +
        (source.horsLigne.ref ? ` (rangée dans la section ${source.horsLigne.ref})` : '') +
        (bloq.length ? ` ; manquants : ${bloq.map(texteManquant).join(' ; ')}` : ' ; rien de manquant') +
        (nInfo ? ` ; ${nInfo} adresse${nInfo > 1 ? 's' : ''} écrite${nInfo > 1 ? 's' : ''} dans le code, non suivie${nInfo > 1 ? 's' : ''} (informatif)` : ''));
      const emp = ligne('Empreinte', 'vérification…');
      verifierEmpreinte(source.horsLigne).then(r => { emp.lastChild.textContent = r; });
    }
    const st = statutWidget(section, source);
    ligne('Ici', st.texte);
    const remede = remedeWidget(source, st);
    if(remede) ligne('Marche à suivre', remede);
    const technique = repli('Détails techniques', infoEl);
    const actions = document.createElement('div');
    actions.className = 'fiche-widget-actions';
    const suivi = document.createElement('div');
    suivi.className = 'widgets-progres';
    detailEl.append(actions, suivi, technique);
    // à chaque ouverture : l'état du widget a pu changer depuis la construction de la page
    const relire = () => {
      const actuel = analyserWidget(section), etat = statutWidget(section, actuel);
      const valeur = (cle, v) => [...infoEl.children].find(d => d.firstChild.textContent === cle + ' : ')?.lastChild.replaceWith(texte(v));
      valeur('Ici', etat.texte);
      const conseil = remedeWidget(actuel, etat);
      if(conseil) valeur('Marche à suivre', conseil);
      actions.replaceChildren();
      boutonsAutonomie(actions, section, actuel, suivi);
    };
    relire();
    if(indicateur) indicateur.addEventListener('click', relire);
    technique.addEventListener('toggle', relire);
    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex; gap:8px; align-items:center;';
    const input = document.createElement('input');
    input.className = 'search';
    input.style.flex = '1';
    input.placeholder = 'Autre adresse de widget (https://... ou data:text/html,...)';
    // l'adresse montree est masquee ; laissee telle quelle, c'est la vraie qui se charge
    const montree = source.url && /^https?:/i.test(source.url) ? masquerUrl(source.url) : '';
    input.value = montree;
    const btn = document.createElement('button');
    btn.className = 'btn';
    btn.textContent = 'Charger';
    bar.append(input, btn);
    technique.appendChild(bar);
    const essayer = () => {
      const u = input.value.trim();
      if(!u || u === montree){ charger(analyserWidget(section), 'adresse'); return; }
      charger(analyserWidget({ options: JSON.stringify({ url: u, access: source.acces }) }));
    };
    btn.addEventListener('click', essayer);
    input.addEventListener('keydown', e => { if(e.key === 'Enter') essayer(); });
  }
  charger(source);
  return wrap;
}

/* =========================================================================
