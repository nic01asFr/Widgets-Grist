/**
 * Séance de calage (lib/calage-seance.js).
 * node --test projects/Atlas/tests/calage-seance.test.js
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SeanceCalage } from '../lib/calage-seance.js';
import { versMercator, depuisMercator } from '../lib/calage-image.js';

const L = 1000;
const H = 1000;

/** Position carte d'un pixel pour une similitude connue : 0,2 m/px, tournée de 12°. */
function carteDe(px, py) {
  const [ox, oy] = versMercator(5.3946, 43.3047);
  const th = (12 * Math.PI) / 180;
  const u = px;
  const v = -py;
  return depuisMercator(ox + 0.2 * (Math.cos(th) * u - Math.sin(th) * v), oy + 0.2 * (Math.sin(th) * u + Math.cos(th) * v));
}

function poser(s, px, py) {
  const [lon, lat] = carteDe(px, py);
  assert.equal(s.poserSurImage(px, py), true);
  assert.equal(s.poserSurCarte(lon, lat), true);
}

describe('SeanceCalage — le geste', () => {
  it("attend l'image d'abord, puis la carte, puis revient à l'image", () => {
    const s = new SeanceCalage({ largeur: L, hauteur: H });
    assert.equal(s.attente, 'image');
    s.poserSurImage(100, 100);
    assert.equal(s.attente, 'carte');
    s.poserSurCarte(5.39, 43.3);
    assert.equal(s.attente, 'image');
    assert.equal(s.points.length, 1);
  });

  it("ignore un clic carte sans repère d'image, et un repère hors de l'image", () => {
    const s = new SeanceCalage({ largeur: L, hauteur: H });
    assert.equal(s.poserSurCarte(5.39, 43.3), false);
    assert.equal(s.poserSurImage(-1, 5), false);
    assert.equal(s.poserSurImage(5, H + 1), false);
    assert.equal(s.poserSurImage(NaN, 5), false);
    assert.equal(s.points.length, 0);
  });

  it("un second clic sur l'image remplace le repère en attente, 'annuler' le retire", () => {
    const s = new SeanceCalage({ largeur: L, hauteur: H });
    s.poserSurImage(10, 10);
    s.poserSurImage(20, 30);
    assert.deepEqual(s.pixelEnAttente, { px: 20, py: 30 });
    s.annulerEnAttente();
    assert.equal(s.attente, 'image');
  });

  it("'reprendre' retire une paire et attend une nouvelle position carte pour le même repère", () => {
    const s = new SeanceCalage({ largeur: L, hauteur: H });
    poser(s, 100, 100);
    poser(s, 800, 700);
    assert.equal(s.reprendre(0), true);
    assert.equal(s.points.length, 1);
    assert.deepEqual(s.pixelEnAttente, { px: 100, py: 100 });
    assert.equal(s.reprendre(9), false);
  });

  it('retire un point et refuse un indice inconnu', () => {
    const s = new SeanceCalage({ largeur: L, hauteur: H });
    poser(s, 100, 100);
    assert.equal(s.retirer(5), false);
    assert.equal(s.retirer(0), true);
    assert.equal(s.points.length, 0);
  });
});

describe('SeanceCalage — déplacer un repère posé', () => {
  it("le déplacement sur l'image recalcule le calage et reste dans l'image", () => {
    const s = new SeanceCalage({ largeur: L, hauteur: H });
    poser(s, 100, 100); poser(s, 900, 800); poser(s, 200, 900);
    assert.equal(s.vue().qualite, 'bon');
    assert.equal(s.deplacerSurImage(2, 600, 900), true);
    assert.equal(s.vue().qualite, 'mauvais');
    s.deplacerSurImage(2, 99999, -50);
    assert.deepEqual([s.points[2].px, s.points[2].py], [L, 0]);
  });
  it('le déplacement sur la carte et les indices inconnus', () => {
    const s = new SeanceCalage({ largeur: L, hauteur: H });
    poser(s, 100, 100);
    assert.equal(s.deplacerSurCarte(0, 5.4, 43.3), true);
    assert.equal(s.points[0].lon, 5.4);
    assert.equal(s.deplacerSurCarte(3, 5.4, 43.3), false);
    assert.equal(s.deplacerSurImage(-1, 1, 1), false);
    assert.equal(s.deplacerSurCarte(0, NaN, 43.3), false);
  });
});

