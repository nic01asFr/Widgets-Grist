// Le mode démonstration d'Artefactory (section « DÉMO » de index.html), contre un grist-plugin-api
// dont les propriétés sont en lecture seule, comme le vrai.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const debut = html.indexOf('// ============ DÉMO');
const fin = html.indexOf('// ============ INITIALIZATION');
const config = html.slice(html.indexOf('const TABLE_NAME'), html.indexOf('const TYPES'));

function contexte(url = 'https://exemple.org/artefactory/?vitrine=1') {
  const vrai = {};
  for (const k of ['ready', 'docApi', 'onRecords', 'onRecord', 'onOptions', 'setCursorPos']) {
    Object.defineProperty(vrai, k, { get: () => () => { throw new Error('hors Grist'); }, enumerable: true, configurable: false });
  }
  const badge = { hidden: true };
  const ctx = { location: new URL(url), document: { getElementById: () => badge }, console, state: { showAIPanel: true } };
  ctx.window = ctx; ctx.grist = vrai; ctx.badge = badge;
  ctx.self = ctx; ctx.top = ctx;
  vm.createContext(ctx);
  vm.runInContext(config + html.slice(debut, fin), ctx);
  return ctx;
}

test('hors Grist, la démonstration remplace un grist-plugin-api en lecture seule', async () => {
  const ctx = contexte();
  assert.equal(vm.runInContext('estDemo()', ctx), true);
  vm.runInContext('installerDemo()', ctx);
  assert.equal(ctx.badge.hidden, false, 'la barre d’état dit que rien n’est enregistré');
  assert.equal(ctx.state.showAIPanel, false, 'sans webhook, l’assistant reste fermé');
  const tables = await vm.runInContext('grist.docApi.listTables()', ctx);
  assert.ok(tables.includes('Artefacts') && tables.includes('Projets'));
  const a = await vm.runInContext("grist.docApi.fetchTable('Artefacts')", ctx);
  assert.equal(a.id.length, 5);
  assert.deepEqual([...new Set(a.Type)].sort(), ['grist', 'markdown', 'mermaid', 'react', 'svg']);
});

test('la démonstration enregistre en mémoire, et nulle part ailleurs', async () => {
  const ctx = contexte();
  vm.runInContext('installerDemo()', ctx);
  const [id] = (await vm.runInContext("grist.docApi.applyUserActions([['AddRecord', 'Artefacts', null, { Nom: 'Essai', Type: 'html' }]])", ctx)).retValues;
  await vm.runInContext(`grist.docApi.applyUserActions([['UpdateRecord', 'Artefacts', ${id}, { Nom: 'Essai 2' }]])`, ctx);
  const a = await vm.runInContext("grist.docApi.fetchTable('Artefacts')", ctx);
  assert.equal(a.Nom[a.id.indexOf(id)], 'Essai 2');
  await vm.runInContext(`grist.docApi.applyUserActions([['RemoveRecord', 'Artefacts', ${id}]])`, ctx);
  assert.equal((await vm.runInContext("grist.docApi.fetchTable('Artefacts')", ctx)).id.length, 5);
});
