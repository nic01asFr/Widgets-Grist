/**
 * Zoom et visée sur l'image à caler (lib/calage-zoom.js).
 * node --test projects/Atlas/tests/calage-zoom.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { limiterZoom, echelleAjustee, pixelSousLeCurseur, zoomerAutour, distance, fondDeLoupe, ZOOM_MIN, ZOOM_MAX } from '../lib/calage-zoom.js';

const L = 1089;
const H = 1179;

describe('pixelSousLeCurseur', () => {
  it("vise le même pixel quelle que soit la taille affichée de l'image", () => {
    // L'image occupe 400 px à l'écran, puis 1600 px (zoom ×4) : le point au tiers de la largeur est le même pixel.
    const petit = { left: 20, top: 100, width: 400, height: 400 * (H / L) };
    const grand = { left: -300, top: -50, width: 1600, height: 1600 * (H / L) };
    const a = pixelSousLeCurseur(petit, 20 + 400 / 3, 100 + (400 * (H / L)) / 4, L, H);
    const b = pixelSousLeCurseur(grand, -300 + 1600 / 3, -50 + (1600 * (H / L)) / 4, L, H);
    assert.ok(Math.abs(a.px - L / 3) < 1e-9 && Math.abs(a.py - H / 4) < 1e-9);
    assert.ok(Math.abs(b.px - a.px) < 1e-9 && Math.abs(b.py - a.py) < 1e-9);
  });
  it("tient compte du défilement : un rectangle décalé hors écran donne le bon pixel", () => {
    const decale = { left: -800, top: -200, width: 1600, height: 1600 };
    const p = pixelSousLeCurseur(decale, 0, 0, 1000, 1000);
    assert.equal(Math.round(p.px), 500);
    assert.equal(Math.round(p.py), 125);
  });
  it("rend null hors de l'image ou sans rectangle lisible", () => {
    const r = { left: 0, top: 0, width: 100, height: 100 };
    assert.equal(pixelSousLeCurseur(r, 150, 50, L, H), null);
    assert.equal(pixelSousLeCurseur(r, -1, 50, L, H), null);
    assert.equal(pixelSousLeCurseur({ left: 0, top: 0, width: 0, height: 0 }, 1, 1, L, H), null);
    assert.equal(pixelSousLeCurseur(null, 1, 1, L, H), null);
  });
});

describe('zoomerAutour', () => {
  it('garde fixe le point de l\'image sous le curseur', () => {
    const etat = { largeur: 400, hauteur: 433, defilementX: 0, defilementY: 0 };
    const curseur = { x: 150, y: 120 };
    const z = zoomerAutour(etat, 3, curseur, { min: 100, max: 4000 });
    // Fraction de l'image sous le curseur, avant et après.
    const avant = [(etat.defilementX + curseur.x) / etat.largeur, (etat.defilementY + curseur.y) / etat.hauteur];
    const apres = [(z.defilementX + curseur.x) / z.largeur, (z.defilementY + curseur.y) / z.hauteur];
    assert.ok(Math.abs(avant[0] - apres[0]) < 1e-9);
    assert.ok(Math.abs(avant[1] - apres[1]) < 1e-9);
    assert.equal(z.largeur, 1200);
    assert.ok(Math.abs(z.hauteur - 1299) < 1e-9);
  });
  it("tient compte d'un défilement déjà fait", () => {
    const etat = { largeur: 1200, hauteur: 1299, defilementX: 300, defilementY: 200 };
    const curseur = { x: 100, y: 80 };
    const z = zoomerAutour(etat, 0.5, curseur, { min: 100, max: 4000 });
    assert.ok(Math.abs((300 + 100) / 1200 - (z.defilementX + 100) / z.largeur) < 1e-9);
  });
  it("respecte les bornes : jamais en dessous du minimum ni au-delà du maximum", () => {
    const etat = { largeur: 400, hauteur: 400, defilementX: 0, defilementY: 0 };
    assert.equal(zoomerAutour(etat, 100, { x: 0, y: 0 }, { min: 200, max: 1000 }).largeur, 1000);
    assert.equal(zoomerAutour(etat, 0.01, { x: 0, y: 0 }, { min: 200, max: 1000 }).largeur, 200);
  });
  it("ne rend jamais un défilement négatif", () => {
    const z = zoomerAutour({ largeur: 400, hauteur: 400, defilementX: 0, defilementY: 0 }, 0.5, { x: 390, y: 390 }, { min: 100, max: 1000 });
    assert.ok(z.defilementX >= 0 && z.defilementY >= 0);
  });
  it("ignore un facteur ou un curseur illisible", () => {
    const etat = { largeur: 400, hauteur: 400, defilementX: 0, defilementY: 0 };
    assert.equal(zoomerAutour(etat, 0, { x: 1, y: 1 }), etat);
    assert.equal(zoomerAutour(etat, 2, null), etat);
  });
});

describe('echelleAjustee, limiterZoom, distance, loupe', () => {
  it("ajuste l'image entière à la zone sans l'agrandir au-delà de sa taille", () => {
    assert.ok(Math.abs(echelleAjustee(380, 300, L, H) - 300 / H) < 1e-9);
    assert.equal(echelleAjustee(5000, 5000, 100, 100), 1);
    assert.equal(echelleAjustee(0, 0, L, H), 1);
  });
  it('borne le zoom', () => {
    assert.equal(limiterZoom(1000), ZOOM_MAX);
    assert.equal(limiterZoom(0.001), ZOOM_MIN);
    assert.equal(limiterZoom(NaN), 1);
  });
  it('mesure la distance de deux contacts', () => {
    assert.equal(distance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
  });
  it('la loupe centre le point visé dans son cercle', () => {
    const f = fondDeLoupe({ affichee: { largeur: 400, hauteur: 433 }, x: 100, y: 50, grossissement: 4, rayon: 55 });
    assert.equal(f.taille, '1600px 1732px');
    assert.equal(f.position, '-345px -145px');
  });
});
