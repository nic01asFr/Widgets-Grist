/**
 * Calage d'une image sur la carte (lib/calage-image.js).
 * node --test projects/Atlas/tests/calage-image.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { caler, versMercator, depuisMercator, pointValide, pointsRequis, ecartEnPixels } from '../lib/calage-image.js';

const L = 1089;
const H = 1179;

/** Fabrique le point carte d'un pixel pour une similitude connue (échelle m/px Mercator, rotation en degrés). */
function vraiePosition(px, py, { echelle, rotation, origine }) {
  const [ox, oy] = versMercator(origine[0], origine[1]);
  const th = (rotation * Math.PI) / 180;
  const u = px;
  const v = -py;
  const mx = ox + echelle * (Math.cos(th) * u - Math.sin(th) * v);
  const my = oy + echelle * (Math.sin(th) * u + Math.cos(th) * v);
  return depuisMercator(mx, my);
}

const VRAI = { echelle: 0.2, rotation: 12, origine: [5.3946, 43.3047] };

function pointsDe(liste, vrai = VRAI) {
  return liste.map(([px, py]) => {
    const [lon, lat] = vraiePosition(px, py, vrai);
    return { px, py, lon, lat };
  });
}

describe('Mercator', () => {
  it("l'aller-retour retombe sur le point de départ", () => {
    const [x, y] = versMercator(5.3946, 43.3047);
    const [lon, lat] = depuisMercator(x, y);
    assert.ok(Math.abs(lon - 5.3946) < 1e-9);
    assert.ok(Math.abs(lat - 43.3047) < 1e-9);
  });
});

describe('pointValide', () => {
  it('accepte un point complet et refuse le reste', () => {
    assert.equal(pointValide({ px: 10, py: 20, lon: 5.4, lat: 43.3 }), true);
    assert.equal(pointValide({ px: 10, py: 20, lon: 5.4 }), false);
    assert.equal(pointValide({ px: NaN, py: 20, lon: 5.4, lat: 43.3 }), false);
    assert.equal(pointValide({ px: 1, py: 2, lon: 200, lat: 43 }), false);
    assert.equal(pointValide({ px: 1, py: 2, lon: 5, lat: 89 }), false);
    assert.equal(pointValide(null), false);
  });
  it('annonce le nombre de points requis', () => {
    assert.equal(pointsRequis('similitude'), 2);
    assert.equal(pointsRequis('affine'), 3);
  });
});

describe('caler — similitude', () => {
  it('retrouve exactement une similitude connue, résidu nul', () => {
    const pts = pointsDe([[135, 95], [945, 95], [540, 1020], [215, 640]]);
    const c = caler(pts, { largeur: L, hauteur: H });
    assert.equal(c.ok, true);
    assert.ok(c.rmse < 1e-6, `rmse ${c.rmse}`);
    assert.ok(Math.abs(c.rotation - 12) < 1e-6);
    // Les 4 coins sont ceux de la vraie transformation.
    const attendus = [[0, 0], [L, 0], [L, H], [0, H]].map(([x, y]) => vraiePosition(x, y, VRAI));
    c.coins.forEach(([lon, lat], i) => {
      assert.ok(Math.abs(lon - attendus[i][0]) < 1e-9, `lon coin ${i}`);
      assert.ok(Math.abs(lat - attendus[i][1]) < 1e-9, `lat coin ${i}`);
    });
  });

  it("l'échelle est en mètres réels par pixel (Mercator corrigé de la latitude)", () => {
    const pts = pointsDe([[0, 0], [1000, 0], [0, 1000]]);
    const c = caler(pts, { largeur: L, hauteur: H });
    const attendu = VRAI.echelle * Math.cos((43.3047 * Math.PI) / 180);
    assert.ok(Math.abs(c.echelle - attendu) / attendu < 1e-3, `${c.echelle} vs ${attendu}`);
  });

  it('deux points suffisent mais préviennent que rien ne vérifie', () => {
    const c = caler(pointsDe([[100, 100], [900, 800]]), { largeur: L, hauteur: H });
    assert.equal(c.ok, true);
    assert.equal(c.avertissements.length, 1);
  });

  it('un seul point est refusé avec un message clair', () => {
    const c = caler(pointsDe([[100, 100]]), { largeur: L, hauteur: H });
    assert.equal(c.ok, false);
    assert.equal(c.raison, 'points-insuffisants');
    assert.match(c.message, /au moins 2 points/);
  });

  it("un point mal placé fait monter son écart, les autres restent bas", () => {
    const pts = pointsDe([[135, 95], [945, 95], [540, 1020], [215, 640], [800, 600]]);
    // On décale le dernier point de 5 m environ vers l'est.
    pts[4].lon += 5 / (111320 * Math.cos((pts[4].lat * Math.PI) / 180));
    const c = caler(pts, { largeur: L, hauteur: H });
    assert.equal(c.ok, true);
    assert.ok(c.pire > 0.5 && c.pire < 5, `pire ${c.pire}`);
    assert.ok(c.rmse > 0.3);
    const px = ecartEnPixels(c);
    assert.ok(px > 0 && Number.isFinite(px));
  });

  it('des points superposés sont refusés, des points alignés restent calables', () => {
    const memePoint = [{ px: 10, py: 10, lon: 5.4, lat: 43.3 }, { px: 10, py: 10, lon: 5.4001, lat: 43.3001 }];
    assert.equal(caler(memePoint, { largeur: L, hauteur: H }).raison, 'points-superposes');
    const memeLieu = [{ px: 10, py: 10, lon: 5.4, lat: 43.3 }, { px: 500, py: 600, lon: 5.4, lat: 43.3 }];
    assert.equal(caler(memeLieu, { largeur: L, hauteur: H }).raison, 'points-superposes');
    // Trois points alignés suffisent à une similitude : échelle et rotation restent déterminées.
    const alignes = caler(pointsDe([[0, 0], [500, 500], [1000, 1000]]), { largeur: L, hauteur: H });
    assert.equal(alignes.ok, true);
    assert.ok(alignes.rmse < 1e-6);
  });
});

