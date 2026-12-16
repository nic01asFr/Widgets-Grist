/**
 * Images calées dans le document (lib/images-document.js).
 * node --test projects/Atlas/tests/images-document.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TABLE, COLONNES, empreinteImage, genreImage, octetsDepuisDataUrl, nomFichier, ligneDepuisImage,
  lignesDepuisTable, idPieceJointe, planEcriture, imageDepuisLigne, actionsDuPlan, typeImageDepuisOctets,
} from '../lib/images-document.js';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const POINTS = [
  { px: 100, py: 100, lon: 5.4, lat: 43.3 },
  { px: 900, py: 900, lon: 5.401, lat: 43.299, poids: 0.15 },
];

function image(extra = {}) {
  return {
    id: 'image-palais', nom: 'Palais Longchamp', visible: true, opacite: 0.8,
    reglages: { luminosite: 0.1 }, url: PNG, largeur: 1089, hauteur: 1179, modele: 'similitude', points: POINTS, ...extra,
  };
}

/** Une ligne telle que Grist la rend après l'écriture d'une image. */
function ligneEcrite(img, id = 7, piece = 21) {
  return { id, ...ligneDepuisImage(img), Image: piece ? ['L', piece] : null };
}

describe('schéma', () => {
  it('une table nommée Atlas_Images avec une pièce jointe', () => {
    assert.equal(TABLE, 'Atlas_Images');
    assert.ok(COLONNES.some((c) => c.id === 'Image' && c.type === 'Attachments'));
    assert.equal(new Set(COLONNES.map((c) => c.id)).size, COLONNES.length);
  });
});

describe('genre et empreinte', () => {
  it('donnée intégrée en pièce jointe, https en adresse, blob jamais', () => {
    assert.equal(genreImage(PNG), 'piece-jointe');
    assert.equal(genreImage('https://exemple.org/plan.jpg'), 'adresse');
    assert.equal(genreImage('http://localhost:8770/plan.jpg'), 'adresse');
    assert.equal(genreImage('blob:https://x/abc'), 'aucune');
    assert.equal(genreImage('http://distant.example/plan.jpg'), 'aucune');
    assert.equal(genreImage(''), 'aucune');
    assert.equal(genreImage(null), 'aucune');
  });
  it("l'empreinte change avec l'image et se répète à l'identique", () => {
    const b = PNG.slice(0, -8) + 'AAAAAAAA';
    assert.equal(empreinteImage(PNG), empreinteImage(PNG));
    assert.notEqual(empreinteImage(PNG), empreinteImage(b));
  });
  it('rend les octets et le type d une donnée intégrée', () => {
    const o = octetsDepuisDataUrl(PNG);
    assert.equal(o.type, 'image/png');
    assert.equal(o.octets[0], 0x89);
    assert.equal(o.octets[1], 0x50);
    assert.equal(octetsDepuisDataUrl('https://x/y.png'), null);
  });
  it('reconnaît une image à ses octets, et refuse le reste', () => {
    const o = octetsDepuisDataUrl(PNG).octets;
    assert.equal(typeImageDepuisOctets(o), 'image/png');
    assert.equal(typeImageDepuisOctets(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), 'image/jpeg');
    assert.equal(typeImageDepuisOctets(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0, 0, 0, 0, 0])), 'image/gif');
    assert.equal(typeImageDepuisOctets(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])), 'image/webp');
    assert.equal(typeImageDepuisOctets(new TextEncoder().encode('<html><body>erreur</body></html>')), null);
    assert.equal(typeImageDepuisOctets(new Uint8Array(3)), null);
    assert.equal(typeImageDepuisOctets(null), null);
  });
  it("le nom du fichier versé n'a ni accent ni caractère d'en-tête", () => {
    assert.equal(nomFichier('Plan « Palais » 1925', 'image/jpeg'), 'Plan-Palais-1925.jpg');
    assert.equal(nomFichier('', 'image/png'), 'image.png');
    assert.equal(nomFichier('é"\r\n', 'image/webp'), 'e.webp');
  });
});

