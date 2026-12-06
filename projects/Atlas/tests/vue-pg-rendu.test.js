import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  htmlBase, htmlBlocTables, htmlTables, htmlFicheConnexion, htmlFicheTable, htmlApercu, listerTables,
  htmlCouchesPgPanneau, htmlManquantes, htmlAide, texteLignes, plancherPlafonne,
} from '../lib/vue-pg-rendu.js';

const SCHEMA = {
  schemas: [{
    nom: 'public',
    tables: [
      { nom: 'batiment', geometries: [{}], lignes_estimees: 1200 },
      { nom: 'note', geometries: [] },
      { nom: 'spatial_ref_sys', geometries: [] },
    ],
  }],
};

describe('vue-pg-rendu — l’état de la connexion (à gauche)', () => {
  it('connecté : le libellé de la base, le nombre de tables et l’adresse, avec « Réglages »', () => {
    const h = htmlBase({ connecte: true, url: 'https://pg.exemple.fr:8443/v1', libelle: 'Base métier', nbTables: 4 });
    assert.match(h, /Connecté/);
    assert.match(h, /Base métier · 4 tables · pg\.exemple\.fr:8443/);
    assert.match(h, /data-act="reglages"/);
    assert.doesNotMatch(h, /data-act="connecter"/);
    assert.match(h, /pg-pastille ok/);
  });

  it('une seule table : pas de pluriel', () => {
    assert.match(htmlBase({ connecte: true, url: 'https://h', nbTables: 1 }), /1 table(?!s)/);
  });

  it('pas connecté, adresse connue : « Se connecter » est proposé à côté de « Réglages »', () => {
    const h = htmlBase({ connecte: false, url: 'https://pg.exemple.fr' });
    assert.match(h, /Non connecté/);
    assert.match(h, /data-act="connecter"/);
    assert.match(h, /data-act="reglages"/);
    assert.doesNotMatch(h, /pg-pastille ok/);
  });

  it('pas d’adresse : on dit où la renseigner, sans bouton « Se connecter »', () => {
    const h = htmlBase({ connecte: false, url: '' });
    assert.match(h, /Renseignez l’adresse de la passerelle dans les réglages/);
    assert.doesNotMatch(h, /data-act="connecter"/);
  });

  it('connexion en cours : dite, et rien à cliquer pour se reconnecter', () => {
    const h = htmlBase({ connecte: false, enCours: true, url: 'https://pg.exemple.fr' });
    assert.match(h, /Connexion…/);
    assert.doesNotMatch(h, /data-act="connecter"/);
  });

  it('tout est échappé', () => {
    const h = htmlBase({ connecte: true, url: 'https://x', libelle: '<img src=x onerror=1>', nbTables: 2 });
    assert.doesNotMatch(h, /<img/);
  });
});

