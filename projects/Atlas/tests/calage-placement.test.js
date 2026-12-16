import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { caler } from '../lib/calage-image.js';
import {
  metresParPixelEcran, capPourOrienter, capLePlusCourt, placementParDefaut, coinsDuPlacement,
  deplacerPlacement, tirerCoin, pointsDuPlacement,
} from '../lib/calage-placement.js';

const L = 1000;
const H = 600;
const P = { centre: [5.394, 43.304], echelle: 0.2, rotation: -48 };

describe('calage-placement', () => {
  it("le cap qui remet l'image droite est l'opposé de sa rotation, ramené à 0..360", () => {
    assert.equal(capPourOrienter(-48), 48);
    assert.equal(capPourOrienter(30), 330);
    assert.equal(capPourOrienter(0), 0);
    assert.equal(capLePlusCourt(330), -30);
    assert.equal(capLePlusCourt(48), 48);
  });

  it('les mètres par pixel suivent le zoom et la latitude', () => {
    const a = metresParPixelEcran(43.3, 17);
    assert.ok(Math.abs(metresParPixelEcran(43.3, 18) - a / 2) < 1e-9);
    assert.ok(metresParPixelEcran(60, 17) < a);
  });

  it("le placement par défaut est droit à l'écran et tient dans la zone", () => {
    const p = placementParDefaut({ centre: [5.39, 43.3], mppEcran: 1, cap: 20, largeur: L, hauteur: H, zoneL: 800, zoneH: 500 });
    assert.equal(p.rotation, -20);
    assert.ok(Math.abs(p.echelle * L - 500 * 0.6) < 1e-9);
  });

  it('les quatre coins respectent la rotation et le sens de lecture (pas de miroir)', () => {
    const c = coinsDuPlacement({ centre: [5.394, 43.304], echelle: 0.2, rotation: 0 }, L, H);
    assert.ok(c[1][0] > c[0][0], 'haut-droit à l’est du haut-gauche');
    assert.ok(c[0][1] > c[3][1], 'haut-gauche au nord du bas-gauche');
  });

  it("les deux repères du placement redonnent le même calage, sans écart ni miroir", () => {
    const pts = pointsDuPlacement(P, L, H);
    const r = caler(pts, { largeur: L, hauteur: H, modele: 'similitude' });
    assert.equal(r.ok, true);
    assert.ok(Math.abs(r.echelle - 0.2) < 1e-3);
    assert.ok(Math.abs(r.rotation - -48) < 1e-6);
    const coins = coinsDuPlacement(P, L, H);
    r.coins.forEach((c, i) => assert.ok(Math.hypot(c[0] - coins[i][0], c[1] - coins[i][1]) < 1e-8));
  });

  it("déplacer change seulement le centre", () => {
    const q = deplacerPlacement(P, 5.4, 43.31);
    assert.deepEqual(q.centre, [5.4, 43.31]);
    assert.equal(q.echelle, P.echelle);
  });

  it("tirer un coin met à l'échelle et tourne, sans retourner", () => {
    const mpp = 0.5;
    const base = { centre: [5.394, 43.304], echelle: 0.5, rotation: 0 };
    const rayon = Math.hypot(L / 2, H / 2);
    // Pointeur sur le coin bas-droit (indice 2), deux fois plus loin : échelle doublée, même rotation.
    const dx = L / 2, dy = H / 2;
    const q = tirerCoin({ placement: base, indiceCoin: 2, ecranCentre: [0, 0], ecranPointeur: [dx * 2 / (1) * 0.5, dy * 2 * 0.5], cap: 0, mppEcran: mpp, largeur: L, hauteur: H });
    assert.ok(Math.abs(q.rotation) < 1e-9);
    assert.ok(Math.abs(q.echelle - 0.5) < 1e-9, 'écran = image : 1 px écran par px image');
    // Pointeur tourné de 90° horaire à l'écran : rotation de -90° (sens inverse), échelle conservée.
    const r = tirerCoin({ placement: base, indiceCoin: 2, ecranCentre: [0, 0], ecranPointeur: [-dy, dx], cap: 0, mppEcran: mpp, largeur: L, hauteur: H });
    assert.ok(Math.abs(r.rotation - -90) < 1e-9);
    assert.ok(Math.abs(r.echelle - (rayon / rayon) * mpp) < 1e-9);
    // Trop près du centre : inchangé.
    assert.equal(tirerCoin({ placement: base, indiceCoin: 2, ecranCentre: [0, 0], ecranPointeur: [1, 1], mppEcran: mpp, largeur: L, hauteur: H }), base);
  });

  it("le cap de la carte est pris en compte quand on tire un coin", () => {
    const base = { centre: [5.394, 43.304], echelle: 1, rotation: 0 };
    // Carte tournée de 30° : un coin tiré sans rotation écran donne une image à -30° dans la carte.
    const dx = L / 2, dy = H / 2;
    const q = tirerCoin({ placement: base, indiceCoin: 2, ecranCentre: [0, 0], ecranPointeur: [dx, dy], cap: 30, mppEcran: 1, largeur: L, hauteur: H });
    assert.ok(Math.abs(q.rotation - -30) < 1e-9);
  });
});
