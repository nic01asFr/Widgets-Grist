/**
 * Réglages d'affichage d'un raster (lib/raster-reglages.js).
 * node --test projects/Atlas/tests/raster-reglages.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAUT, normaliser, modifie, peintureRaster, couleurDuPapier, rendrePapierTransparent } from '../lib/raster-reglages.js';

describe('normaliser', () => {
  it('rend les valeurs par défaut pour rien, et écarte les inconnues', () => {
    const r = normaliser(undefined);
    assert.equal(r.opacite, 0.8);
    assert.equal(r.luminosite, 0);
    assert.equal(r.pixelsNets, false);
    assert.equal(r.papier.actif, false);
    assert.equal('inconnu' in normaliser({ inconnu: 1 }), false);
  });
  it('ramène les valeurs dans leurs bornes et refuse le non numérique', () => {
    const r = normaliser({ opacite: 5, luminosite: -9, contraste: 'x', teinte: 400, papier: { tolerance: 500, couleur: [1, 2, 300] } });
    assert.equal(r.opacite, 1);
    assert.equal(r.luminosite, -1);
    assert.equal(r.contraste, 0);
    assert.equal(r.teinte, 360);
    assert.equal(r.papier.tolerance, 100);
    assert.equal(r.papier.couleur, null);
  });
  it("l'opacité de départ est celle qu'on donne (1 pour un fond de tuiles)", () => {
    assert.equal(normaliser({}, { ...DEFAUT, opacite: 1 }).opacite, 1);
  });
});

describe('modifie', () => {
  it("ne s'allume que si un réglage a bougé", () => {
    assert.equal(modifie({}), false);
    assert.equal(modifie({ opacite: 0.5 }), true);
    assert.equal(modifie({ pixelsNets: true }), true);
    assert.equal(modifie({ papier: { actif: true } }), true);
    assert.equal(modifie({ opacite: 1 }, { ...DEFAUT, opacite: 1 }), false);
  });
});

describe('peintureRaster', () => {
  it('traduit la luminosité en plancher ou en plafond', () => {
    const clair = peintureRaster({ luminosite: 0.4 });
    assert.equal(clair['raster-brightness-min'], 0.4);
    assert.equal(clair['raster-brightness-max'], 1);
    const sombre = peintureRaster({ luminosite: -0.4 });
    assert.equal(sombre['raster-brightness-min'], 0);
    assert.ok(Math.abs(sombre['raster-brightness-max'] - 0.6) < 1e-9);
  });
  it('porte opacité, contraste, saturation, teinte et échantillonnage', () => {
    const p = peintureRaster({ opacite: 0.3, contraste: 0.5, saturation: -1, teinte: 90, pixelsNets: true });
    assert.equal(p['raster-opacity'], 0.3);
    assert.equal(p['raster-contrast'], 0.5);
    assert.equal(p['raster-saturation'], -1);
    assert.equal(p['raster-hue-rotate'], 90);
    assert.equal(p['raster-resampling'], 'nearest');
    assert.equal(peintureRaster({})['raster-resampling'], 'linear');
  });
});

/** Fabrique une image RGBA : fond de papier, avec un trait sombre au centre. */
function scan(largeur, hauteur, papier = [250, 235, 215]) {
  const d = new Uint8ClampedArray(largeur * hauteur * 4);
  for (let i = 0; i < largeur * hauteur; i++) { d[i * 4] = papier[0]; d[i * 4 + 1] = papier[1]; d[i * 4 + 2] = papier[2]; d[i * 4 + 3] = 255; }
  const cx = largeur >> 1; const cy = hauteur >> 1;
  for (let k = -3; k <= 3; k++) { const i = (cy * largeur + cx + k) * 4; d[i] = 20; d[i + 1] = 20; d[i + 2] = 20; }
  return d;
}

describe('couleurDuPapier', () => {
  it('lit la couleur du pourtour, pas celle du dessin', () => {
    assert.deepEqual(couleurDuPapier(scan(100, 100), 100, 100), [250, 235, 215]);
  });
  it('refuse ce qui est illisible', () => {
    assert.equal(couleurDuPapier(null, 10, 10), null);
    assert.equal(couleurDuPapier(new Uint8ClampedArray(4), 10, 10), null);
  });
});

describe('rendrePapierTransparent', () => {
  it('rend le papier transparent et garde le trait opaque', () => {
    const d = scan(100, 100);
    rendrePapierTransparent(d, [250, 235, 215], 18);
    assert.equal(d[3], 0, 'coin : papier');
    const cx = 50; const cy = 50;
    assert.equal(d[(cy * 100 + cx) * 4 + 3], 255, 'centre : trait');
  });
  it('adoucit la transition : un gris moyen est à demi transparent', () => {
    const d = new Uint8ClampedArray([180, 165, 145, 255]);
    rendrePapierTransparent(d, [250, 235, 215], 18);
    assert.ok(d[3] > 0 && d[3] < 255, `alpha ${d[3]}`);
  });
  it("la tolérance à zéro ne retire que le papier exact", () => {
    const d = new Uint8ClampedArray([250, 235, 215, 255, 249, 235, 215, 255]);
    rendrePapierTransparent(d, [250, 235, 215], 0);
    assert.equal(d[3], 0);
    assert.ok(d[7] > 0, 'un pixel presque pareil reste (en partie) visible');
  });
  it("ne fait rien sans couleur de papier valide", () => {
    const d = scan(4, 4);
    const avant = Array.from(d);
    rendrePapierTransparent(d, null);
    assert.deepEqual(Array.from(d), avant);
  });
});
