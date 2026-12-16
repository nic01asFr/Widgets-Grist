/**
 * Couche « image calée » (lib/couche-image.js).
 * node --test projects/Atlas/tests/couche-image.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  coucheImageCalee, sourceImage, serialiserImage, restaurerImage, urlImageValide, coinsValides,
  empriseDesCoins, tailleReduite,
} from '../lib/couche-image.js';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const POINTS = [
  { px: 0, py: 0, lon: 5.3946, lat: 43.3050 },
  { px: 1000, py: 0, lon: 5.3958, lat: 43.3050 },
  { px: 1000, py: 1000, lon: 5.3958, lat: 43.3041 },
];

describe('urlImageValide', () => {
  it('accepte une donnée intégrée, https et localhost, refuse le reste', () => {
    assert.equal(urlImageValide(PNG), true);
    assert.equal(urlImageValide('https://exemple.fr/plan.png'), true);
    assert.equal(urlImageValide('http://localhost:8766/plan.png'), true);
    assert.equal(urlImageValide('http://exemple.fr/plan.png'), false);
    assert.equal(urlImageValide('javascript:alert(1)'), false);
    assert.equal(urlImageValide('data:text/html;base64,PGgxPg=='), false);
    assert.equal(urlImageValide('data:image/svg+xml;base64,PHN2Zz4='), false);
    assert.equal(urlImageValide(''), false);
    assert.equal(urlImageValide(null), false);
  });
});

describe('coucheImageCalee', () => {
  it("fabrique une couche sans entités, à l'emprise des coins", () => {
    const r = coucheImageCalee({ nom: 'Palais Longchamp', url: PNG, largeur: 1000, hauteur: 1000, points: POINTS });
    assert.equal(r.ok, true);
    const c = r.couche;
    assert.equal(c._raster, true);
    assert.equal(c.geometryType, 'Raster');
    assert.equal(c.geojson, null);
    assert.equal(c.id, 'image-palais-longchamp');
    assert.equal(c.opacity, 0.8);
    assert.equal(coinsValides(c._imageCalee.coins), true);
    const [o, s, e, n] = c._bboxDeclaree;
    assert.ok(o < e && s < n);
    assert.deepEqual(c._bboxDeclaree, empriseDesCoins(c._imageCalee.coins));
  });

  it("refuse une adresse d'image non sûre et un calage impossible, avec la raison", () => {
    assert.equal(coucheImageCalee({ nom: 'x', url: 'http://exemple.fr/a.png', largeur: 10, hauteur: 10, points: POINTS }).raison, 'url-invalide');
    const un = coucheImageCalee({ nom: 'x', url: PNG, largeur: 1000, hauteur: 1000, points: POINTS.slice(0, 1) });
    assert.equal(un.ok, false);
    assert.equal(un.raison, 'points-insuffisants');
  });

  it("borne l'opacité entre 0 et 1 et accepte un identifiant propre", () => {
    const r = coucheImageCalee({ id: 'mon_plan', nom: 'x', url: PNG, largeur: 1000, hauteur: 1000, points: POINTS, opacite: 7 });
    assert.equal(r.couche.opacity, 1);
    assert.equal(r.couche.id, 'mon_plan');
    const mauvais = coucheImageCalee({ id: 'a b/c', nom: 'Étage 2', url: PNG, largeur: 1000, hauteur: 1000, points: POINTS });
    assert.equal(mauvais.couche.id, 'image-etage-2');
  });
});

describe('sourceImage', () => {
  it("donne à MapLibre une source image : haut-gauche, haut-droit, bas-droit, bas-gauche", () => {
    const { couche } = coucheImageCalee({ nom: 'x', url: PNG, largeur: 1000, hauteur: 1000, points: POINTS });
    const s = sourceImage(couche);
    assert.equal(s.type, 'image');
    assert.equal(s.url, PNG);
    assert.equal(s.coordinates.length, 4);
    // Le haut est au nord du bas : la latitude du coin haut-gauche dépasse celle du bas-gauche.
    assert.ok(s.coordinates[0][1] > s.coordinates[3][1]);
    // La droite est à l'est de la gauche.
    assert.ok(s.coordinates[1][0] > s.coordinates[0][0]);
  });
  it('rend null pour une couche qui n\'en est pas une', () => {
    assert.equal(sourceImage({}), null);
    assert.equal(sourceImage(null), null);
  });
});

describe('serialiser / restaurer', () => {
  it('garde les points, pas seulement les coins, et retombe sur la même couche', () => {
    const { couche } = coucheImageCalee({ nom: 'Plan', url: PNG, largeur: 1000, hauteur: 1000, points: POINTS, opacite: 0.5 });
    couche.visible = false;
    const garde = JSON.parse(JSON.stringify(serialiserImage(couche)));
    assert.equal(garde.points.length, 3);
    assert.equal('coins' in garde, false);
    const r = restaurerImage(garde);
    assert.equal(r.ok, true);
    assert.equal(r.couche.visible, false);
    assert.equal(r.couche.opacity, 0.5);
    assert.deepEqual(r.couche._imageCalee.coins, couche._imageCalee.coins);
  });
  it('refuse une donnée absente ou abîmée sans lever d\'exception', () => {
    assert.equal(restaurerImage(null).ok, false);
    assert.equal(restaurerImage({ nom: 'x', url: PNG, largeur: 10, hauteur: 10, points: 'non' }).ok, false);
    assert.equal(serialiserImage({}), null);
  });
});

describe('tailleReduite', () => {
  it('ne touche pas une image qui tient, réduit les autres en gardant la proportion', () => {
    assert.equal(tailleReduite(1089, 1179), null);
    assert.deepEqual(tailleReduite(8192, 4096), { largeur: 4096, hauteur: 2048 });
    assert.deepEqual(tailleReduite(3000, 6000, 3000), { largeur: 1500, hauteur: 3000 });
    assert.equal(tailleReduite(0, 10), null);
  });
});