describe('caler — affine', () => {
  it('retrouve une déformation affine (étirement) sans résidu', () => {
    // Même similitude, mais l'axe vertical est étiré de 10 %.
    const pts = pointsDe([[135, 95], [945, 95], [540, 1020], [215, 640]], VRAI).map((p) => ({ ...p }));
    const etire = pointsDe([[135, 95], [945, 95], [540, 1020], [215, 640]].map(([x, y]) => [x, y * 1.1]), VRAI);
    const donnees = pts.map((p, i) => ({ px: p.px, py: p.py, lon: etire[i].lon, lat: etire[i].lat }));
    const c = caler(donnees, { largeur: L, hauteur: H, modele: 'affine' });
    assert.equal(c.ok, true);
    assert.ok(c.rmse < 1e-6, `rmse ${c.rmse}`);
    // La similitude, elle, ne sait pas absorber cet étirement.
    const s = caler(donnees, { largeur: L, hauteur: H, modele: 'similitude' });
    assert.ok(s.rmse > 1, `rmse similitude ${s.rmse}`);
  });

  it('exige trois points non alignés', () => {
    const deux = caler(pointsDe([[0, 0], [900, 700]]), { largeur: L, hauteur: H, modele: 'affine' });
    assert.equal(deux.raison, 'points-insuffisants');
    const alignes = caler(pointsDe([[0, 0], [400, 400], [900, 900]]), { largeur: L, hauteur: H, modele: 'affine' });
    assert.equal(alignes.raison, 'points-alignes');
  });

  it("refuse une image retournée comme dans un miroir", () => {
    // Trois points dont l'orientation côté carte est inversée par rapport à l'image.
    const base = pointsDe([[100, 100], [900, 100], [500, 900]]);
    const miroir = base.map((p, i) => ({ ...p, lon: 2 * 5.3946 - base[i].lon }));
    const c = caler(miroir, { largeur: L, hauteur: H, modele: 'affine' });
    assert.equal(c.ok, false);
    assert.equal(c.raison, 'image-retournee');
  });
});

describe('caler — entrées invalides', () => {
  it("refuse une taille d'image inconnue, un modèle inconnu et un point illisible", () => {
    const pts = pointsDe([[0, 0], [900, 700]]);
    assert.equal(caler(pts, {}).raison, 'taille-image');
    assert.equal(caler(pts, { largeur: L, hauteur: H, modele: 'homographie' }).raison, 'modele-inconnu');
    assert.equal(caler([{ px: 1 }, ...pts], { largeur: L, hauteur: H }).raison, 'point-invalide');
    assert.equal(caler(null, { largeur: L, hauteur: H }).raison, 'point-invalide');
  });
});

describe('calage-image — poids des points', () => {
  it("un point de poids faible cède devant les autres", async () => {
    const { caler: c, versMercator: vm, depuisMercator: dm } = await import('../lib/calage-image.js');
    const verite = (px, py) => { const [ox, oy] = vm(5.39, 43.3); return dm(ox + 0.25 * px, oy - 0.25 * py); };
    const bons = [[0, 0], [800, 0], [0, 600]].map(([px, py]) => ({ px, py, lon: verite(px, py)[0], lat: verite(px, py)[1] }));
    const faux = { px: 800, py: 600, lon: verite(800, 600)[0] + 0.0004, lat: verite(800, 600)[1] };
    const egal = c([...bons, faux], { largeur: 800, hauteur: 600 });
    const leger = c([...bons, { ...faux, poids: 0.05 }], { largeur: 800, hauteur: 600 });
    const ref = c(bons, { largeur: 800, hauteur: 600 });
    const dist = (a, b) => Math.hypot(a.coins[0][0] - b.coins[0][0], a.coins[0][1] - b.coins[0][1]);
    assert.ok(dist(leger, ref) < dist(egal, ref) / 5);
  });
});