describe('ligne depuis une image', () => {
  it('garde les points avec leur poids, sans y mettre l image', () => {
    const l = ligneDepuisImage(image());
    assert.equal(l.Cle, 'image-palais');
    assert.equal(l.Adresse, '');
    assert.equal(l.Empreinte, empreinteImage(PNG));
    assert.deepEqual(JSON.parse(l.Points), POINTS);
    assert.deepEqual(JSON.parse(l.Reglages), { luminosite: 0.1 });
    assert.ok(!('Image' in l));
    assert.ok(!JSON.stringify(l).includes('base64'));
  });
  it("une adresse https se garde telle quelle, sans empreinte", () => {
    const l = ligneDepuisImage(image({ url: 'https://exemple.org/plan.jpg' }));
    assert.equal(l.Adresse, 'https://exemple.org/plan.jpg');
    assert.equal(l.Empreinte, '');
  });
  it('un modèle inconnu retombe sur la similitude', () => {
    assert.equal(ligneDepuisImage(image({ modele: 'perspective' })).Modele, 'similitude');
    assert.equal(ligneDepuisImage(image({ modele: 'affine' })).Modele, 'affine');
  });
});

describe('lecture de la table', () => {
  it('passe du colonaire aux lignes', () => {
    const l = lignesDepuisTable({ id: [3, 5], Cle: ['a', 'b'], Nom: ['A', 'B'] });
    assert.deepEqual(l, [{ id: 3, Cle: 'a', Nom: 'A' }, { id: 5, Cle: 'b', Nom: 'B' }]);
    assert.deepEqual(lignesDepuisTable(null), []);
  });
  it("lit l'identifiant d'une pièce jointe sous ses formes", () => {
    assert.equal(idPieceJointe(['L', 12]), 12);
    assert.equal(idPieceJointe([12]), 12);
    assert.equal(idPieceJointe(12), 12);
    assert.equal(idPieceJointe(['L']), null);
    assert.equal(idPieceJointe(null), null);
    assert.equal(idPieceJointe(''), null);
  });
});

describe('plan d écriture', () => {
  it('une image nouvelle : une ligne et un versement', () => {
    const p = planEcriture([image()], [], new Set());
    assert.equal(p.ajouts.length, 1);
    assert.equal(p.ajouts[0].televerser, true);
    assert.equal(p.misesAJour.length + p.retraits.length, 0);
  });
  it("une adresse https : une ligne, aucun versement", () => {
    const p = planEcriture([image({ url: 'https://exemple.org/plan.jpg' })], [], new Set());
    assert.equal(p.ajouts[0].televerser, false);
  });
  it('rien n a changé : rien à écrire, rien à reverser', () => {
    const p = planEcriture([image()], [ligneEcrite(image())], new Set(['image-palais']));
    assert.equal(p.inchangees, 1);
    assert.deepEqual([p.ajouts.length, p.misesAJour.length, p.retraits.length], [0, 0, 0]);
  });
  it("un repère déplacé met la ligne à jour SANS reverser l'image", () => {
    const deplace = image({ points: [{ ...POINTS[0], lon: 5.4005 }, POINTS[1]] });
    const p = planEcriture([deplace], [ligneEcrite(image())], new Set(['image-palais']));
    assert.equal(p.misesAJour.length, 1);
    assert.equal(p.misesAJour[0].televerser, false);
    assert.equal(p.misesAJour[0].rowId, 7);
  });
  it("une image remplacée est reversée", () => {
    const autre = PNG.slice(0, -8) + 'AAAAAAAA';
    const p = planEcriture([image({ url: autre })], [ligneEcrite(image())], new Set(['image-palais']));
    assert.equal(p.misesAJour[0].televerser, true);
  });
  it("une ligne sans pièce jointe (versement échoué) est reversée", () => {
    const p = planEcriture([image()], [ligneEcrite(image(), 7, null)], new Set(['image-palais']));
    assert.equal(p.misesAJour[0].televerser, true);
  });
  it('une couche retirée dans la session retire sa ligne', () => {
    const p = planEcriture([], [ligneEcrite(image())], new Set(['image-palais']));
    assert.deepEqual(p.retraits, [7]);
  });
  it("une ligne qu'Atlas n'a pas lue n'est JAMAIS retirée", () => {
    const p = planEcriture([], [ligneEcrite(image())], new Set());
    assert.deepEqual(p.retraits, []);
  });
  it("une image sans adresse durable n'est pas écrite, et on le dit", () => {
    const p = planEcriture([image({ url: 'blob:https://x/abc' })], [], new Set());
    assert.equal(p.ajouts.length, 0);
    assert.equal(p.ignorees.length, 1);
    assert.match(p.ignorees[0].raison, /durable/);
  });
  it('un doublon de clé connu est retiré, le premier est gardé', () => {
    const l = [ligneEcrite(image(), 7), ligneEcrite(image(), 9)];
    const p = planEcriture([image()], l, new Set(['image-palais']));
    assert.equal(p.inchangees, 1);
    assert.deepEqual(p.retraits, [9]);
  });
  it('une clé illisible est ignorée, pas écrite', () => {
    const p = planEcriture([image({ id: 'a b;c' })], [], new Set());
    assert.equal(p.ajouts.length, 0);
    assert.equal(p.ignorees.length, 1);
  });
});

