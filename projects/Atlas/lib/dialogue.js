/**
 * Une boîte de confirmation de l'application, en français, au style des feuilles — à la place du `confirm()` du navigateur.
 *
 * Le `confirm()` natif sort du WebView d'Android en anglais (« CANCEL / OK »), hors du thème, sans mise en forme : une confirmation
 * qui protège d'une perte doit se lire comme le reste de l'interface. Ici : un voile, une feuille (en bas sur téléphone, au centre
 * dès 601 px), deux gestes — « Annuler » (par défaut, Échap) et « Confirmer ».
 *
 * Ce module ne touche à rien d'autre que son voile : il rend une promesse de booléen.
 */

const CSS = `
.dlg-voile { position: fixed; inset: 0; z-index: 9500; display: flex; align-items: flex-end; justify-content: center;
  background: rgba(20, 24, 40, .42); font-family: var(--sans, system-ui, sans-serif); }
.dlg-feuille { width: 100%; max-width: 30rem; box-sizing: border-box; padding: 20px 18px calc(18px + env(safe-area-inset-bottom, 0px));
  background: var(--surface, #fff); color: var(--ink, #1F1B14); border-radius: 16px 16px 0 0; box-shadow: 0 -8px 30px rgba(0, 0, 0, .25);
  display: flex; flex-direction: column; gap: 14px; }
.dlg-titre { margin: 0; font-size: 1.05rem; font-weight: 600; }
.dlg-message { margin: 0; font-size: .95rem; line-height: 1.5; color: var(--muted, #5A5F70); white-space: pre-line; }
.dlg-gestes { display: flex; gap: 10px; }
.dlg-gestes button { flex: 1; min-height: 48px; font: inherit; font-size: 1rem; border-radius: 10px; cursor: pointer;
  border: 1px solid var(--hairline-strong, #C9C0A8); background: var(--surface, #fff); color: var(--ink, #1F1B14); }
.dlg-gestes button.dlg-ok { background: var(--ink, #1F1B14); border-color: var(--ink, #1F1B14); color: var(--surface, #fff); font-weight: 600; }
.dlg-gestes button.dlg-danger { background: var(--danger, #B3261E); border-color: var(--danger, #B3261E); color: #fff; }
.dlg-gestes button:focus-visible { outline: 2px solid var(--accent, #C44536); outline-offset: 2px; }
@media (min-width: 601px) {
  .dlg-voile { align-items: center; }
  .dlg-feuille { border-radius: 16px; max-width: 26rem; padding-bottom: 18px; }
}
`;

/**
 * @param {object} o
 * @param {string} o.message  ce qu'on demande, en une ou deux phrases
 * @param {string} [o.titre]
 * @param {string} [o.confirmer]  le libellé du geste qui agit (« Confirmer » par défaut)
 * @param {string} [o.annuler]    le libellé du geste qui renonce (« Annuler » par défaut)
 * @param {boolean} [o.danger]    le geste qui agit détruit quelque chose : il se colore
 * @param {Document} [o.document]
 * @returns {Promise<boolean>} `true` si la personne confirme ; `false` si elle annule, touche à côté ou presse Échap
 */
export function confirmerDialogue({ message, titre = '', confirmer = 'Confirmer', annuler = 'Annuler', danger = false, document: doc = globalThis.document } = {}) {
  if (!doc?.body) return Promise.resolve(false);
  return new Promise((resoudre) => {
    const style = doc.createElement('style');
    style.textContent = CSS;
    doc.head.appendChild(style);
    const voile = doc.createElement('div');
    voile.className = 'dlg-voile';
    const feuille = doc.createElement('div');
    feuille.className = 'dlg-feuille';
    feuille.setAttribute('role', 'alertdialog');
    feuille.setAttribute('aria-modal', 'true');
    if (titre) { const h = doc.createElement('h2'); h.className = 'dlg-titre'; h.textContent = titre; feuille.appendChild(h); }
    const p = doc.createElement('p');
    p.className = 'dlg-message';
    p.textContent = message || '';
    feuille.appendChild(p);
    const gestes = doc.createElement('div');
    gestes.className = 'dlg-gestes';
    const bNon = doc.createElement('button');
    bNon.type = 'button';
    bNon.textContent = annuler;
    const bOui = doc.createElement('button');
    bOui.type = 'button';
    bOui.className = danger ? 'dlg-ok dlg-danger' : 'dlg-ok';
    bOui.textContent = confirmer;
    gestes.append(bNon, bOui);
    feuille.appendChild(gestes);
    voile.appendChild(feuille);
    doc.body.appendChild(voile);

    const finir = (reponse) => {
      doc.removeEventListener('keydown', touche, true);
      voile.remove();
      style.remove();
      resoudre(reponse);
    };
    const touche = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); finir(false); } };
    doc.addEventListener('keydown', touche, true);
    bNon.onclick = () => finir(false);
    bOui.onclick = () => finir(true);
    voile.addEventListener('click', (e) => { if (e.target === voile) finir(false); });
    // « Annuler » prend le focus : un Entrée donné par réflexe ne détruit rien.
    bNon.focus();
  });
}
