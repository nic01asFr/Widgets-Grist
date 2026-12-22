'use strict';

/*
 * Une page servie hors de Grist ne peut lire aucune table : les listes liées et
 * leur cascade ne tiennent que si les lignes utiles partent avec elle.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Externe = require('../shared/externe.js');
const Engine = require('../runtime/engine.js');

const ADRESSE = 'https://g.exemple.fr/o/org/forms/CLE123/7';

function formulaire() {
  return {
    id: 'inscription', title: 'Inscription', tableId: 'Inscriptions', composeMode: 'ensureSchema',
    sections: [{ label: 'S', fields: [
      { colId: 'Region', label: 'Région', type: 'Ref', widget: 'select', refTable: 'Regions' },
      { colId: 'Ville', label: 'Ville', type: 'Ref', widget: 'select', options: { refTable: 'Communes' },
        cascade: { parentField: 'Region', parentRefCol: 'Region' } }
    ] }]
  };
}

function tables() {
  return {
    Regions: { id: [1, 2], manualSort: [1, 2], Nom: ['Nord', 'Sud'], Note_interne: ['secret-a', 'secret-b'] },
    Communes: { id: [10, 11, 12], Nom: ['Lille', 'Nice', 'Arras'], Region: [1, 2, 1], Courriel_maire: ['a@b.fr', 'c@d.fr', 'e@f.fr'] }
  };
}

const figer = (def, t) => Externe.figerReferences(def, t, { colonneLibelle: Engine.colonneLibelle });

describe('Externe — les listes copiées dans la page', () => {
  it('ne copie que l’identifiant, le libellé et la colonne qui filtre', () => {
    const r = figer(formulaire(), tables());
    assert.deepEqual(r.manquantes, []);
    assert.deepEqual(r.references.Regions, { id: [1, 2], Nom: ['Nord', 'Sud'] });
    assert.deepEqual(r.references.Communes, { id: [10, 11, 12], Nom: ['Lille', 'Nice', 'Arras'], Region: [1, 2, 1] });
  });

  it('fixe la colonne de libellé choisie, sans toucher à la définition d’origine', () => {
    const def = formulaire();
    const r = figer(def, tables());
    assert.equal(r.def.sections[0].fields[1].options.visibleCol, 'Nom');
    assert.equal(def.sections[0].fields[1].options.visibleCol, undefined);
  });

  it('dit ce qui sera copié : table, colonnes, nombre de lignes', () => {
    const r = figer(formulaire(), tables());
    assert.deepEqual(r.resume, [
      { table: 'Regions', colonnes: ['Nom'], lignes: 2 },
      { table: 'Communes', colonnes: ['Nom', 'Region'], lignes: 3 }
    ]);
  });

  it('la cascade filtre avec les seules lignes copiées', () => {
    const r = figer(formulaire(), tables());
    const choix = r.references.Communes.id.map((id, i) => ({ value: id, label: r.references.Communes.Nom[i] }));
    const nord = Engine.filterCascadeOptions(choix, r.references.Communes, 'Region', '1');
    assert.deepEqual(nord.map((c) => c.label), ['Lille', 'Arras']);
  });

  it('signale une table illisible ou une colonne de filtre absente', () => {
    const t = tables();
    delete t.Regions;
    delete t.Communes.Region;
    assert.deepEqual(figer(formulaire(), t).manquantes, ['Regions', 'Communes.Region']);
  });

  it('copie la colonne d’un filtre dynamique, et celle de la ligne parente', () => {
    const def = formulaire();
    const ville = def.sections[0].fields[1];
    delete ville.cascade;
    ville.dynamicFilter = { parentField: 'Region', filterColumn: 'Code', parentResolve: 'refRow', parentValueColumn: 'Code' };
    const t = tables();
    t.Regions.Code = ['N', 'S'];
    t.Communes.Code = ['N', 'S', 'N'];
    const r = figer(def, t);
    assert.deepEqual(r.manquantes, []);
    assert.deepEqual(r.references.Regions.Code, ['N', 'S']);
    assert.deepEqual(r.references.Communes.Code, ['N', 'S', 'N']);
  });

  it('la page porte les lignes et les donne au moteur', () => {
    const r = figer(formulaire(), tables());
    const html = Externe.buildExternalDocument(r.def, { engineJs: '' }, { adresse: ADRESSE, references: r.references });
    assert.ok(html.includes('"Lille"'));
    assert.ok(html.includes('refRecords: REFERENCES'));
    assert.ok(!html.includes('secret-a') && !html.includes('a@b.fr'), 'aucune autre colonne ne sort');
  });

  it('un libellé piégé ne referme pas le script', () => {
    const t = tables();
    t.Regions.Nom[0] = '</script><img src=x>';
    const r = figer(formulaire(), t);
    const html = Externe.buildExternalDocument(r.def, { engineJs: '' }, { adresse: ADRESSE, references: r.references });
    assert.equal((html.match(/<\/script>/g) || []).length, 1);
  });
});

describe('Compositeur — ordre des scripts', () => {
  it('charge ensure-schema avant externe, qui le capture au chargement', () => {
    const html = fs.readFileSync(path.join(__dirname, '../builder.html'), 'utf8');
    const rang = (nom) => html.indexOf('<script src="shared/' + nom + '"></script>');
    ['ensure-schema.js', 'formats.js', 'limites.js'].forEach((dep) => {
      assert.ok(rang(dep) !== -1 && rang(dep) < rang('externe.js'), dep + ' avant externe.js');
    });
  });
});

describe('Externe — sans lien de formulaire : écriture dans un document public', () => {
  it('lit l’adresse d’un document, sous ses trois formes', () => {
    const attendu = { mode: 'document', racine: 'https://g.exemple.fr/o/org', doc: 'abcDEF123456', base: 'https://g.exemple.fr/o/org/api/docs/abcDEF123456' };
    assert.deepEqual(Externe.lireAdresse('https://g.exemple.fr/o/org/abcDEF123456/Mon-doc/p/20'), attendu);
    assert.deepEqual(Externe.lireAdresse('https://g.exemple.fr/o/org/doc/abcDEF123456'), attendu);
    assert.equal(Externe.lireAdresse('https://docs.exemple.fr/abcDEF123456abc/Mon-doc').base, 'https://docs.exemple.fr/api/docs/abcDEF123456abc');
  });

  it('un lien de formulaire reste un lien de formulaire', () => {
    const r = Externe.lireAdresse(ADRESSE);
    assert.equal(r.mode, 'formulaire');
    assert.equal(r.base, 'https://g.exemple.fr/o/org/api/s/CLE123');
  });

  it('refuse ce qui n’est ni l’un ni l’autre', () => {
    ['', 'nimporte', 'https://g.exemple.fr/', 'https://g.exemple.fr/o/org/ws/42611/', 'https://g.exemple.fr/o/org/forms/abc'].forEach((a) => {
      assert.equal(Externe.lireAdresse(a), null, a);
    });
  });

  it('la page écrit alors dans le document', () => {
    const html = Externe.buildExternalDocument(formulaire(), { engineJs: '' }, { adresse: 'https://g.exemple.fr/o/org/abcDEF123456/Mon-doc' });
    assert.ok(html.includes('"https://g.exemple.fr/o/org/api/docs/abcDEF123456"'));
  });
});

describe('Compositeur — le choix de la voie d’envoi', () => {
  const source = fs.readFileSync(path.join(__dirname, '../builder.html'), 'utf8');

  it('est posé avant les étapes, avec ses deux réponses', () => {
    const bloc = source.slice(source.indexOf('function renderExterneBloc'), source.indexOf('function externeOuvrir'));
    assert.ok(bloc.indexOf('Comment la page enregistre-t-elle les réponses') !== -1);
    assert.ok(bloc.indexOf('Comment la page enregistre-t-elle') < bloc.indexOf('1. Préparer la table'));
    assert.match(bloc, /choix\('formulaire'/);
    assert.match(bloc, /choix\('document'/);
  });

  it('le tableau comparatif distingue les deux voies', () => {
    assert.match(source, /non avec un formulaire Grist ; <strong>oui<\/strong> si elle écrit dans un document public/);
  });

  it('les listes copiées tiennent en un seul avertissement', () => {
    const plan = Externe.planExterne(formulaire(), {});
    const listes = plan.avertissements.filter((a) => /copiées dans la page/.test(a));
    assert.equal(listes.length, 1);
    assert.match(listes[0], /« Regions », « Communes »/);
  });
});

describe('Moteur — une liste filtrée à choix multiple garde sa sélection', () => {
  const options = [{ value: 10 }, { value: 12 }];

  it('garde les choix toujours proposés, en nombres comme en texte', () => {
    assert.deepEqual(Engine.valeurFiltree(['10', '12'], options, 'RefList'), ['10', '12']);
    assert.deepEqual(Engine.valeurFiltree([10], options, 'RefList:Communes'), [10]);
  });

  it('retire ceux que le parent écarte, et eux seuls', () => {
    assert.deepEqual(Engine.valeurFiltree(['10', '11'], options, 'RefList'), ['10']);
    assert.deepEqual(Engine.valeurFiltree(['11'], options, 'RefList'), []);
  });

  it('une référence simple écartée est vidée', () => {
    assert.equal(Engine.valeurFiltree('10', options, 'Ref'), '10');
    assert.equal(Engine.valeurFiltree('11', options, 'Ref'), null);
  });
});