describe('actions Grist', () => {
  it("pose la pièce jointe versée et rien d'autre", () => {
    const plan = planEcriture([image()], [], new Set());
    const a = actionsDuPlan(plan, new Map([['image-palais', 55]]));
    assert.equal(a.length, 1);
    assert.deepEqual(a[0].slice(0, 3), ['AddRecord', TABLE, null]);
    assert.deepEqual(a[0][3].Image, ['L', 55]);
  });
  it("une mise à jour sans nouveau versement ne touche pas la colonne Image", () => {
    const deplace = image({ points: [{ ...POINTS[0], lon: 5.4005 }, POINTS[1]] });
    const plan = planEcriture([deplace], [ligneEcrite(image())], new Set(['image-palais']));
    const a = actionsDuPlan(plan);
    assert.equal(a[0][0], 'UpdateRecord');
    assert.ok(!('Image' in a[0][3]));
  });
  it('les retraits deviennent des RemoveRecord', () => {
    const plan = planEcriture([], [ligneEcrite(image())], new Set(['image-palais']));
    assert.deepEqual(actionsDuPlan(plan), [['RemoveRecord', TABLE, 7]]);
  });
});

describe('image depuis une ligne', () => {
  it('relit une ligne écrite par Atlas, pièce jointe désignée', () => {
    const r = imageDepuisLigne(ligneEcrite(image()));
    assert.equal(r.ok, true);
    assert.equal(r.pieceJointe, 21);
    assert.equal(r.image.id, 'image-palais');
    assert.equal(r.image.url, null);
    assert.deepEqual(r.image.points, POINTS);
    assert.equal(r.image.largeur, 1089);
    assert.deepEqual(r.image.reglages, { luminosite: 0.1 });
  });
  it("une adresse https vaut l'image, sans pièce jointe", () => {
    const r = imageDepuisLigne(ligneEcrite(image({ url: 'https://exemple.org/plan.jpg' }), 7, null));
    assert.equal(r.ok, true);
    assert.equal(r.pieceJointe, null);
    assert.equal(r.image.url, 'https://exemple.org/plan.jpg');
  });
  it("refuse, en le disant, une ligne qu'on ne peut pas restaurer", () => {
    const base = ligneEcrite(image());
    const cas = [
      [{ ...base, Cle: 'a b' }, /Clé/],
      [{ ...base, Points: 'pas du json' }, /repères/],
      [{ ...base, Points: '[]' }, /deux repères/],
      [{ ...base, Largeur: 0 }, /taille/],
      [{ ...base, Image: null }, /ni versée/],
      [{ ...base, Adresse: 'javascript:alert(1)', Image: null }, /adresse/],
      [{ ...base, Adresse: 'http://distant.example/p.jpg', Image: null }, /adresse/],
    ];
    for (const [ligne, motif] of cas) {
      const r = imageDepuisLigne(ligne);
      assert.equal(r.ok, false);
      assert.match(r.message, motif);
    }
  });
  it('des réglages illisibles retombent sur les défauts, sans refuser la ligne', () => {
    const r = imageDepuisLigne({ ...ligneEcrite(image()), Reglages: '{pas json' });
    assert.equal(r.ok, true);
    assert.deepEqual(r.image.reglages, {});
  });
  it('un modèle inconnu se lit comme similitude', () => {
    assert.equal(imageDepuisLigne({ ...ligneEcrite(image()), Modele: 'x' }).image.modele, 'similitude');
  });
});