describe('vue-pg-rendu — les tables de la base (à gauche)', () => {
  it('les tables système et les tables sans carte non modifiables ne sont pas des choix : grisées ou absentes', () => {
    const tables = listerTables(SCHEMA);
    assert.deepEqual(tables.map((t) => t.table), ['batiment', 'note']);
    const h = htmlTables(tables, null);
    assert.match(h, /data-table="public\.batiment"/);
    assert.match(h, /data-table="public\.note"[^>]*disabled/);
    assert.doesNotMatch(h, /data-table="public\.batiment"[^>]*disabled/);
    assert.match(h, /~1 200/);
    assert.match(h, /sans carte/);
  });

  it('la table choisie est marquée (aria-pressed, classe) ', () => {
    const h = htmlTables(listerTables(SCHEMA), { schema: 'public', table: 'batiment' });
    assert.match(h, /pg-table actif"[^>]*data-table="public\.batiment"[^>]*aria-pressed="true"/);
  });

  it('le bloc porte la recherche UNE fois, hors de la zone des lignes (la taper ne la redessine pas)', () => {
    const h = htmlBlocTables({ tables: listerTables(SCHEMA), choisie: null, filtre: 'bat', total: 2 });
    const dedans = h.slice(h.indexOf('id="pg-lignes"'));
    assert.match(h, /id="pg-filtre"[^>]*value="bat"/);
    assert.doesNotMatch(dedans, /pg-filtre/);
    assert.match(h, /Tables de la base/);
  });

  it('aucune table : on le dit', () => {
    assert.match(htmlTables([], null), /Aucune table à afficher/);
  });

  it('les noms de tables sont échappés', () => {
    const h = htmlTables([{ schema: 's"><i>', table: '<b>t</b>', geo: true, modifiable: false }], null);
    assert.doesNotMatch(h, /<b>|<i>/);
  });
});

describe('vue-pg-rendu — la fiche de connexion (à droite)', () => {
  const base = { url: 'https://pg.exemple.fr', connecte: false };

  it('l’adresse, le bouton, et l’aide ; rien sur l’accès ni sur la base tant qu’on n’est pas connecté', () => {
    const { tete, corps } = htmlFicheConnexion(base);
    assert.match(tete, /Connexion/);
    assert.match(tete, /Non connecté/);
    assert.match(corps, /id="pg-url"[^>]*value="https:\/\/pg\.exemple\.fr"/);
    assert.match(corps, /data-act="connecter"[^>]*>Se connecter/);
    assert.doesNotMatch(corps, /Votre accès/);
    assert.doesNotMatch(corps, /Base de données/);
  });

  it('connecté en identité Grist : « aucun jeton à saisir »', () => {
    const { corps } = htmlFicheConnexion({ ...base, connecte: true, modeAcces: 'grist', connexions: [{ alias: 'demo', libelle: 'Démo' }], connexion: 'demo' });
    assert.match(corps, /reconnu par Grist : aucun jeton à saisir/);
    assert.match(corps, /Se reconnecter/);
  });

  it('connecté avec un jeton : il est dit gardé dans la page seulement', () => {
    const { corps } = htmlFicheConnexion({ ...base, connecte: true, modeAcces: 'jeton', connexions: [{ alias: 'a' }], connexion: 'a' });
    assert.match(corps, /jeton, saisi une fois et gardé dans cette page seulement/);
  });

  it('sans jeton demandé : on le dit aussi', () => {
    const { corps } = htmlFicheConnexion({ ...base, connecte: true, modeAcces: null, connexions: [{ alias: 'a' }], connexion: 'a' });
    assert.match(corps, /n’a demandé aucun jeton/);
  });

  it('plusieurs bases : un choix ; une seule : un libellé', () => {
    const deux = htmlFicheConnexion({ ...base, connecte: true, connexions: [{ alias: 'a', libelle: 'A' }, { alias: 'b', libelle: 'B' }], connexion: 'b' }).corps;
    assert.match(deux, /id="pg-connexion"/);
    assert.match(deux, /value="b" selected/);
    const une = htmlFicheConnexion({ ...base, connecte: true, connexions: [{ alias: 'a', libelle: 'Ma base' }], connexion: 'a' }).corps;
    assert.doesNotMatch(une, /id="pg-connexion"/);
    assert.match(une, /Ma base/);
  });

  it('une erreur de connexion est montrée en alerte, avec sa cause', () => {
    const { corps } = htmlFicheConnexion({ ...base, erreur: 'Non connecté : jeton refusé (côté votre demande)' });
    assert.match(corps, /role="alert"[^>]*>Non connecté : jeton refusé \(côté votre demande\)/);
  });

  it('pendant la connexion le bouton est inactif', () => {
    assert.match(htmlFicheConnexion({ ...base, enCours: true }).corps, /data-act="connecter" disabled/);
  });

  it('l’adresse saisie est échappée', () => {
    const { corps } = htmlFicheConnexion({ ...base, url: '"><script>x</script>' });
    assert.doesNotMatch(corps, /<script>/);
  });
});

describe('vue-pg-rendu — le compte estimé dans la liste des tables', () => {
  it('le compte n’est montré que s’il est strictement positif', () => {
    const tables = (lignes) => [{ schema: 'metier', table: 'batiment', geo: true, modifiable: true, lignes, commentaire: null }];
    assert.match(htmlTables(tables(500000), null), /table-compte">~500 000</);
    for (const lignes of [0, -1, null]) {
      const h = htmlTables(tables(lignes), null);
      assert.doesNotMatch(h, /table-compte/, `lignes = ${lignes}`);
      assert.doesNotMatch(h, /~0/, `lignes = ${lignes}`);
    }
  });
});

describe('vue-pg-rendu — la fiche d’une table (à droite)', () => {
  const info = { schema: 'public', table: 'batiment', geo: true, modifiable: true, lignes: 1200 };
  const pret = { table: { schema: 'public', table: 'batiment' }, phase: 'pret', couche: { nb_entites: 3, avertissements: [] }, plan: { ok: true }, nom: 'Bâtiments', peutEnregistrer: true, modifiable: { cle: ['id'] } };

  it('l’en-tête dit la table, son schéma, ce qu’elle est', () => {
    const { tete } = htmlFicheTable(pret, info);
    assert.match(tete, /Base PostgreSQL · public/);
    assert.match(tete, /batiment/);
    assert.match(tete, /géographique · modifiable · ~1 200 lignes/);
  });

  it('une estimation à 0, négative ou absente ne s’affiche pas : « ~0 lignes » dirait qu’une table pleine est vide', () => {
    for (const lignes of [0, -1, null, undefined]) {
      const { tete } = htmlFicheTable(pret, { ...info, lignes });
      assert.doesNotMatch(tete, /lignes/, `lignes = ${lignes}`);
      assert.match(tete, /géographique · modifiable/);
    }
  });

  it('trois choix, du plus simple au plus engageant, chacun avec sa phrase', () => {
    const { corps } = htmlFicheTable(pret, info);
    const i1 = corps.indexOf('Afficher sur la carte');
    const i2 = corps.indexOf('Copier dans le document');
    const i3 = corps.indexOf('Copier et synchroniser');
    assert.ok(i1 > -1 && i1 < i2 && i2 < i3, 'ordre : afficher, copier, synchroniser');
    assert.match(corps, /Rien n’est écrit dans le document/);
    assert.match(corps, /3<\/strong> entités dans la zone visible/);
    assert.match(corps, /data-act="direct"/);
    assert.match(corps, /data-act="direct-enregistre"[^>]*>Afficher et garder dans le document/);
    assert.match(corps, /data-act="importer"/);
    assert.match(corps, /data-act="importer-sync"/);
  });

  it('une table déjà sur la carte le dit, sans reproposer « Afficher » ; copier et synchroniser restent', () => {
    const { corps } = htmlFicheTable({ ...pret, surCarte: true }, info);
    assert.match(corps, /Cette table est sur la carte/);
    assert.doesNotMatch(corps, /data-act="direct"/);
    assert.doesNotMatch(corps, /data-act="direct-enregistre"/);
    assert.match(corps, /data-act="importer"/);
    assert.match(corps, /data-act="importer-sync"/);
  });

  it('une table non modifiable n’offre pas la synchronisation', () => {
    const { corps } = htmlFicheTable({ ...pret, modifiable: null }, { ...info, modifiable: false });
    assert.doesNotMatch(corps, /importer-sync/);
    assert.doesNotMatch(corps, /Copier et synchroniser/);
  });

  it('document en lecture seule : on peut afficher, pas copier, et on le dit', () => {
    const corps = htmlApercu({ ...pret, lectureSeule: true });
    assert.match(corps, /lecture seule/);
    assert.match(corps, /data-act="importer" disabled/);
    assert.match(corps, /data-act="importer-sync" disabled/);
    assert.doesNotMatch(corps, /data-act="direct"[^>]*disabled/);
  });

  it('table sans carte : jamais « Afficher sur la carte »', () => {
    const corps = htmlApercu({ table: { schema: 'public', table: 'note' }, phase: 'pret', couche: null, modifiable: { cle: ['id'] } });
    assert.match(corps, /Table sans géométrie/);
    assert.doesNotMatch(corps, /data-act="direct"/);
    assert.match(corps, /importer-sync/);
  });

  it('les états de passage sont dits : lecture, copie, terminé, erreur', () => {
    assert.match(htmlApercu({ ...pret, phase: 'lecture' }), /Lecture de la zone visible/);
    assert.match(htmlApercu({ ...pret, phase: 'import', avancement: '12 lignes…' }), /Copie en cours… 12 lignes…/);
    assert.match(htmlApercu({ ...pret, phase: 'termine', resultat: { nb: 1, tableId: 'Bat' } }), /1 entité copiée[\s\S]*« Bat »/);
    const e = htmlApercu({ ...pret, phase: 'erreur', erreur: '<script>x</script> (côté la base)' });
    assert.doesNotMatch(e, /<script>/);
    assert.match(e, /data-act="relire"/);
  });

  it('aucune table choisie : on invite à en choisir une', () => {
    assert.match(htmlApercu({ table: null }), /Choisissez une table dans la liste de gauche/);
  });
});

describe('vue-pg-rendu — la section « Base PostgreSQL » du panneau Couches', () => {
  const icone = (nom) => `[${nom}]`;
  const items = [
    { id: 'base-metier-batiment', libelle: 'metier.batiment', couleur: '#d62728', visible: true, etat: '12 entités', enregistree: false, origine: 'pg.exemple.fr' },
    { id: 'base-metier-route', libelle: 'metier.route', couleur: '#1f77b4', visible: false, etat: 'masquée', enregistree: true, origine: 'pg.exemple.fr' },
  ];

  it('rien à montrer : rien du tout, pas même un titre', () => {
    assert.equal(htmlCouchesPgPanneau([], { icone }), '');
    assert.equal(htmlCouchesPgPanneau(undefined, { icone }), '');
  });

  it('une ligne par couche, au dessin des autres couches : œil, pastille, nom, zoom, menu', () => {
    const h = htmlCouchesPgPanneau(items, { icone });
    assert.match(h, /Base PostgreSQL/);
    assert.equal((h.match(/class="layer-item"/g) || []).length, 2);
    assert.match(h, /layer-vis on[^>]*aria-pressed="true"[^>]*onclick="A\.pgBascule\('base-metier-batiment', event\)"/);
    assert.match(h, /layer-swatch" style="background:#d62728"/);
    assert.match(h, /A\.pgZoom\('base-metier-batiment', event\)/);
    assert.match(h, /A\.pgMenu\('base-metier-batiment', event\)/);
    assert.match(h, /aria-haspopup="menu"/);
    assert.ok(h.indexOf('[oeil]') > -1 && h.indexOf('[cible]') > -1 && h.indexOf('[plusieurs]') > -1);
  });

  it('une couche masquée a l’œil barré, et dit « Afficher » ; une couche gardée le dit', () => {
    const h = htmlCouchesPgPanneau(items, { icone });
    assert.match(h, /aria-pressed="false"[^>]*aria-label="Afficher metier\.route"/);
    assert.match(h, /\[oeilBarre\]/);
    assert.equal((h.match(/>gardée</g) || []).length, 1, 'seule la couche gardée porte « gardée »');
    assert.equal((h.match(/>PostgreSQL</g) || []).length, 2, 'chaque ligne dit d’où elle vient');
  });

  it('une couche en tuiles le dit dans son badge', () => {
    const h = htmlCouchesPgPanneau([{ ...items[0], mode: 'tuiles' }, { ...items[1], mode: 'geojson' }], { icone });
    assert.equal((h.match(/PostgreSQL · tuiles</g) || []).length, 1);
    assert.equal((h.match(/>PostgreSQL</g) || []).length, 1, 'l’autre reste « PostgreSQL »');
  });

  it('un nom, une origine ou une couleur hostiles ne sortent jamais du texte', () => {
    const h = htmlCouchesPgPanneau([{ id: "a'b", libelle: '<img src=x onerror=alert(1)>', couleur: '"><script>x</script>', visible: true, etat: '<b>', origine: '<i>', enregistree: false }], { icone });
    assert.doesNotMatch(h, /<img src=x|<script>|<b>|<i>/);
    assert.doesNotMatch(h, /pgBascule\('a'b'/, 'l’identifiant ne casse pas la chaîne de l’attribut');
  });
});

describe('tables mémorisées mais introuvables', () => {
  it('rien à montrer sans entrée', () => {
    assert.equal(htmlManquantes([]), '');
    assert.equal(htmlManquantes(undefined), '');
  });
  it('chaque entrée dit pourquoi et offre de la retirer de la liste, sans toucher la table', () => {
    const h = htmlManquantes([{ schema: 'metier', table: 'ancienne' }]);
    assert.match(h, /metier\.ancienne/);
    assert.match(h, /introuvable ou non accessible/);
    assert.match(h, /data-pg-oublier="metier\.ancienne"/);
    assert.match(h, /n’est pas touchée/);
  });
  it('un nom hostile est échappé', () => {
    const h = htmlManquantes([{ schema: '"><script>x</script>', table: '<img src=x onerror=1>' }]);
    assert.doesNotMatch(h, /<script>|<img src=x/);
  });
});

describe('légende d’une couche PostgreSQL en tuiles', () => {
  it('liste les catégories depuis les statistiques de la base quand Atlas n’a pas les entités', () => {
    const src = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');
    const i = src.indexOf('function buildLayerLegendHtml');
    const corps = src.slice(i, i + 1800);
    assert.match(corps, /valeursDepuisStats\(layer\?\._stats\?\.\[sym\.field\]/, 'sans cela, la légende affiche une pastille unique sous une carte catégorisée');
  });
});

describe('« Comment ça marche » du panneau PostgreSQL', () => {
  it('est un bloc repliable, ouvert seulement sur demande', () => {
    assert.match(htmlAide(), /<details class="pg-aide">/);
    assert.match(htmlAide({ ouvert: true }), /<details class="pg-aide" open>/);
  });
  it('dit les quatre choses à comprendre : la base décide, l’adresse, la lecture seule, ce que le document garde', () => {
    const h = htmlAide();
    assert.match(h, /La base reste la source/);
    assert.match(h, /qu’à une base/);
    assert.match(h, /lecture seule/);
    assert.match(h, /Modifier les données/);
    assert.match(h, /jamais les données ni un mot de passe/);
  });
  it('est monté dans le panneau, ouvert tant qu’on n’est pas connecté', () => {
    const src = readFileSync(new URL('../lib/vue-import-pg.js', import.meta.url), 'utf8');
    assert.match(src, /id="pg-aide">\$\{htmlAide\(\{ ouvert: !etat\.connecte \}\)\}/);
  });
});

describe('état et libellés du panneau PostgreSQL', () => {
  it('passent à la ligne au lieu d’être coupés (couche en direct et table de la base)', () => {
    const html = readFileSync(new URL('../index_v7.html', import.meta.url), 'utf8');
    const regle = html.match(/\.pg-ligne \.layer-meta, \.pg-table \.layer-meta \{([^}]*)\}/);
    assert.ok(regle, 'règle absente');
    assert.match(regle[1], /flex-wrap: wrap/);
    assert.match(regle[1], /white-space: normal/);
    assert.match(regle[1], /overflow: visible/);
    assert.match(html, /\.pg-ligne \.layer-meta > span, \.pg-table \.layer-meta > span \{[^}]*flex-shrink: 1/);
  });
});

describe('un panneau d’import n’est pas recouvert par la liste des couches', () => {
  it('refreshLayersPanelIfOpen et refreshGeoTables se fient au titre affiché, pas au seul module courant', () => {
    const src = readFileSync(new URL('../app_v7.js', import.meta.url), 'utf8');
    assert.match(src, /function panneauCouchesAffiche\(\) \{[^}]*module-title[^}]*'Couches'[^}]*textContent === nom/);
    const rafraichir = src.slice(src.indexOf('function refreshLayersPanelIfOpen()'));
    assert.match(rafraichir.slice(0, 160), /panneauCouchesAffiche\(\)/);
    const geo = src.slice(src.indexOf('async function refreshGeoTables()'));
    assert.match(geo.slice(0, 420), /panneauCouchesAffiche\(\)/);
  });
});

describe('une table à la fois en direct et gardée n’est listée qu’une fois', () => {
  it('demarrerDirecte reprend l’identifiant de la liaison gardée de la même table', () => {
    const src = readFileSync(new URL('../lib/vue-import-pg.js', import.meta.url), 'utf8');
    const i = src.indexOf('function demarrerDirecte(');
    const corps = src.slice(i, i + 1500);
    assert.match(corps, /gristId == null && hote\.liaisons/);
    assert.match(corps, /l\.url === url && l\.connexion === connexion && l\.schema === schema && l\.table === table/);
    assert.match(corps, /gristId = gardee\.gristId; aMemoriser = true/);
    // Adopter l'identifiant ne doit pas sortir la table de la mémoire du document (elle ne reviendrait plus à la réouverture).
    assert.match(src, /filter\(\(d\) => \(d\.gristId == null \|\| d\.aMemoriser\) && d\.url/);
  });
});

describe('index_v7.html — la bulle suit la surface du thème', () => {
  const html = readFileSync(new URL('../index_v7.html', import.meta.url), 'utf8');
  it('le fond de la bulle et la fiche simple prennent --surface (MapLibre les peint en blanc, l’encre d’un thème sombre y disparaît)', () => {
    assert.match(html, /\.maplibregl-popup\.atlas-view-popup \.maplibregl-popup-content,\s*\.maplibregl-popup\.atlas-bulle-popup \.maplibregl-popup-content \{ background: var\(--surface, #fff\); color: var\(--ink/);
  });
  it('la pointe prend la même couleur, quel que soit le côté d’ancrage', () => {
    for (const cote of ['border-bottom-color', 'border-top-color', 'border-right-color', 'border-left-color']) {
      assert.ok(html.includes(`.maplibregl-popup-tip { ${cote}: var(--surface, #fff); }`), cote);
      assert.match(html, new RegExp(`atlas-view-popup[^{]*maplibregl-popup-tip[^{]*[{] ${cote}:`), cote);
    }
  });
});

describe('vue-pg-rendu — la taille d’une table et ce que la personne peut en faire', () => {
  const schemaDe = (t) => ({ schemas: [{ nom: 'm', tables: [{ nom: 't', geometries: [{ colonne: 'g', type: 'Point', srid: 4326 }], ...t }] }] });
  const une = (t, modifiables = null) => listerTables(schemaDe(t), '', modifiables)[0];

  it('une estimation positive est montrée avec « ~ », un compte exact sans', () => {
    assert.equal(texteLignes(une({ lignes_estimees: 500000 })), '~500 000 lignes');
    assert.equal(texteLignes(une({ lignes_estimees: 0, lignes_comptees: 3, lignes_plafonnees: false })), '3 lignes');
    assert.equal(texteLignes(une({ lignes_estimees: -1, lignes_comptees: 1, lignes_plafonnees: false })), '1 ligne');
  });
  it('un compte arrêté au plafond dit « plus de 100 000 »', () => {
    assert.equal(texteLignes(une({ lignes_estimees: 0, lignes_comptees: 100001, lignes_plafonnees: true })), 'plus de 100 000 lignes');
  });
  it('sans estimation ni compte (ancienne base, table étrangère), on n’affirme rien', () => {
    assert.equal(texteLignes(une({ lignes_estimees: 0 })), null);
    assert.equal(texteLignes(une({ lignes_estimees: null, lignes_comptees: null })), null);
  });
  it('l’estimation fiable l’emporte sur un compte : aucun coût côté base, rien à montrer de plus', () => {
    assert.equal(texteLignes(une({ lignes_estimees: 20, lignes_comptees: 99, lignes_plafonnees: false })), '~20 lignes');
  });
  it('« modifiable » suit la personne : déclarée ET peut_ecrire ; faux = « lecture seule pour vous »', () => {
    const decl = (peut) => Object.assign(new Map([['m.t', {}]]), { peutEcrire: peut });
    assert.equal(une({ lignes_estimees: 5 }, decl(true)).modifiable, true);
    assert.equal(une({ lignes_estimees: 5 }, decl(null)).modifiable, true, 'ancien échangeur : comportement d’avant');
    const lecture = une({ lignes_estimees: 5 }, decl(false));
    assert.equal(lecture.modifiable, false);
    assert.equal(lecture.lectureSeulePourMoi, true);
    assert.match(htmlTables([lecture], null), /lecture seule pour vous/);
    assert.equal(une({ lignes_estimees: 5 }, null).lectureSeulePourMoi, false, 'table non déclarée : rien à dire');
  });
  it('la fiche d’une personne en lecture seule ne promet pas de renvoyer ses changements', () => {
    const base = { table: { schema: 'm', table: 't' }, phase: 'pret', couche: null, modifiable: { table: 't' }, lectureSeule: false, sansDocument: false };
    assert.match(htmlApercu({ ...base, lectureSeulePourMoi: false }), /vous pouvez renvoyer vos changements/);
    const sans = htmlApercu({ ...base, lectureSeulePourMoi: true });
    assert.doesNotMatch(sans, /vous pouvez renvoyer/);
    assert.match(sans, /n’avez pas le droit d’y écrire/);
  });
  it('une table sans géométrie, déclarée modifiable mais en lecture seule pour la personne, reste sélectionnable (copie et comparaison)', () => {
    const schema = { schemas: [{ nom: 'ref', tables: [{ nom: 'codes', geometries: [], lignes_estimees: 12 }] }] };
    const decl = (peut) => Object.assign(new Map([['ref.codes', {}]]), { peutEcrire: peut });
    const html = (peut) => htmlTables(listerTables(schema, '', decl(peut)), null);
    assert.doesNotMatch(html(false), /disabled/, 'lecture seule pour vous : on peut la choisir');
    assert.doesNotMatch(html(true), /disabled/);
    assert.match(htmlTables(listerTables(schema, '', null), null), /disabled/, 'une table sans carte et non déclarée reste grisée');
  });
  it('« plafond + 1 » est calculé à un seul endroit, et jamais négatif', () => {
    assert.equal(plancherPlafonne({ lignes: 100001 }), 100000);
    assert.equal(plancherPlafonne({ lignes: 0 }), 0);
    assert.equal(texteLignes({ lignes: 0, lignesPlafonnees: true }), 'plus de 0 lignes');
    const tab = listerTables({ schemas: [{ nom: 'm', tables: [{ nom: 't', geometries: [{}], lignes_estimees: 0, lignes_comptees: 0, lignes_plafonnees: true }] }] }, '', null);
    assert.doesNotMatch(htmlTables(tab, null), /> -1/);
  });
});
