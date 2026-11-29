import test from 'node:test';
import assert from 'node:assert/strict';
import { confirmerDialogue } from '../lib/dialogue.js';

/** Un document minimal : de quoi poser un voile, trouver ses boutons et écouter une touche. */
function faux() {
  const ecouteurs = {};
  const creer = (tag) => {
    const el = { tag, children: [], attrs: {}, className: '', textContent: '', listeners: {}, removed: false,
      setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.children.push(c); return c; }, append(...c) { this.children.push(...c); },
      remove() { this.removed = true; }, addEventListener(t, f) { this.listeners[t] = f; }, focus() { this.focused = true; } };
    return el;
  };
  const doc = { head: creer('head'), body: creer('body'), createElement: creer,
    addEventListener(t, f) { ecouteurs[t] = f; }, removeEventListener(t) { delete ecouteurs[t]; } };
  const parcourir = (n, f) => { f(n); (n.children || []).forEach((c) => parcourir(c, f)); };
  return { doc, ecouteurs, boutons: () => { const b = []; parcourir(doc.body, (n) => { if (n.tag === 'button') b.push(n); }); return b; }, voile: () => doc.body.children[0] };
}

test('Confirmer rend true et retire le voile', async () => {
  const f = faux();
  const p = confirmerDialogue({ message: 'Sûr ?', document: f.doc });
  const [non, oui] = f.boutons();
  assert.equal(non.textContent, 'Annuler');
  assert.equal(oui.textContent, 'Confirmer');
  assert.equal(non.focused, true, '« Annuler » a le focus : Entrée ne détruit rien');
  oui.onclick();
  assert.equal(await p, true);
  assert.equal(f.voile().removed, true);
});

test('Annuler, Échap et le toucher à côté rendent false', async () => {
  for (const geste of ['annuler', 'echap', 'voile']) {
    const f = faux();
    const p = confirmerDialogue({ message: 'Sûr ?', document: f.doc, danger: true, confirmer: 'Supprimer' });
    if (geste === 'annuler') f.boutons()[0].onclick();
    else if (geste === 'echap') f.ecouteurs.keydown({ key: 'Escape', stopPropagation() {}, preventDefault() {} });
    else f.voile().listeners.click({ target: f.voile() });
    assert.equal(await p, false, geste);
  }
});

test('le geste destructeur se colore, le message passe en texte (jamais en HTML)', () => {
  const f = faux();
  confirmerDialogue({ message: '<b>x</b>', document: f.doc, danger: true, confirmer: 'Supprimer' });
  assert.ok(f.boutons()[1].className.includes('dlg-danger'));
  assert.equal(f.voile().children[0].children[0].textContent, '<b>x</b>');
});

test('sans document, la réponse est « non » plutôt qu’une erreur', async () => {
  assert.equal(await confirmerDialogue({ message: 'x', document: null }), false);
});
