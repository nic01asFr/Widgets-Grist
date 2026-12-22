'use strict';

/*
 * Condition sur une question Oui/Non : ce que la liste « Valeur attendue » affiche doit être ce qui est
 * enregistré. Les fonctions du compositeur sont extraites de builder.html, sans navigateur.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const FormUx = require('../shared/ux.js');
const Conditions = require('../shared/conditions.js');
const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'builder.html'), 'utf8');

function extraire(nom) {
  const debut = SOURCE.indexOf('function ' + nom + '(');
  assert.ok(debut > 0, nom);
  let profondeur = 0, i = SOURCE.indexOf('{', debut);
  for (; i < SOURCE.length; i++) {
    if (SOURCE[i] === '{') profondeur++;
    if (SOURCE[i] === '}') { profondeur--; if (profondeur === 0) break; }
  }
  return SOURCE.slice(debut, i + 1);
}

function banc() {
  const def = { sections: [
    { fields: [
      { colId: 'Inscrit', label: 'Inscrit', type: 'Bool' },
      { colId: 'Motif', label: 'Motif', type: 'Text', condition: { op: 'and', rules: [FormUx.emptyRule()] } }
    ] },
    { fields: [], condition: { op: 'and', rules: [FormUx.emptyRule()] } }
  ] };
  const code = ['applyRuleSourceKey', 'coerceRuleValue', 'parseAudienceValue', 'onSectionRule', 'onFieldRule',
    'renderConditionValueInput', 'ruleSelectKey', 'phraseConditions'].map(extraire).join('\n');
  const f = new Function('S', 'FormUx', 'findFieldMeta', 'renderBuilder', 'ensureAudience', 'esc',
    code + '; return { onSectionRule, onFieldRule, renderConditionValueInput, phraseConditions };');
  const trouver = (d, col) => d.sections.flatMap(s => s.fields).find(x => x.colId === col);
  const api = f({ currentDef: def }, FormUx, trouver, () => {}, () => ({}), s => String(s));
  return Object.assign({ def }, api);
}

const selection = html => (html.match(/<option value="([^"]*)" selected/) || [])[1];
const visible = (cond, reponse) => Conditions.evaluer(cond, { values: { Inscrit: reponse } });

describe('Compositeur — condition sur une question Oui/Non', () => {
  it('choisir la question source enregistre « Oui », la valeur affichée', () => {
    const b = banc();
    b.onFieldRule(0, 1, 0, 'field', 'field:Inscrit');
    const cond = b.def.sections[0].fields[1].condition;
    assert.equal(cond.value, true);
    assert.equal(visible(cond, true), true);
    assert.equal(visible(cond, false), false);
  });

  it('vaut aussi pour une étape', () => {
    const b = banc();
    b.onSectionRule(1, 0, 'field', 'field:Inscrit');
    assert.equal(b.def.sections[1].condition.value, true);
    assert.equal(b.def.sections[1].gate, 'Inscrit');
  });

  it('une condition déjà enregistrée sans valeur se montre « à choisir », pas « Oui »', () => {
    const b = banc();
    const html = b.renderConditionValueInput('field', 0, 1, 0, { type: 'Bool' }, '');
    assert.equal(selection(html), '');
    assert.match(html, /Choisir/);
    assert.doesNotMatch(b.renderConditionValueInput('field', 0, 1, 0, { type: 'Bool' }, false), /Choisir/);
    assert.equal(selection(b.renderConditionValueInput('field', 0, 1, 0, { type: 'Bool' }, false)), 'false');
  });

  it('la phrase dit « Oui » ou « Non », pas « true » ou « false »', () => {
    const b = banc();
    const prior = [{ colId: 'Inscrit', label: 'Inscrit', type: 'Bool' }];
    const phrase = v => b.phraseConditions({ rules: [{ source: 'field', field: 'Inscrit', operator: '==', value: v }] }, prior, 'field');
    assert.match(phrase(true), /« Oui »/);
    assert.match(phrase(false), /« Non »/);
  });
});