describe('SeanceCalage — la vue', () => {
  it('guide pas à pas et ne calcule rien avant le minimum de repères', () => {
    const s = new SeanceCalage({ largeur: L, hauteur: H });
    assert.match(s.vue().message, /repère net/);
    poser(s, 100, 100);
    const v = s.vue();
    assert.equal(v.calage, null);
    assert.equal(v.peutPoser, false);
    assert.match(v.message, /Encore 1 repère/);
  });

  it("avec deux repères : calcule, prévient que rien ne vérifie, ne juge pas", () => {
    const s = new SeanceCalage({ largeur: L, hauteur: H });
    poser(s, 100, 100);
    poser(s, 900, 800);
    const v = s.vue();
    assert.equal(v.peutPoser, true);
    assert.equal(v.qualite, null);
    assert.match(v.message, /troisième/);
  });

  it('avec un troisième repère exact : écart nul, qualité bonne, écart par point', () => {
    const s = new SeanceCalage({ largeur: L, hauteur: H });
    poser(s, 100, 100);
    poser(s, 900, 800);
    poser(s, 200, 900);
    const v = s.vue();
    assert.equal(v.qualite, 'bon');
    assert.ok(v.ecartPx < 0.01);
    assert.equal(v.points.length, 3);
    assert.ok(v.points.every((p) => p.ecartMetres < 1e-3));
  });

  it("un troisième repère très décalé : qualité mauvaise, pire écart sur ce repère", () => {
    const s = new SeanceCalage({ largeur: L, hauteur: H });
    poser(s, 100, 100);
    poser(s, 900, 800);
    s.poserSurImage(200, 900);
    const [lon, lat] = carteDe(200, 900);
    s.poserSurCarte(lon + 0.0004, lat); // environ 32 m à l'est
    const v = s.vue();
    assert.equal(v.qualite, 'mauvais');
    assert.ok(v.points[2].ecartMetres > 3);
  });

  it("le modèle affine exige trois repères et passe par le même geste", () => {
    const s = new SeanceCalage({ largeur: L, hauteur: H, modele: 'affine' });
    poser(s, 100, 100);
    poser(s, 900, 800);
    assert.equal(s.vue().peutPoser, false);
    poser(s, 200, 900);
    assert.equal(s.vue().peutPoser, true);
    assert.equal(s.changerModele('homographie'), false);
    assert.equal(s.changerModele('similitude'), true);
  });

  it("reprend des points existants (recalage d'une couche déjà posée)", () => {
    const s = new SeanceCalage({ largeur: L, hauteur: H, points: [
      { px: 100, py: 100, lon: carteDe(100, 100)[0], lat: carteDe(100, 100)[1] },
      { px: 900, py: 800, lon: carteDe(900, 800)[0], lat: carteDe(900, 800)[1] },
    ] });
    assert.equal(s.vue().peutPoser, true);
    assert.equal(s.attente, 'image');
  });
});

describe('SeanceCalage — le jugement suit la taille du terrain', () => {
  it("un écart de quelques mètres sur un terrain de plusieurs centaines de mètres n'est pas jugé mauvais", () => {
    const s = new SeanceCalage({ largeur: L, hauteur: H });
    poser(s, 100, 100); poser(s, 900, 800);
    s.poserSurImage(200, 900);
    const [lon, lat] = carteDe(200, 900);
    s.poserSurCarte(lon + 0.00006, lat); // environ 5 m
    const v = s.vue();
    assert.ok(v.points[2].ecartMetres > 1);
    assert.notEqual(v.qualite, 'mauvais');
  });
});

describe('SeanceCalage — prévision et repères provisoires', () => {
  it("prévoit où tombe le repère d'image en attente, et signale un clic lointain", () => {
    const s = new SeanceCalage({ largeur: L, hauteur: H });
    poser(s, 100, 100); poser(s, 900, 800);
    s.poserSurImage(500, 400);
    const v = s.vue();
    const [lon, lat] = carteDe(500, 400);
    assert.ok(Math.abs(v.prevision.lon - lon) < 1e-7 && Math.abs(v.prevision.lat - lat) < 1e-7);
    const bon = s.verifierSurCarte(lon, lat);
    assert.equal(bon.grave, false);
    assert.ok(bon.metres < 0.01);
    const loin = s.verifierSurCarte(lon + 0.0006, lat); // environ 50 m
    assert.equal(loin.grave, true);
    s.annulerEnAttente();
    assert.equal(s.verifierSurCarte(lon, lat), null);
  });

  it("un repère provisoire pèse peu : un vrai repère ne déplace presque pas l'image, et le déplacer le rend réel", () => {
    const juste = new SeanceCalage({ largeur: L, hauteur: H });
    poser(juste, 100, 100); poser(juste, 900, 800);
    const pts = juste.points.map((p) => ({ ...p }));
    const s = new SeanceCalage({ largeur: L, hauteur: H });
    s.amorcer(pts);
    assert.ok(s.vue().points.every((p) => p.provisoire));
    // Un vrai repère décalé de 30 m : provisoires à poids faible ou à poids égal ?
    const egal = new SeanceCalage({ largeur: L, hauteur: H, points: pts });
    for (const x of [s, egal]) {
      x.poserSurImage(200, 900);
      const [lon, lat] = carteDe(200, 900);
      x.poserSurCarte(lon + 0.00035, lat);
    }
    const coin = (x) => x.vue().calage.coins[0];
    const ref = juste.vue().calage.coins[0];
    const ecart = (c) => Math.hypot(c[0] - ref[0], c[1] - ref[1]);
    // L'image ne bouge pas plus avec des provisoires qu'avec de vrais repères, au contraire : elle suit le vrai repère.
    assert.ok(ecart(coin(s)) > ecart(coin(egal)) * 0.5);
    assert.ok(s.vue().points[2].ecartMetres < egal.vue().points[2].ecartMetres);
    s.deplacerSurImage(0, 101, 100);
    assert.equal(s.vue().points[0].provisoire, false);
  });
});
