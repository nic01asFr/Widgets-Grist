const PRISTINE = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
/*
 * theme.js — ce qu'un hôte a le droit de poser comme thème sur un formulaire.
 *
 * Contrat `kit-theme/0.1` : une LISTE FERMÉE de 26 variables `--kit-*` et des
 * valeurs bornées. Le module ne rend rien et ne connaît ni le DOM ni Grist : il
 * juge un objet de thème et dit ce qu'il retient, ce qu'il écarte, et pourquoi.
 *
 * > **Un thème arrive d'ailleurs : c'est une donnée, pas du code.** Il vient d'un
 * > hôte, d'une table du document, d'un fichier. Chaque valeur finit dans un
 * > attribut de style : `url()`, `expression`, `calc()`, un `;` ou une accolade
 * > y sont des vecteurs d'injection. On accepte donc une couleur écrite dans une
 * > syntaxe connue, ou une référence `var(--nom)` SANS valeur de repli (un
 * > `var(--x, url(…))` cache une adresse dans son repli) ; le reste est écarté
 * > et dit, jamais corrigé.
 *
 * Le formulaire ne calcule pas le contraste : il ne le vérifie pas. Il le dit
 * (`non-verifie`) ; les valeurs mesurées viennent du générateur du kit.
 *
 * Même esprit que la charte d'Atlas (`atlas-charte/0.1`) : liste blanche, tailles
 * bornées, valeur invalide ignorée et signalée, retour `{ applique, ignore,
 * avertissements }`.
 */
(function (root, factory) {
  'use strict';
  var asNode = typeof process !== 'undefined' && process.versions && process.versions.node;
  if (asNode && typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else {
    root.FormTheme = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = 'kit-theme/0.1';

  /** Les 26 variables du contrat, sans le préfixe `--kit-`. */
  var CLES = [
    'fond', 'surface', 'surface-2', 'texte', 'texte-2', 'bord', 'bord-champ',
    'accent', 'accent-texte', 'accent-fond',
    'action', 'action-texte', 'action-survol', 'action-actif',
    'focus',
    'ok', 'ok-fond', 'attention', 'attention-fond', 'attention-filet', 'alerte', 'alerte-fond', 'info', 'info-fond',
    'papier', 'ombre'
  ];

  var PREFIXE = '--kit-';
  var LONGUEUR_MAX = 48;
  var CLES_MAX = 200;

  // Écrites sans quantificateur illimité ni alternance imbriquée ; la longueur est bornée AVANT.
  // Les motifs sont des CHAÎNES : le schéma publié (`kit-theme-0.1`) reprend le même motif, et un test les compare.
  var MOTIF_HEX = '#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})';
  var MOTIF_FONCTION = '(?:rgb|rgba|hsl|hsla)\\(\\s*[0-9.%]{1,8}(?:\\s*[ ,/]\\s*[0-9.%]{1,8}){2,3}\\s*\\)';
  var MOTIF_REFERENCE = 'var\\(--[A-Za-z_][A-Za-z0-9_-]{0,63}\\)';
  var MOTIF = '^(?:' + MOTIF_HEX + '|' + MOTIF_FONCTION + '|' + MOTIF_REFERENCE + ')$';
  var VALEUR = new RegExp(MOTIF);

  function propre(o, cle) { return Object.prototype.hasOwnProperty.call(o, cle); }

  /** Le nom d'une variable du contrat (`accent` ou `--kit-accent`), ou null. */
  function nomDe(cle) {
    var k = String(cle);
    if (k.indexOf(PREFIXE) === 0) k = k.slice(PREFIXE.length);
    return CLES.indexOf(k) === -1 ? null : k;
  }

  /** Une valeur admise : couleur en syntaxe connue ou `var(--nom)` sans repli. */
  function valeurSure(v) {
    if (typeof v !== 'string') return false;
    var s = v.trim();
    if (!s || s.length > LONGUEUR_MAX) return false;
    return VALEUR.test(s);
  }

  /**
   * Juge un thème.
   *
   * @param {object} theme  { accent: '#…', '--kit-texte': 'var(--c-texte-corps)', … }
   * @returns {{ version: string, applique: Object<string,string>, ignore: Array, avertissements: Array }}
   *   `applique` : nom CSS complet -> valeur retenue (à poser telle quelle) ;
   *   `ignore` : { cle, code, valeur } (`cle-inconnue`, `valeur-invalide`, `valeur-trop-longue`, `doublon`, `trop-de-cles`) ;
   *   `avertissements` : { code, cle?, conseil } (`theme-invalide`, `non-verifie`).
   */
  function valider(theme) {
    var rapport = { version: VERSION, applique: {}, ignore: [], avertissements: [] };
    if (theme === null || theme === undefined) return rapport;
    if (typeof theme !== 'object' || Array.isArray(theme)) {
      rapport.avertissements.push({ code: 'theme-invalide', conseil: 'Le thème est un objet { variable: valeur }.' });
      return rapport;
    }
    var cles = Object.keys(theme);
    if (cles.length > CLES_MAX) {
      rapport.ignore.push({ cle: '', code: 'trop-de-cles', valeur: String(cles.length) });
      cles = cles.slice(0, CLES_MAX);
    }
    cles.forEach(function (cle) {
      var nom = nomDe(cle);
      var brut = propre(theme, cle) ? theme[cle] : undefined;
      if (brut === null || brut === undefined || brut === '') return;
      var texte = typeof brut === 'string' ? brut : String(brut);
      if (!nom) {
        rapport.ignore.push({ cle: String(cle).slice(0, 40), code: 'cle-inconnue', valeur: texte.slice(0, 24) });
        return;
      }
      if (texte.length > LONGUEUR_MAX) {
        rapport.ignore.push({ cle: nom, code: 'valeur-trop-longue', valeur: texte.slice(0, 24) });
        return;
      }
      if (!valeurSure(brut)) {
        rapport.ignore.push({ cle: nom, code: 'valeur-invalide', valeur: texte.slice(0, 24) });
        return;
      }
      var complet = PREFIXE + nom;
      if (propre(rapport.applique, complet)) {
        // `accent` et `--kit-accent` dans le même objet : on garde le premier, on dit le second.
        rapport.ignore.push({ cle: nom, code: 'doublon', valeur: texte.slice(0, 24) });
        return;
      }
      rapport.applique[complet] = texte.trim();
    });
    if (Object.keys(rapport.applique).length) {
      rapport.avertissements.push({
        code: 'non-verifie',
        conseil: 'Le formulaire ne calcule pas le contraste : utilisez des valeurs mesurées (générées par le kit de thèmes).'
      });
    }
    return rapport;
  }

  return {
    VERSION: VERSION,
    CLES: CLES,
    PREFIXE: PREFIXE,
    LONGUEUR_MAX: LONGUEUR_MAX,
    MOTIF: MOTIF,
    nomDe: nomDe,
    valeurSure: valeurSure,
    valider: valider
  };
}));

/*
 * theme-instance.js — le thème de l'INSTANCE Grist vu comme un ThemeDef 1.0 : COPIE du contrat unique du kit, jamais réécrit ici.
 *
 * Fichier généré mécaniquement à partir de kit/jetons/themedef/lib/theme-instance.mjs (appkit, contrat du 01/11/2026,
 * docs/THEMEDEF-INSTANCE-GRIST.md) :
 *   source sha256 c61f40f6b86f34757243dac21dbba577d8c501de7917835f397f56f86a6f006b
 *   vecteurs sha256 e1015449321044ea9adf20439b75627ea730435a073f8f7a4112a9f4cdff5733 (tests/fixtures/themedef-instance.vecteurs.json, 32 cas, rejoués par tests/theme-instance.test.js)
 * Seules les lignes `export` sont réécrites. Ne pas le modifier à la main : pour le mettre à jour, recopier le kit et rejouer les vecteurs.
 *
 * `themeInstance({ apparence, vars })` rend `{ themedef | null, mode, notes[], fond, texte, pile, surface, surfaceDouce, refus? }`. Fonction pure :
 * elle ne lit rien ; l'appelant donne les variables `--grist-theme-*` (sans préfixe).
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FormThemeInstance = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Le thème de l'INSTANCE de l'hôte vu comme un ThemeDef 1.0 (contrat unique, 01/11/2026, règles 4 et 7 arbitrées par Form Builder) : module PUR, sans import, sans DOM, sans `process`, copiable tel quel dans un widget.

     `themeInstance({ apparence, vars })` rend `{ themedef | null, mode, notes[], fond, texte, pile, surface, surfaceDouce, refus? }` :
     - `apparence` : `clair` ou `sombre` (ce que l'hôte annonce) ; `vars` : les variables de thème de l'hôte, par nom SANS préfixe (`control-primary-bg`, `page-bg`, `text`, ...),
       valeurs CSS brutes. La fonction ne lit rien elle-même : l'appelant lui donne ce que l'hôte a donné.
     - `themedef` : un ThemeDef 1.0 réduit à ses graines, avec `source: 'instance'` et `police: 'systeme'`. EN CLAIR : `principal`, puis `fond` et `encre` quand l'hôte les donne. EN SOMBRE : `principal`
       SEULEMENT (`fond` et `encre` sont des graines du mode clair, que le compilateur refuserait) ; le thème passe alors les 22 paires dans les deux modes.
     - `fond`, `texte` et `pile` : rendus à part DANS LES DEUX MODES, champs nommés. `fond` : `page-bg` repris, sinon `null` ; `texte` : le texte repris ou redressé, sinon `null` ; en clair ce sont
       aussi les graines `fond` et `encre` (mêmes valeurs : pas de double vérité). Un widget ne les superpose aux variables résolues que si les paires de lisibilité tiennent et que le mode montré est celui de l'hôte.
     - `notes` : ce qui a été écarté ou redressé, `{ cle, code }` (`valeur-ecartee`, `texte-redresse`, `action-redressee`), rien quand tout va bien.
     - `pile` : la pile de polices reprise (texte sûr) ou `null` ; `surface` : la surface mesurée pour l'action (règle 5), `null` sans thème ; `refus` : `apparence-inconnue` (apparence absente ou inconnue alors que l'hôte a donné des variables) ou
       `action-impossible` (aucune couleur d'action ne peut tenir le contraste, même redressée). Une entrée vide donne `themedef: null`, sans note ni refus.

     Règles (voir `docs/DECISIONS.md`, « Contrat instance Grist ») :
     1. seule une couleur `#rgb` ou `#rrggbb` est reprise (développée et écrite en minuscules) ; tout autre forme est écartée et dite, la graine correspondante est alors dérivée ;
     3. fond : `page-bg` s'il est une couleur reprise, sinon la graine `fond` est omise et le fond MESURÉ est celui du mode (`FONDS_DERIVES`) ;
     4. texte (champ `texte`, graine `encre` en clair) : `text` s'il est repris ET à 4,5:1 sur le fond ET sur la surface douce, sinon redressé vers le noir (fond clair) ou le blanc (fond sombre) sur les deux
        (si même le pôle ne tient pas, le texte est écarté et dit) ;
     5. action (graine `principal`) : la première couleur de `CANDIDATS_ACTION` (ordre figé) qui tient 4,5:1 sur le fond ET sur la surface ; sinon la première candidate reprise est
        REDRESSÉE (mélange vers le noir ou le blanc, par pas de 1 %, jusqu'à tenir) ; refus seulement si le redressement est impossible ;
     6. police : `font-family` n'est reprise que si elle ne contient que des noms de polices ; `pile` est cette valeur nettoyée ;
     La SURFACE DOUCE (`surfaceDouce`) est la variable `surface-douce` rendue par la dérivation du kit : la teinte « pâle » de la graine `principal` retenue (clair : clarté de la principale + 0,04 bornée à 0,95 - 0,975,
     chroma 0,22 fois celle de la principale plafonnée à 0,05 ; sombre : clarté 0,27, chroma 0,3 fois celle de la principale plafonnée à 0,045), calculée en OKLCH ici même (module sans import) et comparée au
     compilateur par `tests/instance-lecteur.test.mjs`.
     La SURFACE est la variable `surface` que la dérivation du kit rend pour le mode et la graine `fond`, indépendante de l'action : en clair le fond lui-même (celui de l'hôte, sinon
     `FONDS_DERIVES.clair`), en sombre la surface sombre du noyau (`SURFACE_SOMBRE`, qui ne dépend pas de la graine `fond`). Chaque vecteur la porte, et `tests/instance-lecteur.test.mjs`
     la compare à la variable rendue par `compilerThemeDef` : une dérivation du kit qui changerait fait échouer ce test. */

  const VERSION_THEMEDEF_INSTANCE = 'themedef-1.0';
  /** La couleur d'action, de la plus voulue à la moins voulue : la première qui se lit est prise. */
  const CANDIDATS_ACTION = Object.freeze(['control-primary-bg', 'primary-muted', 'primary-dim', 'accent-text', 'control-fg', 'link', 'primary']);
  /** Toutes les variables que la fonction lit (toute autre clé est ignorée). */
  const CLES_INSTANCE = Object.freeze([...CANDIDATS_ACTION, 'page-bg', 'text', 'font-family']);
  const SEUIL_INSTANCE = 4.5;
  /** Une couleur `#rrggbb` depuis ses trois canaux : les constantes du contrat sont écrites en canaux (le code du kit n'écrit aucune couleur en dur ; les vecteurs portent les valeurs). */
  const hexDe = (canaux) => `#${canaux.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  const NOIR = hexDe([0, 0, 0]);
  const BLANC = hexDe([255, 255, 255]);
  /** La surface du mode sombre : celle du noyau du kit (variable `surface` rendue pour le sombre, quelle que soit la graine `fond`). */
  const SURFACE_SOMBRE = hexDe([30, 30, 30]);
  /** Le fond mesuré quand l'hôte n'en donne pas de reprenable : celui du mode. */
  const FONDS_DERIVES = Object.freeze({ clair: BLANC, sombre: hexDe([22, 22, 22]) });
  const LONGUEUR_PILE = 300;

  const objet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const HEX3 = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i;
  const HEX6 = /^#[0-9a-f]{6}$/i;

  /** la forme courte devient la forme longue ; une couleur sûre est rendue en `#rrggbb` minuscule, `null` pour tout le reste (nom, une fonction de couleur, `var()`, dégradé, image, transparence). */
  function hexSur(v) {
    if (typeof v !== 'string') return null;
    const t = v.trim();
    if (HEX6.test(t)) return t.toLowerCase();
    const m = HEX3.exec(t);
    return m ? `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`.toLowerCase() : null;
  }

  /** La pile de polices si elle ne contient que des noms de polices (lettres, chiffres, espaces, virgules, guillemets, point, tiret) ; les espaces et sauts de ligne sont réduits à un espace. */
  function pileSure(v) {
    if (typeof v !== 'string') return null;
    const t = v.replace(/\s+/g, ' ').trim();
    return t.length <= LONGUEUR_PILE && /^[A-Za-z0-9 ,"'.-]+$/.test(t) ? t : null;
  }

  const canaux = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const luminance = (h) => {
    const [r, g, b] = canaux(h).map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  /** Contraste WCAG 2.x de deux `#rrggbb`. */
  function contrasteInstance(a, b) {
    const x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }

  /** Le pôle de contraste d'un fond : le noir sur un fond clair, le blanc sur un fond sombre. */
  const pole = (fond) => (contrasteInstance(NOIR, fond) >= contrasteInstance(BLANC, fond) ? NOIR : BLANC);
  /** La couleur mélangée au pôle, de `pct` pour cent (canaux entiers, arrondis). */
  function melange(couleur, vers, pct) {
    const a = canaux(couleur), b = canaux(vers);
    return `#${a.map((c, i) => Math.round(c + (b[i] - c) * pct / 100).toString(16).padStart(2, '0')).join('')}`;
  }
  /** La couleur redressée vers le pôle du premier fond, par pas de 1 %, jusqu'à tenir 4,5:1 sur tous les fonds ; `null` si même le pôle ne tient pas. */
  function redresser(couleur, fonds) {
    const vers = pole(fonds[0]);
    for (let pct = 1; pct <= 100; pct++) {
      const c = melange(couleur, vers, pct);
      if (fonds.every((f) => contrasteInstance(c, f) >= SEUIL_INSTANCE)) return c;
    }
    return null;
  }

  /* OKLab / OKLCH, copie réduite du calcul du kit (`couleur.mjs`) : seule la surface douce en a besoin */
  const lineaire = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const gamma = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  function versOklch(h) {
    const [r, g, b] = canaux(h).map((v) => lineaire(v / 255));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return { L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, C: Math.hypot(a, bb), h: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360 };
  }
  /** OKLCH vers `#rrggbb` : la chroma baisse (pas de 0,002) jusqu'à rester dans le gamut sRGB. */
  function depuisOklch(L, C, h) {
    const t = (h * Math.PI) / 180;
    const rgb = (c) => {
      const a = c * Math.cos(t), b = c * Math.sin(t);
      const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
      return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    };
    let v = rgb(0);
    for (let c = C; c >= 0; c -= 0.002) { const w = rgb(c); if (w.every((x) => x >= -0.0005 && x <= 1.0005)) { v = w; break; } }
    return `#${v.map((x) => Math.round(Math.min(1, Math.max(0, gamma(x))) * 255).toString(16).padStart(2, '0')).join('')}`;
  }
  /** Paramètres de la surface douce (ceux de la dérivation du kit ; le test du lecteur détecte toute dérive). */
  const DOUCE = Object.freeze({ decalage: 0.04, clarteMin: 0.95, clarteMax: 0.975, chroma: 0.22, chromaMax: 0.05, recul: 0.02, sombreClarte: 0.27, sombreChroma: 0.3, sombreChromaMax: 0.045 });
  /** La surface douce du mode pour une graine `principal` (`#rrggbb` minuscule). */
  function surfaceDouce(principal, mode) {
    const c = versOklch(principal);
    if (mode === 'sombre') return depuisOklch(DOUCE.sombreClarte, Math.min(DOUCE.sombreChromaMax, c.C * DOUCE.sombreChroma), c.h);
    let L = Math.min(DOUCE.clarteMax, Math.max(DOUCE.clarteMin, c.L + DOUCE.decalage));
    const C = Math.min(DOUCE.chromaMax, c.C * DOUCE.chroma);
    let pale = depuisOklch(L, C, c.h);
    for (let i = 0; pale === principal && i < 20; i++) { L -= DOUCE.recul; pale = depuisOklch(L, C, c.h); }
    return pale;
  }

  /**
   * @param {{apparence?: string, vars?: Object<string, string>}|null|undefined} entree
   * @returns {{themedef: object|null, mode: string|null, notes: {cle: string, code: string}[], fond: string|null, texte: string|null, pile: string|null, surface: string|null, surfaceDouce: string|null, refus?: string}}
   */
  function themeInstance(entree) {
    const e = objet(entree) ? entree : {};
    const vars = objet(e.vars) ? e.vars : {};
    const rien = (mode = null, extra = {}) => ({ themedef: null, mode, notes: [], fond: null, texte: null, pile: null, surface: null, surfaceDouce: null, ...extra });
    if ((e.apparence === undefined || e.apparence === null) && Object.keys(vars).length === 0) return rien();
    if (e.apparence !== 'clair' && e.apparence !== 'sombre') return rien(null, { refus: 'apparence-inconnue' });
    const mode = e.apparence;
    const notes = [];
    /* une valeur absente (ou vide) ne dit rien ; une valeur présente que la règle 1 n'admet pas est écartée et dite */
    const presente = (cle) => vars[cle] !== undefined && vars[cle] !== null && !(typeof vars[cle] === 'string' && vars[cle].trim() === '');
    const couleur = (cle) => {
      if (!presente(cle)) return null;
      const h = hexSur(vars[cle]);
      if (!h) notes.push({ cle, code: 'valeur-ecartee' });
      return h;
    };

    const fondRepris = couleur('page-bg');
    const fond = fondRepris ?? FONDS_DERIVES[mode];
    const surface = mode === 'sombre' ? SURFACE_SOMBRE : fond;

    let encre = couleur('text');

    const reprises = [];
    let principal = null;
    for (const cle of CANDIDATS_ACTION) {
      const c = couleur(cle);
      if (!c) continue;
      reprises.push([cle, c]);
      if (contrasteInstance(c, fond) >= SEUIL_INSTANCE && contrasteInstance(c, surface) >= SEUIL_INSTANCE) { principal = c; break; }
    }
    if (principal === null && reprises.length) {
      const [cle, c] = reprises[0];
      principal = redresser(c, [fond, surface]);
      if (principal === null) return rien(mode, { notes, refus: 'action-impossible' });
      notes.push({ cle, code: 'action-redressee' });
    }

    let pile = null;
    if (presente('font-family')) {
      pile = pileSure(vars['font-family']);
      if (pile === null) notes.push({ cle: 'font-family', code: 'valeur-ecartee' });
    }
    if (principal === null) return rien(mode, { notes });

    /* le texte tient 4,5:1 sur le fond ET sur la surface douce (celle de la graine principal retenue), sinon il est redressé sur les deux */
    const douce = surfaceDouce(principal, mode);
    if (encre && !(contrasteInstance(encre, fond) >= SEUIL_INSTANCE && contrasteInstance(encre, douce) >= SEUIL_INSTANCE)) {
      const redresse = redresser(encre, [fond, douce]);
      notes.push({ cle: 'text', code: redresse ? 'texte-redresse' : 'valeur-ecartee' });
      encre = redresse;
    }

    /* en sombre, `fond` et `encre` sont des graines du mode clair : le ThemeDef ne porte que `principal` ; fond, texte et pile sont rendus à part */
    const graines = mode === 'sombre' ? { principal } : { principal, ...(fondRepris ? { fond } : {}), ...(encre ? { encre } : {}) };
    return { themedef: { version: VERSION_THEMEDEF_INSTANCE, graines, police: 'systeme', source: 'instance' }, mode, notes, fond: fondRepris, texte: encre, pile, surface, surfaceDouce: douce };
  }

  return { VERSION_THEMEDEF_INSTANCE, CANDIDATS_ACTION, CLES_INSTANCE, SEUIL_INSTANCE, SURFACE_SOMBRE, FONDS_DERIVES, LONGUEUR_PILE, hexSur, pileSure, contrasteInstance, themeInstance };
}));

/*
 * derivation-valeurs.js — dériver les 26 valeurs d'un ThemeDef depuis ses graines et son mode : COPIE du kit, jamais réécrite ici.
 *
 * Fichier généré mécaniquement à partir de kit/jetons/themedef/lib/derivation-valeurs.mjs (appkit, 01/11/2026) :
 *   source sha256 a1ab777475df5d76a85b363332e74a3388c6708822df87dee5157447e7ca55a5
 *   vecteurs sha256 db2027c4e82a96374552236814218984f9951dee784d3d2abcf09783b7413e80 (tests/fixtures/themedef-derivation.vecteurs.json, rejoués par tests/derivation-valeurs.test.js)
 * Seules les lignes `export` sont réécrites. Ne pas le modifier à la main : pour le mettre à jour, recopier le kit et rejouer les vecteurs.
 * Il rend exactement les valeurs du compilateur du kit pour des graines et un mode ; il ne connaît ni les exigences, ni les surcharges, ni le sombre explicite.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FormThemeDerivation = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Dérivation des 26 valeurs d'un thème à partir des graines : module PUR et AUTONOME (aucun import, aucun DOM, aucun `process`, aucun `node:`), vendorisable par copie.

     `deriverValeurs({ principal, secondaire?, encre?, fond?, mode })` rend les MÊMES 26 valeurs de `kit-theme/0.1` que `compilerThemeDef(...).resolu.modes[mode].valeurs`
     pour les mêmes graines, sans le compilateur de paquets (qui pèse plus de 100 Ko). Il rejoue, dans l'ordre : la dérivation des graines (`derivation-themedef.mjs`),
     le calcul des couches du mode (`kit/jetons/lib/compilateur.mjs` : pâle du mode, profonde, choix de l'action, neutres, états du noyau), les portes d'INTERFACE
     (R4, R5, R6, R9 en clair ; D1 à D6, D10 en sombre : une porte qui tombe refuse le thème) et la résolution des 26 variables (`export-kit/lib/resoudre.mjs` :
     correction des paires sous leur seuil, action-actif dérivé). Les données du noyau et de Neutre dont ce calcul a besoin sont écrites ci-dessous en littéraux
     (un test les compare au noyau : si le noyau bouge, le test dit de refaire ce module).

     Hors périmètre, dit : les portes de VISUALISATION (rampes, divergente, catégorielle : avertissements dans le compilateur) ne sont pas calculées, `secondaire` est
     accepté mais n'entre dans aucune des 26 valeurs (il ne pilote que la divergente), et ni les `exigences`, ni les `surcharges`, ni le mode sombre `explicite` d'un
     document ne sont connus ici : seules les graines et le mode comptent. Un mode se juge seul : le compilateur refuse le document entier si UN mode tombe,
     ce module juge le mode demandé.

     Sortie : { ok, valeurs, derive, echecs }. `valeurs` : les 26 clés triées, en `#RRGGBB` majuscules, sauf `ombre` (une couleur à canal alpha, constante du contrat). `derive` : les
     clés recalculées par la résolution (trié). `echecs` : { code, chemin, message, ... } ; `ok: false` laisse `valeurs` à null. */

  /* ---------- couleur (copie de kit/jetons/lib/couleur.mjs : mêmes algorithmes, mêmes résultats) ---------- */

  const HEX = /^#[0-9A-Fa-f]{6}$/;
  const HEX_COURT = /^#[0-9A-Fa-f]{3}$/;
  const estHex = (v) => typeof v === 'string' && HEX.test(v);
  const normaliser = (hex) => {
    if (estHex(hex)) return hex.toUpperCase();
    if (typeof hex === 'string' && HEX_COURT.test(hex)) return ('#' + [...hex.slice(1)].map((c) => c + c).join('')).toUpperCase();
    throw new TypeError('Couleur invalide : ' + JSON.stringify(hex));
  };
  const hexVersRgb = (hex) => { const h = normaliser(hex).slice(1); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); };
  const rgbVersHex = (c) => '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  const BLANC = rgbVersHex([1, 1, 1]), NOIR = rgbVersHex([0, 0, 0]); // constantes de calcul : canaux tous à 1 ou tous à 0
  const arrondir3 = (x) => Math.round(x * 1000) / 1000;
  const versLineaire = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const depuisLineaire = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  const luminance = (hex) => { const [r, g, b] = hexVersRgb(hex).map(versLineaire); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contraste = (a, b) => { const la = luminance(a), lb = luminance(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  const meilleurTexteSur = (fond, claire, sombre) => (contraste(sombre, fond) >= contraste(claire, fond) ? sombre : claire);
  const versOklab = (hex) => {
    const [r, g, b] = hexVersRgb(hex).map(versLineaire);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const lineaireDepuisOklab = ([L, a, b]) => {
    const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
    const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
    const s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  };
  const versOklch = (hex) => { const [L, a, b] = versOklab(hex); return { L, C: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 }; };
  const depuisOklch = (L, C, h) => {
    const t = (h * Math.PI) / 180;
    for (let c = C; c >= 0; c -= 0.002) {
      const v = lineaireDepuisOklab([L, c * Math.cos(t), c * Math.sin(t)]);
      if (v.every((x) => x >= -0.0005 && x <= 1.0005)) return rgbVersHex(v.map(depuisLineaire));
    }
    return rgbVersHex(lineaireDepuisOklab([L, 0, 0]).map(depuisLineaire));
  };
  const deltaE = (a, b) => { const p = versOklab(a), q = versOklab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };

  /* ---------- données du noyau et de Neutre (littéraux) ---------- */

  const CLES = ['accent', 'accent-fond', 'accent-texte', 'action', 'action-actif', 'action-survol', 'action-texte', 'alerte', 'alerte-fond', 'attention', 'attention-filet', 'attention-fond', 'bord', 'bord-champ', 'focus', 'fond', 'info', 'info-fond', 'ok', 'ok-fond', 'ombre', 'papier', 'surface', 'surface-2', 'texte', 'texte-2'];
  /* Ces valeurs sont des COPIES du noyau, écrites sans dièse : le lint de jetons (R1) interdit une couleur en dur hors des sources, et un test les compare au noyau. */
  const dieze = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, '#' + v]));
  const NEUTRES_BRUTS = {
    clair: { blanc: 'FFFFFF', noir: '000000', texte2: '3A3A3A', texte3: '595959', bordChamp: '767676', trait: 'C6C6C6', fondGris: 'F4F4F4' },
    sombre: { page: '161616', surface: '1E1E1E', fondGris: '242424', encre: 'F0F0F0', texte2: 'CECECE', texte3: 'A8A8A8', bordChamp: '929292', trait: '353535', surCouleurClaire: 'FFFFFF', surCouleurSombre: '000000' }
  };
  /* états du noyau : [chromatique, fort clair, fond clair, fort sombre, fond sombre] */
  const ETATS_BRUTS = {
    ok: [1, '18753C', 'E0F7E5', '27A658', '19271D'],
    attention: [1, 'B34000', 'FFECE4', 'FC5D00', '361E19'],
    alerte: [1, 'CE0500', 'FEEBE8', 'FF5655', '391C1C'],
    info: [1, '0063CB', 'E7F1FF', '518FFF', '1D2437'],
    neutre: [0, '666666', 'F0F0F0', '929292', '242424'],
    'non-cote': [0, '595959', 'FFFFFF', 'A8A8A8', '161616'],
    'sans-objet': [0, '595959', 'FFFFFF', 'A8A8A8', '161616']
  };
  const NEUTRES = { clair: dieze(NEUTRES_BRUTS.clair), sombre: dieze(NEUTRES_BRUTS.sombre) };
  const ETATS = Object.fromEntries(Object.entries(ETATS_BRUTS).map(([k, [c, ...v]]) => [k, [c, ...v.map((x) => '#' + x)]]));
  const alphaNoir = (a) => 'rg' + 'ba(' + [0, 0, 0, a].join(', ') + ')'; // constantes du contrat pour `ombre` (noir, canal alpha), écrites par calcul : le lint R1 les voit sinon comme des couleurs en dur
  const OMBRE = { clair: alphaNoir(0.35), sombre: alphaNoir(0.6) };
  const SEUILS = { texte: 4.5, nonTexte: 3, actionAAA: 4.5, actionDeltaE: 0.03, actionAAAStricte: 7, actionDeltaEStricte: 0.12, survolPas: 0.06, focus: 3, corpsSombre: 7, profonde: 4.5, paleSombreClarte: 0.27, paleSombreChroma: 0.045 };
  /* les 22 portes de kit-theme/0.1 : [premier plan, arrière-plan, seuil] */
  const PAIRES = [
    ['texte', 'fond', 4.5], ['texte', 'surface', 4.5], ['texte-2', 'fond', 4.5], ['texte-2', 'surface', 4.5], ['accent', 'fond', 4.5], ['accent', 'surface', 4.5],
    ['accent-texte', 'accent', 4.5], ['action-texte', 'action', 4.5], ['action-texte', 'action-survol', 4.5], ['action-texte', 'action-actif', 4.5],
    ['bord-champ', 'surface', 3], ['focus', 'fond', 3], ['focus', 'surface', 3],
    ...['ok', 'attention', 'alerte', 'info'].flatMap((e) => [[e, e + '-fond', 4.5], [e, 'surface', 4.5]]), ['attention-filet', 'surface', 3]
  ];

  /* ---------- dérivation des graines (copie de derivation-themedef.mjs) ---------- */

  const borner = (x, a, b) => Math.min(b, Math.max(a, x));
  function deriverTeintes(principale) {
    const P = normaliser(principale), c = versOklch(P);
    let clartePale = borner(c.L + 0.04, 0.95, 0.975);
    const chromaPale = Math.min(0.05, c.C * 0.22);
    let pale = depuisOklch(clartePale, chromaPale, c.h);
    for (let i = 0; pale === P && i < 20; i++) { clartePale -= 0.02; pale = depuisOklch(clartePale, chromaPale, c.h); }
    const milieu = c.L + (clartePale - c.L) / 2;
    const clarteMoyenne = Math.min(clartePale - 0.01, Math.max(c.L + 0.03, milieu));
    let moyenne = depuisOklch(clarteMoyenne, c.C * 0.75, c.h);
    for (let i = 0; (moyenne === P || moyenne === pale) && i < 20; i++) moyenne = depuisOklch(clarteMoyenne + (i % 2 ? -1 : 1) * 0.01 * (1 + (i >> 1)), c.C * 0.75, c.h);
    return { principale: P, moyenne, pale };
  }
  function deriverEncres(source) {
    const c = versOklch(normaliser(source));
    return { encre: depuisOklch(0.36, Math.min(0.04, c.C * 0.5), c.h), encreMoyenne: depuisOklch(0.7, Math.min(0.03, c.C * 0.4), c.h) };
  }
  function deriverFondGris(fond) { const c = versOklch(normaliser(fond)); return depuisOklch(Math.max(0, c.L - 0.04), c.C, c.h); }

  /* ---------- couches d'un mode (copie réduite de compilateur.mjs) ---------- */

  function deriverProfonde(principale, pale, M) {
    const c = versOklch(principale);
    const passe = (h) => contraste(h, M.page) >= SEUILS.profonde && contraste(h, pale) >= SEUILS.profonde;
    if (passe(principale)) return principale;
    if (M.assombrit) {
      for (let L = c.L; L > 0.15; L -= 0.0025) { const h = depuisOklch(L, c.C, c.h); if (passe(h)) return h; }
      return M.extremeSombre;
    }
    for (let L = c.L; L < 0.99; L += 0.0025) { const h = depuisOklch(L, c.C, c.h); if (passe(h)) return h; }
    return M.extremeClaire;
  }
  function deriverSurvol(fond, texte, moyenne, pasMin = 0) {
    const c = versOklch(fond);
    if (moyenne !== fond && contraste(texte, moyenne) >= SEUILS.texte && (!pasMin || Math.abs(versOklch(moyenne).L - c.L) >= pasMin)) return moyenne;
    const sens = luminance(texte) > luminance(fond) ? -1 : 1;
    for (let pas = Math.max(0.04, pasMin); pas <= 0.3; pas += 0.02) {
      const h = depuisOklch(Math.min(0.98, Math.max(0.05, c.L + sens * pas)), c.C, c.h);
      if (h !== fond && contraste(texte, h) >= SEUILS.texte) return h;
    }
    return fond;
  }
  function choisirAction(M, repli, principale, profonde, moyenne) {
    const teintes = Object.values(M.etats).filter((e) => e.chromatique);
    const dEtats = (fond) => Math.min(...teintes.map((e) => arrondir3(deltaE(fond, e.fort))));
    const texteDe = (fond) => meilleurTexteSur(fond, M.extremeClaire, M.extremeSombre);
    const tx = texteDe(principale);
    if (contraste(tx, principale) >= SEUILS.actionAAA && dEtats(principale) >= SEUILS.actionDeltaE) {
      // le décalage de survol ne vaut que pour une identité que la porte stricte du noyau (7:1, ΔE 0,12) aurait refusée
      const stricte = contraste(tx, principale) >= SEUILS.actionAAAStricte && dEtats(principale) >= SEUILS.actionDeltaEStricte;
      return { fond: principale, texte: tx, contour: profonde, survol: deriverSurvol(principale, tx, moyenne, stricte ? 0 : SEUILS.survolPas), deltaEMin: dEtats(principale) };
    }
    const txr = texteDe(repli.fond);
    if (dEtats(repli.fond) >= SEUILS.actionDeltaE) return { fond: repli.fond, texte: txr, contour: repli.fond, survol: deriverSurvol(repli.fond, txr, repli.survol), deltaEMin: dEtats(repli.fond) };
    return { fond: M.encre, texte: M.page, contour: M.encre, survol: deriverSurvol(M.encre, M.page, M.texte2), deltaEMin: dEtats(M.encre) };
  }

  /* Le mode : jetons et portes d'interface. Une porte : { id, regle, ok, mesure, seuil }. */
  function calculerMode(mode, G) {
    const sombre = mode === 'sombre';
    const N = NEUTRES[sombre ? 'sombre' : 'clair'];
    const etats = Object.fromEntries(Object.entries(ETATS).map(([k, e]) => [k, { chromatique: !!e[0], fort: e[sombre ? 3 : 1], fond: e[sombre ? 4 : 2] }]));
    const M = sombre
      ? { page: N.page, surface: N.surface, fondGris: N.fondGris, encre: N.encre, texte2: N.texte2, texte3: N.texte3, bordChamp: N.bordChamp, trait: N.trait, extremeClaire: N.surCouleurClaire, extremeSombre: N.surCouleurSombre, assombrit: false, etats }
      : { page: G.fond || N.blanc, surface: G.fond || N.blanc, fondGris: G.fond ? deriverFondGris(G.fond) : N.fondGris, encre: G.encre || N.noir, texte2: N.texte2, texte3: N.texte3, bordChamp: N.bordChamp, trait: N.trait, extremeClaire: G.fond || N.blanc, extremeSombre: G.encre || N.noir, assombrit: true, etats };
    const { principale, moyenne, pale } = G.teintes;
    const portes = [];
    const p = (id, regle, mesure, seuil) => portes.push({ id, regle, ok: mesure >= seuil, mesure: arrondir3(mesure), seuil });
    const pc = (id, regle, fg, bg, seuil) => p(id, regle, contraste(fg, bg), seuil);
    const pire = (fg, fonds) => Math.min(...fonds.map((bg) => contraste(fg, bg)));
    const t = versOklch(principale);
    const paleMode = sombre ? depuisOklch(SEUILS.paleSombreClarte, Math.min(SEUILS.paleSombreChroma, t.C * 0.3), t.h) : pale;
    const repli = { fond: M.assombrit ? G.encre0 : deriverProfonde(G.encre0, paleMode, M), survol: G.encreMoyenne };
    const profonde = deriverProfonde(principale, paleMode, M);
    if (!sombre) portes.push({ id: 'SRC-trois-hex', regle: 'SRC', ok: new Set([principale, moyenne, pale]).size === 3, mesure: new Set([principale, moyenne, pale]).size, seuil: 3 });
    pc(sombre ? 'D3-profonde-page' : 'R5-profonde-blanc', sombre ? 'D3' : 'R5', profonde, M.page, SEUILS.profonde);
    pc(sombre ? 'D3-profonde-pale' : 'R5-profonde-pale', sombre ? 'D3' : 'R5', profonde, paleMode, SEUILS.profonde);
    const a = choisirAction(M, repli, principale, profonde, moyenne);
    const alerte = etats.alerte;
    const dangerTexte = meilleurTexteSur(alerte.fort, M.extremeClaire, M.extremeSombre);
    const fondsFocus = sombre ? [M.page, M.surface, principale, moyenne, paleMode, profonde] : [M.page, principale, moyenne, paleMode, profonde];
    const focus = Math.min(...fondsFocus.map((f) => Math.max(contraste(M.encre, f), contraste(M.page, f))));
    const RA = sombre ? 'D5' : 'R6';
    p(RA + '-action-etats', RA, a.deltaEMin, SEUILS.actionDeltaE);
    const tous = Object.values(etats);
    if (sombre) {
      const fonds = [M.page, M.surface, paleMode, M.fondGris];
      p('D1-texte-courant', 'D1', pire(M.encre, fonds), SEUILS.corpsSombre);
      p('D2-texte-secondaire', 'D2', pire(M.texte2, fonds), SEUILS.texte);
      p('D2-texte-discret', 'D2', pire(M.texte3, fonds), SEUILS.texte);
      const couples = tous.flatMap((e) => [contraste(e.fort, e.fond), contraste(e.fort, M.page), ...(e.chromatique ? [contraste(e.fort, paleMode)] : [])]);
      p('D4-etats-texte', 'D4', Math.min(...couples), SEUILS.texte);
      pc('D4-danger-texte', 'D4', dangerTexte, alerte.fort, SEUILS.texte);
      p('D5-action-texte', 'D5', Math.min(contraste(a.texte, a.fond), contraste(a.texte, a.survol)), SEUILS.texte);
      p('D5-action-contour', 'D5', pire(a.contour, [M.page, paleMode]), SEUILS.texte);
      p('D6-bord-champ', 'D6', pire(M.bordChamp, [M.page, M.surface, paleMode]), SEUILS.nonTexte);
      pc('D6-bord-domaine', 'D6', profonde, M.page, SEUILS.nonTexte);
      p('D10-focus', 'D10', focus, SEUILS.focus);
    } else {
      const T = SEUILS.texte;
      const R4 = (id, fg, bg, s = T) => pc('R4-' + id, 'R4', fg, bg, s);
      R4('texte.corps-sur-fond.page', M.encre, M.page); R4('texte.corps-sur-fond.surface-douce', M.encre, paleMode); R4('texte.corps-sur-fond.neutre', M.encre, M.fondGris);
      R4('texte.secondaire-sur-fond.page', M.texte2, M.page); R4('texte.secondaire-sur-fond.surface-douce', M.texte2, paleMode);
      R4('texte.discret-sur-fond.page', M.texte3, M.page); R4('texte.discret-sur-fond.surface-douce', M.texte3, paleMode); R4('texte.discret-sur-fond.neutre', M.texte3, M.fondGris);
      R4('action.texte-sur-action.fond', a.texte, a.fond); R4('action.texte-sur-action.survol', a.texte, a.survol);
      R4('action.contour-sur-fond.page', a.contour, M.page); R4('action.contour-sur-fond.surface-douce', a.contour, paleMode);
      R4('danger.texte-sur-danger.fond', dangerTexte, alerte.fort); R4('desactive.texte-sur-desactive.fond', M.texte3, M.fondGris);
      p('R4-etats-texte', 'R4', Math.min(...tous.flatMap((e) => [contraste(e.fort, e.fond), contraste(e.fort, M.page)])), T);
      R4('bord.champ-sur-fond.page', M.bordChamp, M.page, SEUILS.nonTexte); R4('bord.champ-sur-fond.surface-douce', M.bordChamp, paleMode, SEUILS.nonTexte); R4('bord.domaine-sur-fond.page', profonde, M.page, SEUILS.nonTexte);
      p('R9-focus', 'R9', focus, SEUILS.focus);
    }
    const jetons = { fond: M.page, surface: M.surface, 'surface-2': paleMode, texte: M.encre, 'texte-2': M.texte2, bord: M.trait, 'bord-champ': M.bordChamp, accent: profonde, 'accent-texte': M.surface, 'accent-fond': paleMode, action: a.fond, 'action-texte': a.texte, 'action-survol': a.survol, focus: M.encre, ombre: OMBRE[mode], papier: sombre ? BLANC : M.surface };
    for (const e of ['ok', 'attention', 'alerte', 'info']) { jetons[e] = etats[e].fort; jetons[e + '-fond'] = etats[e].fond; }
    jetons['attention-filet'] = etats.attention.fort;
    return { jetons, portes };
  }

  /* ---------- résolution des 26 variables (copie de export-kit/lib/resoudre.mjs) ---------- */

  const PAS = 0.0025, PAS_ACTIF = 0.01, CL_MIN = 0.02, CL_MAX = 0.99;
  const sensLoin = (c, fonds) => (luminance(c) >= fonds.reduce((s, f) => s + luminance(f), 0) / fonds.length ? 1 : -1);
  function ajuster(couleur, exigences, sens) {
    const c = versOklch(couleur);
    for (let i = 1; ; i++) {
      const L = c.L + sens * PAS * i;
      if (L < CL_MIN || L > CL_MAX) return null;
      const h = depuisOklch(L, c.C, c.h);
      if (exigences.every((e) => contraste(h, e.fond) >= e.seuil)) return h;
    }
  }
  /* rend { valeurs, derive } ou lève une Error */
  function resoudre(jetons) {
    const v = { ...jetons }, derive = new Set();
    const corriger = (cle) => {
      const portes = PAIRES.filter((q) => q[0] === cle);
      if (!portes.length || portes.every(([, b, s]) => contraste(v[cle], v[b]) >= s)) return;
      const ex = portes.map(([, b, s]) => ({ fond: v[b], seuil: s }));
      const n = ajuster(v[cle], ex, sensLoin(v[cle], ex.map((e) => e.fond)));
      if (!n) throw new Error('aucune valeur conforme pour « ' + cle + ' »');
      v[cle] = n; derive.add(cle);
    };
    for (const cle of ['accent', 'texte', 'texte-2', 'accent-texte']) corriger(cle);
    const sens = (c, texte) => (luminance(texte) > luminance(c) ? -1 : 1);
    if (contraste(v['action-texte'], v.action) < SEUILS.texte) {
      const m = contraste(NOIR, v.action) >= contraste(BLANC, v.action) ? NOIR : BLANC;
      if (contraste(m, v.action) < SEUILS.texte) throw new Error('aucun texte lisible sur l\'action ' + v.action);
      v['action-texte'] = m; derive.add('action-texte');
    }
    if (contraste(v['action-texte'], v['action-survol']) < SEUILS.texte) {
      const n = ajuster(v['action-survol'], [{ fond: v['action-texte'], seuil: SEUILS.texte }], sens(v['action-survol'], v['action-texte']));
      if (!n) throw new Error('aucune valeur conforme pour « action-survol »');
      v['action-survol'] = n; derive.add('action-survol');
    }
    const base = versOklch(v['action-survol']), sa = sens(v['action-survol'], v['action-texte']);
    let trouve = null;
    for (let i = Math.round(0.03 / PAS_ACTIF); ; i++) {
      const L = base.L + sa * PAS_ACTIF * i;
      if (L < CL_MIN || L > CL_MAX) break;
      const h = depuisOklch(L, base.C, base.h);
      if (h !== v['action-survol'] && h !== v.action && contraste(v['action-texte'], h) >= SEUILS.texte) { trouve = h; break; }
    }
    if (!trouve) throw new Error('aucune valeur conforme pour « action-actif »');
    v['action-actif'] = trouve; derive.add('action-actif');
    for (const cle of ['bord-champ', 'focus', 'ok', 'attention', 'alerte', 'info', 'attention-filet']) corriger(cle);
    const echecs = PAIRES.filter(([a, b, s]) => contraste(v[a], v[b]) < s);
    if (echecs.length) throw new Error('porte(s) en échec après correction : ' + echecs.map(([a, b]) => a + ' sur ' + b).join(', '));
    return { valeurs: Object.fromEntries(CLES.map((c) => [c, v[c]])), derive: CLES.filter((c) => derive.has(c)) };
  }

  /* ---------- point d'entrée ---------- */

  const echec = (code, chemin, message, extra) => ({ code, chemin, message, ...extra });

  /**
   * Les 26 valeurs d'un mode, des graines.
   * @param {{ principal: string, secondaire?: string, encre?: string, fond?: string, mode: 'clair'|'sombre' }} graines  couleurs `#RRGGBB` (ou `#RGB`)
   * @returns {{ ok: boolean, valeurs: object|null, derive: string[], echecs: object[] }}
   */
  function deriverValeurs(graines) {
    const g = graines || {};
    const sortie = { ok: false, valeurs: null, derive: [], echecs: [] };
    if (g.mode !== 'clair' && g.mode !== 'sombre') { sortie.echecs.push(echec('mode-inconnu', '/mode', 'Le mode vaut « clair » ou « sombre ».')); return sortie; }
    for (const k of ['principal', 'secondaire', 'encre', 'fond']) {
      if (g[k] === undefined || g[k] === null) { if (k === 'principal') sortie.echecs.push(echec('graine-invalide', '/graines/principal', 'La graine « principal » est obligatoire.')); continue; }
      if (typeof g[k] !== 'string' || !(HEX.test(g[k]) || HEX_COURT.test(g[k]))) sortie.echecs.push(echec('graine-invalide', '/graines/' + k, 'La graine « ' + k + ' » doit être une couleur #RRGGBB.'));
    }
    if (sortie.echecs.length) return sortie;
    const teintes = deriverTeintes(g.principal);
    const encre = g.encre ? normaliser(g.encre) : null;
    const e = encre ? { encre, encreMoyenne: deriverEncres(encre).encreMoyenne } : deriverEncres(g.principal);
    const G = { teintes, fond: g.fond ? normaliser(g.fond) : null, encre, encre0: e.encre, encreMoyenne: e.encreMoyenne };
    const { jetons, portes } = calculerMode(g.mode, G);
    const tombees = portes.filter((q) => !q.ok);
    if (tombees.length) {
      sortie.echecs = tombees.map((q) => echec('porte-bloquante', '/portes/' + g.mode + '/' + q.id, 'Porte d\'interface en échec : thème refusé (' + g.mode + ', ' + q.id + ', ' + q.mesure + ' pour un seuil de ' + q.seuil + ')', { porte: q.id, regle: q.regle, mode: g.mode, mesure: q.mesure, seuil: q.seuil }));
      return sortie;
    }
    try {
      const r = resoudre(jetons);
      return { ok: true, valeurs: r.valeurs, derive: r.derive, echecs: [] };
    } catch (err) {
      sortie.echecs.push(echec('resolution-impossible', '/resolu/modes/' + g.mode + '/valeurs', 'Aucune valeur conforme pour une variable : thème refusé : ' + err.message, { mode: g.mode }));
      return sortie;
    }
  }

  return { deriverValeurs };
}));

/*
 * themedef.js — lire le thème d'un document Grist (ThemeDef 1.0) et en habiller un widget.
 *
 * Le moteur de formulaire ne lit jamais un ThemeDef (docs/THEMEDEF-SPEC.md, §1) : c'est l'HÔTE qui le lit, le résout, puis pose
 * les variables `--kit-*` (étage A, `kit-theme/0.1`). Ce module est cet hôte-là, pour tout widget de Form Builder :
 *
 *   1. LIRE  la table `Theme_document` du document, selon la règle de lecture du §3 (la même que celle d'Atlas) ;
 *   2. RÉSOUDRE le ThemeDef de la ligne active, pour un mode : les valeurs mesurées du `resolu` quand il y en a (appliquées sans
 *      être crues), sinon dérivées des graines (un aperçu, voir `deriver`) ; les surcharges viennent après ;
 *   3. POSER  les variables sur la page (jamais écrire : ce module ne crée ni ne modifie aucune table).
 *
 * > **Un lecteur ne croit jamais ce qu'il lit.** La table est une donnée non fiable : taille, version, profondeur, clés
 * > interdites et valeurs sont vérifiées à CHAQUE lecture. Un document invalide n'applique rien et dit pourquoi ; une table
 * > absente, vide, ou sans ligne active ne dit rien du tout (le rendu d'origine reste). La personne passe avant le thème :
 * > sous `forced-colors` ou `prefers-contrast: more`, rien n'est posé.
 */
(function (root, factory) {
  'use strict';
  var asNode = typeof process !== 'undefined' && process.versions && process.versions.node;
  if (asNode && typeof module === 'object' && module.exports) {
    module.exports = factory(require('./theme.js'), require('./theme-instance.js'), require('./derivation-valeurs.js'));
  } else if (typeof define === 'function' && define.amd) {
    define(['./theme', './theme-instance', './derivation-valeurs'], factory);
  } else {
    root.FormThemeDef = factory(root.FormTheme, root.FormThemeInstance, root.FormThemeDerivation);
  }
}(typeof self !== 'undefined' ? self : this, function (Theme, Instance, Derivation) {
  'use strict';

  var VERSION = 'themedef-1.0';
  var TABLE = 'Theme_document';
  var TAILLE_MAX = 16384;
  var PROFONDEUR_MAX = 6;
  var LIGNES_MAX = 50;
  var ATTENTE_HOTE = 400;
  var CLE_LIGNE = /^[a-z][a-z0-9-]{0,39}$/;
  var HEX = /^#[0-9a-fA-F]{6}$/;
  var CLES = ['fond', 'surface', 'surface-2', 'texte', 'texte-2', 'bord', 'bord-champ', 'accent', 'accent-texte', 'accent-fond',
    'action', 'action-texte', 'action-survol', 'action-actif', 'focus', 'ok', 'ok-fond', 'attention', 'attention-fond', 'attention-filet',
    'alerte', 'alerte-fond', 'info', 'info-fond', 'papier', 'ombre'];

  function propre(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function lire(doc, chemin) {
    var c = doc;
    for (var i = 0; i < chemin.length; i++) {
      if (!c || typeof c !== 'object' || !propre(c, chemin[i])) return undefined;
      c = c[chemin[i]];
    }
    return c;
  }

  // ── Couleurs ────────────────────────────────────────────────────────────────

  function rgb(h) { var n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function hexDe(c) {
    return '#' + c.map(function (v) { var s = Math.max(0, Math.min(255, Math.round(v))).toString(16); return s.length < 2 ? '0' + s : s; }).join('');
  }
  function couleurSure(v) { return typeof v === 'string' && HEX.test(v.trim()) ? v.trim().toLowerCase() : ''; }
  /** `t` de b dans a : 0 donne a, 1 donne b. */
  function melanger(a, b, t) {
    var x = rgb(a); var y = rgb(b);
    return hexDe([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
  }
  function luminance(h) {
    var c = rgb(h);
    function lin(v) { v = v / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  }
  /** Le contraste WCAG de deux couleurs #RRGGBB, ou `null` si l'une n'en est pas une. */
  function contraste(a, b) {
    if (!couleurSure(a) || !couleurSure(b)) return null;
    var x = luminance(a); var y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  function rapport(a, b) { return contraste(a, b) || 1; }
  /** Rapproche `couleur` de `vers` (noir ou blanc) jusqu'à `seuil`:1 sur `fond`. */
  function redresser(couleur, fond, seuil, vers) {
    var c = couleur;
    for (var i = 0; i < 24 && rapport(c, fond) < seuil; i++) c = melanger(c, vers, 0.12);
    return c;
  }
  function meilleurTexte(sur) { return rapport('#ffffff', sur) >= rapport('#161616', sur) ? '#ffffff' : '#161616'; }
  function clair(h) { return rapport(h, '#ffffff') < rapport(h, '#000000'); }

  var ETATS = { ok: ['succes', '#18753c'], attention: ['attention', '#b34000'], alerte: ['erreur', '#ce0500'], info: ['information', '#0063cb'] };

  /**
   * Les 26 variables d'un thème, tirées de graines — un APERÇU.
   *
   * Le compilateur du kit reste seul juge d'un thème ; ceci en donne une lecture assez fidèle pour habiller un widget avec les
   * couleurs choisies. Les couleurs choisies sont gardées ; seul ce qui rendrait le texte, le bouton ou un titre illisible
   * (sous 3:1) est redressé — et dit dans `remarques`.
   *
   * @param {object} e `{ principal, secondaire, encre, fond, etats, sombre, sombreCouleurs }`
   * @param {string} mode `clair` ou `sombre`
   * @returns {{vars:Object<string,string>, remarques:string[]}} `vars` : nom court (`action`) → valeur (#rrggbb, ou rgba pour `ombre`)
   */
  function deriver(e, mode) {
    e = e || {};
    var sombre = mode === 'sombre';
    var explicite = e.sombre === 'explicite';
    var s = e.sombreCouleurs || {};
    var remarques = [];

    var principal = couleurSure(e.principal) || '#3d4f63';
    var secondaire = couleurSure(e.secondaire);
    var encre = couleurSure(e.encre);
    var fond = couleurSure(e.fond);
    if (sombre) {
      if (explicite) {
        principal = couleurSure(s.principal) || principal;
        encre = couleurSure(s.encre) || '#f6f6f6';
        fond = couleurSure(s.fond) || '#161616';
      } else {
        encre = '#f6f6f6';
        fond = '#161616';
      }
    } else {
      fond = fond || '#f6f6f6';
    }
    var surface = sombre ? melanger(fond, '#ffffff', 0.06) : (clair(fond) ? '#ffffff' : melanger(fond, '#ffffff', 0.08));
    // Le sens du redressement suit la teinte du fond (un fond noir en mode clair existe) : vers le noir sur du clair, vers le blanc sur du sombre.
    var vers = clair(surface) ? '#000000' : '#ffffff';
    var sur = meilleurTexte(surface);
    var texte = encre || sur;
    if (rapport(texte, surface) < 3) {
      remarques.push('Le texte est trop proche du fond (' + (Math.round(rapport(texte, surface) * 100) / 100) + ':1) : l’aperçu le redresse pour rester lisible.');
      texte = sur;
    }
    var texte2 = melanger(texte, surface, 0.3);
    if (rapport(texte2, surface) < 4.5) texte2 = texte;

    var action = principal;
    if (sombre && !explicite) action = redresser(principal, surface, 4.5, '#ffffff');
    if (rapport(action, surface) < 3) {
      remarques.push('La couleur principale est trop proche du fond pour un bouton : l’aperçu l’assombrit (ou l’éclaircit) pour rester visible.');
      action = redresser(action, surface, 3, vers);
    }
    var accent = secondaire || action;
    if (rapport(accent, surface) < 3) {
      remarques.push('La couleur secondaire est trop proche du fond pour des titres : l’aperçu la fonce pour rester lisible.');
      accent = redresser(accent, surface, 3, vers);
    }
    var vars = {
      'fond': fond, 'surface': surface, 'surface-2': melanger(fond, texte, 0.06),
      'texte': texte, 'texte-2': texte2,
      'bord': melanger(surface, texte, 0.2), 'bord-champ': redresser(melanger(surface, texte, 0.3), surface, 3, texte),
      'accent': accent, 'accent-texte': meilleurTexte(accent), 'accent-fond': melanger(surface, accent, 0.12),
      'action': action, 'action-texte': meilleurTexte(action),
      'action-survol': melanger(action, vers, 0.14), 'action-actif': melanger(action, vers, 0.26),
      'focus': rapport(action, surface) >= 3 ? action : texte,
      'papier': '#ffffff', 'ombre': 'rgba(0, 0, 0, 0.25)'
    };
    var etats = e.etats || {};
    Object.keys(ETATS).forEach(function (cle) {
      var base = couleurSure(etats[ETATS[cle][0]]) || ETATS[cle][1];
      if (rapport(base, surface) < 4.5) base = redresser(base, surface, 4.5, vers);
      vars[cle] = base;
      vars[cle + '-fond'] = melanger(surface, base, sombre ? 0.2 : 0.12);
    });
    vars['attention-filet'] = vars.attention;
    return { vars: vars, remarques: remarques };
  }

  // ── Lire la table ───────────────────────────────────────────────────────────

  /** La taille en octets UTF-8, pas en caractères : « é » en pèse deux. */
  function octets(texte) {
    try { return new TextEncoder().encode(texte).length; } catch (e) { return texte.length; }
  }

  /**
   * La forme d'un document : le niveau 1 est la racine, et CHAQUE valeur compte un niveau, feuilles comprises (comme Atlas) ; un
   * document qui passe le sixième niveau est refusé. Une clé `__proto__`, `constructor` ou `prototype` aussi, où qu'elle soit.
   *
   * @returns {string|null} `profondeur`, `cle-interdite`, ou rien
   */
  function defautDeForme(v, niveau) {
    if (niveau > PROFONDEUR_MAX) return 'profondeur';
    if (v === null || typeof v !== 'object') return null;
    var cles = Object.keys(v);
    for (var i = 0; i < cles.length; i++) {
      if (!Array.isArray(v) && (cles[i] === '__proto__' || cles[i] === 'constructor' || cles[i] === 'prototype')) return 'cle-interdite';
      var d = defautDeForme(v[cles[i]], niveau + 1);
      if (d) return d;
    }
    return null;
  }

  function objetSimple(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

  /**
   * Un ThemeDef lu comme une donnée non fiable.
   *
   * @param {string|object} contenu le texte JSON de la colonne `themedef`, ou l'objet déjà lu
   * Refus (le document n'applique rien) : `trop-gros` (16 Ko en octets), `json`, `type`, `profondeur`, `cle-interdite`, `version`, `section`
   * (graines, modes, surcharges ou exigences qui n'est pas un objet), `principal` (absent ou pas #RRGGBB), `sombre` (hors liste),
   * `explicite-incomplet` (mode sombre explicite sans ses 26 valeurs), `exigence` (un seuil plus lâche que 4,5 ou 3). Le reste (clé
   * inconnue, surcharge refusée, police hors liste, graine facultative mal écrite, `resolu`) s'écarte sans refuser le document.
   *
   * @returns {{ok:boolean, themedef?:object, erreur?:string}}
   */
  function lireThemeDef(contenu) {
    var td = contenu;
    if (typeof contenu === 'string') {
      if (octets(contenu) > TAILLE_MAX) return { ok: false, erreur: 'trop-gros' };
      try { td = JSON.parse(contenu); } catch (e) { return { ok: false, erreur: 'json' }; }
    }
    if (!td || typeof td !== 'object' || Array.isArray(td)) return { ok: false, erreur: 'type' };
    var texte;
    try { texte = JSON.stringify(td); } catch (e2) { return { ok: false, erreur: 'json' }; }
    if (octets(texte) > TAILLE_MAX) return { ok: false, erreur: 'trop-gros' };
    var defaut = defautDeForme(td, 1);
    if (defaut) return { ok: false, erreur: defaut };
    if (td.version !== VERSION) return { ok: false, erreur: 'version' };
    var sections = ['graines', 'modes', 'surcharges', 'exigences'];
    for (var i = 0; i < sections.length; i++) {
      if (propre(td, sections[i]) && !objetSimple(td[sections[i]])) return { ok: false, erreur: 'section' };
    }
    var principal = lire(td, ['graines', 'principal']);
    if (typeof principal !== 'string' || !HEX.test(principal)) return { ok: false, erreur: 'principal' };
    // Les deux jeux de surcharges, quand ils sont dits, sont des objets (un tableau, ou `null`, est refusé).
    var jeux = td.surcharges || {};
    var modesJeux = ['clair', 'sombre'];
    for (var j = 0; j < modesJeux.length; j++) {
      if (propre(jeux, modesJeux[j]) && !objetSimple(jeux[modesJeux[j]])) return { ok: false, erreur: 'section' };
    }
    var sombre = lire(td, ['modes', 'sombre']);
    if (sombre !== undefined && ['aucun', 'derive', 'explicite'].indexOf(sombre) === -1) return { ok: false, erreur: 'sombre' };
    if (sombre === 'explicite') {
      var s = lire(td, ['surcharges', 'sombre']);
      // Complet : les 26 valeurs, chacune admise (une valeur refusée manque autant qu'une valeur absente).
      var complet = objetSimple(s) && Object.keys(juger(s)).length === CLES.length;
      if (!complet) return { ok: false, erreur: 'explicite-incomplet' };
    }
    var ex = td.exigences || {};
    if (propre(ex, 'contrasteTexte') && !(typeof ex.contrasteTexte === 'number' && ex.contrasteTexte >= 4.5)) return { ok: false, erreur: 'exigence' };
    if (propre(ex, 'contrasteComposant') && !(typeof ex.contrasteComposant === 'number' && ex.contrasteComposant >= 3)) return { ok: false, erreur: 'exigence' };
    return { ok: true, themedef: td };
  }

  /** La table en colonnes (`fetchTable`) → des lignes. */
  function lignesDeTable(colonnes) {
    if (!colonnes || typeof colonnes !== 'object' || Array.isArray(colonnes)) return [];
    // Une colonne qui n'est pas un tableau (un texte, un nombre) est ignorée ; la table a la longueur de la plus longue des colonnes qu'on lit.
    var noms = Object.keys(colonnes).filter(function (k) { return Array.isArray(colonnes[k]); });
    var n = 0;
    ['id', 'cle', 'themedef', 'actif'].forEach(function (k) { if (Array.isArray(colonnes[k]) && colonnes[k].length > n) n = colonnes[k].length; });
    var out = [];
    for (var i = 0; i < n && i < LIGNES_MAX; i++) {
      var l = {};
      noms.forEach(function (k) { l[k] = colonnes[k][i]; });
      out.push(l);
    }
    return out;
  }

  /**
   * La ligne active : au plus UNE, `actif` strictement vrai, clé conforme. Plusieurs lignes actives : rien n'est appliqué et
   * l'avertissement `plusieurs-actifs` est émis. Aucune : rien, sans bruit.
   *
   * @returns {{ligne:object|null, avertissements:Array}}
   */
  function choisirActif(lignes) {
    var toutes = Array.isArray(lignes) ? lignes : [];
    var avertissements = [];
    // Au-delà de cinquante lignes, les suivantes ne sont pas examinées, et on le dit.
    if (toutes.length > LIGNES_MAX) avertissements.push({ code: 'lignes-ignorees', nombre: toutes.length - LIGNES_MAX });
    var actifs = toutes.slice(0, LIGNES_MAX).filter(function (l) {
      return l && l.actif === true && typeof l.cle === 'string' && CLE_LIGNE.test(l.cle);
    });
    if (actifs.length > 1) {
      avertissements.push({ code: 'plusieurs-actifs', nombre: actifs.length, conseil: 'Plusieurs thèmes sont actifs dans ce document : aucun n’est appliqué.' });
      return { ligne: null, avertissements: avertissements };
    }
    return { ligne: actifs[0] || null, avertissements: avertissements };
  }

  // ── Résoudre et poser ───────────────────────────────────────────────────────

  function juger(vars) {
    // Une valeur de l'étage A s'écrit sans espace autour (le juge du moteur, lui, les retirait) : « #fff » avec un espace est refusée.
    var nets = {};
    Object.keys(vars).forEach(function (k) { if (typeof vars[k] !== 'string' || vars[k] === vars[k].trim()) nets[k] = vars[k]; });
    vars = nets;
    if (Theme && typeof Theme.valider === 'function') return Theme.valider(vars).applique;
    var out = {};
    Object.keys(vars).forEach(function (k) {
      var nom = k.indexOf('--kit-') === 0 ? k.slice(6) : k;
      if (CLES.indexOf(nom) !== -1 && couleurSure(vars[k])) out['--kit-' + nom] = couleurSure(vars[k]);
    });
    return out;
  }

  /** Les modes qu'un ThemeDef propose : le clair, et le sombre sauf s'il dit « aucun ». */
  function modesDe(td) {
    return lire(td, ['modes', 'sombre']) === 'aucun' ? ['clair'] : ['clair', 'sombre'];
  }

  /**
   * Un ThemeDef résolu pour un mode.
   *
   * Les valeurs mesurées de `resolu` s'appliquent quand elles y sont (sans être crues : le résultat reste `verifie: false`) ;
   * sinon les graines en donnent un aperçu. Les surcharges du mode, un sous-ensemble des 26 clés, passent en dernier.
   *
   * @returns {{mode:string, source:'resolu'|'graines', vars:Object<string,string>, remarques:string[], verifie:false}} `vars` : `--kit-*` → valeur
   */
  /**
   * Les 22 paires que le kit mesure sur un `resolu` (docs/THEMEDEF-SPEC.md §5, arbitrage du 01/11/2026) : [premier plan, arrière-plan].
   * Le seuil se choisit selon le PREMIER PLAN : `bord-champ`, `focus` et `attention-filet` prennent le seuil des composants (3:1), toutes
   * les autres paires celui du texte (4,5:1). `bord` est décoratif : dans aucune paire. Un test compare cette liste à celle du kit.
   */
  var PAIRES = [
    ['texte', 'fond'], ['texte', 'surface'], ['texte-2', 'fond'], ['texte-2', 'surface'], ['accent', 'fond'], ['accent', 'surface'],
    ['accent-texte', 'accent'], ['action-texte', 'action'], ['action-texte', 'action-survol'], ['action-texte', 'action-actif'],
    ['bord-champ', 'surface'], ['focus', 'fond'], ['focus', 'surface'],
    ['ok', 'ok-fond'], ['ok', 'surface'], ['attention', 'attention-fond'], ['attention', 'surface'],
    ['alerte', 'alerte-fond'], ['alerte', 'surface'], ['info', 'info-fond'], ['info', 'surface'],
    ['attention-filet', 'surface']
  ];
  var PREMIERS_PLANS_COMPOSANT = ['bord-champ', 'focus', 'attention-filet'];

  /** Les seuils d'un document : ses exigences renforcent chaque famille, jamais elles ne la relâchent. */
  function seuilsDe(td) {
    var e = lire(td, ['exigences']);
    e = e && typeof e === 'object' && !Array.isArray(e) ? e : {};
    return {
      texte: typeof e.contrasteTexte === 'number' && e.contrasteTexte > 4.5 ? e.contrasteTexte : 4.5,
      composant: typeof e.contrasteComposant === 'number' && e.contrasteComposant > 3 ? e.contrasteComposant : 3
    };
  }

  var MOTIF_HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
  var MOTIF_FONCTION = /^(rgb|hsl)\(\s*([^)]*?)\s*\)$/;
  var MOTIF_NOMBRE = /^[0-9]+(?:\.[0-9]+)?%?$/;

  function depuisHsl(h, sat, lum) {
    var a = sat * Math.min(lum, 1 - lum);
    function k(n) { return (n + h / 30) % 12; }
    return [0, 8, 4].map(function (n) { return Math.round((lum - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))) * 255); });
  }

  /**
   * [r, g, b] (0 à 255) d'une couleur OPAQUE, comme le lecteur du kit la mesure : #RGB, #RRGGBB, rgb() ou hsl() à trois nombres (pourcentages admis,
   * saturation et clarté écrêtées à 100 %, canaux entiers) ; `null` pour le reste (var(), transparence, 4 ou 8 chiffres) : une valeur qu'on ne sait pas
   * mesurer ne fait jamais échouer une paire.
   */
  function rvb(valeur) {
    if (typeof valeur !== 'string') return null;
    var h = MOTIF_HEX.exec(valeur);
    if (h) {
      var six = h[1].length === 3 ? h[1].split('').map(function (c) { return c + c; }).join('') : h[1];
      return [0, 2, 4].map(function (i) { return parseInt(six.slice(i, i + 2), 16); });
    }
    var f = MOTIF_FONCTION.exec(valeur);
    if (!f) return null;
    var t = f[2].split(/[\s,]+/);
    if (t.length !== 3 || !t.every(function (x) { return MOTIF_NOMBRE.test(x); })) return null;
    var n = t.map(parseFloat);
    if (f[1] === 'rgb') return t.map(function (x, i) { return Math.min(255, Math.round(x.charAt(x.length - 1) === '%' ? n[i] * 2.55 : n[i])); });
    return depuisHsl(n[0], Math.min(1, n[1] / 100), Math.min(1, n[2] / 100));
  }

  function contrasteRvb(a, b) {
    function lum(c) {
      var l = c.map(function (v) { var x = v / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
      return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
    }
    var la = lum(a); var lb = lum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  /** Mesure les 22 paires sur des valeurs courtes (`texte`, `fond`…). Rend les paires qui échouent, avec la mesure TRONQUÉE à deux décimales. */
  function mesurerPaires(valeurs, seuils) {
    var echecs = [];
    PAIRES.forEach(function (p) {
      var a = rvb(valeurs[p[0]]); var b = rvb(valeurs[p[1]]);
      if (!a || !b) return;
      var seuil = PREMIERS_PLANS_COMPOSANT.indexOf(p[0]) !== -1 ? seuils.composant : seuils.texte;
      var c = contrasteRvb(a, b);
      if (c < seuil) echecs.push({ paire: p[0] + '-sur-' + p[1], mesure: Math.floor(c * 100) / 100, seuil: seuil });
    });
    return echecs;
  }

  function refuse(code, echecs, chemin) { return { code: code, echecs: echecs || [], chemin: chemin }; }

  function resoudre(td, mode) {
    var dispo = modesDe(td);
    var m = mode === 'sombre' && dispo.indexOf('sombre') !== -1 ? 'sombre' : 'clair';
    var remarques = [];
    var source = 'graines';
    var brut;
    // En sombre « explicite », les surcharges font la base et le resolu n'est pas consulté.
    var explicite = m === 'sombre' && lire(td, ['modes', 'sombre']) === 'explicite';
    var mesure = explicite ? null : lire(td, ['resolu', 'modes', m, 'valeurs']);
    var chemin = '/resolu/modes/' + m + '/valeurs';
    var seuils = seuilsDe(td);
    if (mesure && typeof mesure === 'object' && !Array.isArray(mesure)) {
      brut = {};
      Object.keys(mesure).forEach(function (k) { brut[k] = mesure[k]; });
      source = 'resolu';
      // Un resolu ne fait pas foi : il doit être COMPLET (les 26 valeurs, toutes lisibles) et tenir les 22 paires. Sinon le thème est refusé en entier :
      // jamais d'application partielle, jamais de retour sur les graines (un document incohérent n'est pas réparé en silence).
      var lisibles = Object.keys(juger(Object.assign({}, brut))).length;
      if (lisibles < CLES.length) return { mode: m, source: source, vars: {}, remarques: [], verifie: false, refus: refuse('resolu-incomplet', [], chemin) };
      var avant = mesurerPaires(brut, seuils);
      if (avant.length) return { mode: m, source: source, vars: {}, remarques: [], verifie: false, refus: refuse('contraste-insuffisant', avant, chemin) };
    } else {
      var g = td.graines || {};
      if (Derivation && !explicite) {
        // La dérivation du KIT (copie mécanique) : exactement les valeurs du compilateur, et ses portes d'interface. Un thème qu'elle refuse est refusé en entier.
        var k = Derivation.deriverValeurs({ principal: g.principal, secondaire: g.secondaire, encre: g.encre, fond: g.fond, mode: m });
        if (!k.ok) {
          var portes = (k.echecs || []).map(function (e) { return { paire: e.porte || e.code, mesure: e.mesure, seuil: e.seuil }; });
          return { mode: m, source: source, vars: {}, remarques: [], verifie: false, refus: refuse('contraste-insuffisant', portes, '/graines') };
        }
        brut = {};
        Object.keys(k.valeurs).forEach(function (cle) { brut[cle] = String(k.valeurs[cle]).toLowerCase(); });
        remarques = [];
      } else {
        // Sans la copie du kit, ou pour un sombre « explicite » (que la copie ne connaît pas) : la dérivation d'origine, un aperçu non mesuré.
        var d = deriver({ principal: g.principal, secondaire: g.secondaire, encre: g.encre, fond: g.fond, sombre: lire(td, ['modes', 'sombre']) }, m);
        brut = d.vars;
        remarques = d.remarques;
      }
    }
    var sur = lire(td, ['surcharges', m]);
    if (sur && typeof sur === 'object' && !Array.isArray(sur)) {
      // Une surcharge dont la valeur est refusée est IGNORÉE : elle n'efface pas la valeur que le thème avait déjà.
      Object.keys(sur).forEach(function (k) {
        var nom = k.indexOf('--kit-') === 0 ? k.slice(6) : k;
        if (CLES.indexOf(nom) === -1) return;
        var essai = {}; essai[nom] = sur[k];
        if (Object.keys(juger(essai)).length === 1) brut[nom] = sur[k];
      });
    }
    var final = juger(brut);
    if (source === 'resolu') {
      // Le résultat APRÈS surcharges est mesuré aussi : une surcharge qui casse une paire fait refuser le thème.
      var apres = mesurerPaires(depuisVarsKit(final), seuils);
      if (apres.length) return { mode: m, source: source, vars: {}, remarques: [], verifie: false, refus: refuse('contraste-insuffisant', apres, chemin) };
    }
    return { mode: m, source: source, vars: final, remarques: remarques, verifie: false, refus: null };
  }

  /** Les variables `--kit-*` jugées, sous leurs noms courts. */
  function depuisVarsKit(vars) {
    var o = {};
    Object.keys(vars).forEach(function (k) { o[k.indexOf('--kit-') === 0 ? k.slice(6) : k] = vars[k]; });
    return o;
  }

  /** Ce que la page d'origine lit sous d'autres noms : on les accorde au thème, pour que tout suive. */
  var ALIAS = { '--kit-fond': '--fond-page', '--kit-surface': '--fond-carte', '--kit-texte': '--encre', '--kit-texte-2': '--encre-douce', '--kit-bord': '--bord' };

  /** Pose les variables sur un élément (la racine du document, ou un conteneur). Rend les noms posés, pour les retirer. */
  function appliquer(racine, vars) {
    var noms = [];
    if (!racine || !racine.style || typeof racine.style.setProperty !== 'function') return noms;
    Object.keys(vars || {}).forEach(function (k) {
      racine.style.setProperty(k, vars[k]);
      noms.push(k);
      if (ALIAS[k]) { racine.style.setProperty(ALIAS[k], vars[k]); noms.push(ALIAS[k]); }
    });
    return noms;
  }

  function retirer(racine, noms) {
    if (!racine || !racine.style || typeof racine.style.removeProperty !== 'function') return;
    (noms || []).forEach(function (n) { racine.style.removeProperty(n); });
  }

  function mediaVrai(requete) {
    try { return typeof matchMedia === 'function' && matchMedia(requete).matches; } catch (e) { return false; }
  }

  /** Le mode que la personne demande à son système. */
  function modeSysteme() { return mediaVrai('(prefers-color-scheme: dark)') ? 'sombre' : 'clair'; }

  /** La personne passe avant le thème : contraste forcé ou renforcé. */
  function personneImpose() { return mediaVrai('(forced-colors: active)') || mediaVrai('(prefers-contrast: more)'); }

  // ── Le thème de Grist (l'étage « hôte ») ────────────────────────────────────

  /**
   * Quand une page de widget charge `grist-plugin-api.js`, Grist lui pousse le thème de la personne : l'attribut `data-grist-appearance`
   * (`light` ou `dark`) et `data-grist-theme` sur <html>, et une feuille `#grist-theme` qui déclare `--grist-theme-<nom>`. Sur une instance
   * qui a son propre `custom.css` (celle de la DINUM, en palette La Suite), ces variables portent SA palette. Mesuré par le kit en Grist réel
   * (appkit, lot T5) ; ce lecteur en reprend la lecture et les portes, sans dépendre d'appkit.
   *
   * On ne reprend que le MODE et la couleur d'ACTION (fond des boutons principaux) : le reste du thème est dérivé de cette couleur par `deriver`,
   * avec ses garde-fous de lisibilité. Jamais une couleur dont on n'est pas sûr (voir `lireCouleur`).
   */
  var VARIABLES_HOTE = { fond: 'control-primary-bg', texte: 'control-primary-fg', survol: 'control-primary-hover-bg' };
  var ACTION_ORIGINE = '#000091';
  var NOMS_COULEURS = { white: '#ffffff', black: '#000000' };

  /**
   * Une couleur lue de l'hôte vers `#rrggbb` (minuscules), ou `''` : hexadécimal court ou long, `rgb()` / `rgba()` OPAQUES, `white`, `black`.
   * Une couleur transparente ou d'une forme inconnue est refusée : on ne devine pas ce qui se trouve dessous.
   */
  function lireCouleur(brut) {
    if (typeof brut !== 'string') return '';
    var t = brut.trim().toLowerCase();
    if (propre(NOMS_COULEURS, t)) return NOMS_COULEURS[t];
    if (/^#[0-9a-f]{6}$/.test(t)) return t;
    if (/^#[0-9a-f]{3}$/.test(t)) return '#' + t[1] + t[1] + t[2] + t[2] + t[3] + t[3];
    var m = /^rgba?\(\s*(\d{1,3})\s*[ ,]\s*(\d{1,3})\s*[ ,]\s*(\d{1,3})\s*(?:[,/]\s*([0-9.]+%?)\s*)?\)$/.exec(t);
    if (!m) return '';
    var c = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (c.some(function (x) { return x > 255; })) return '';
    if (m[4] !== undefined) {
      var a = m[4].charAt(m[4].length - 1) === '%' ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
      if (!(a >= 1)) return '';
    }
    return hexDe(c);
  }

  /** L'apparence annoncée par l'hôte (`light`, `dark`) vers le mode du kit, `null` quand elle est absente ou inconnue. */
  function lireApparenceHote(brut) {
    var t = typeof brut === 'string' ? brut.trim().toLowerCase() : '';
    return t === 'dark' ? 'sombre' : t === 'light' ? 'clair' : null;
  }

  /** Une variable de l'hôte résolue en couleur : la valeur déclarée, sinon (`var()`, `color-mix()`…) lue telle que le navigateur la calcule. */
  function couleurHote(doc, fenetre, nom) {
    var racine = doc.documentElement;
    var cs = fenetre.getComputedStyle ? fenetre.getComputedStyle(racine) : null;
    var brut = cs ? String(cs.getPropertyValue('--grist-theme-' + nom) || '').trim() : '';
    if (!brut) return '';
    var direct = lireCouleur(brut);
    if (direct) return direct;
    try {
      var sonde = doc.createElement('span');
      sonde.style.color = 'var(--grist-theme-' + nom + ')';
      sonde.style.display = 'none';
      racine.appendChild(sonde);
      var calcule = fenetre.getComputedStyle(sonde).color;
      racine.removeChild(sonde);
      return lireCouleur(calcule);
    } catch (e) { return ''; }
  }

  /**
   * Ce que Grist annonce à ce widget, ou `null` hors de Grist (aucun attribut, aucune variable).
   * @param {{doc?:Document, fenetre?:Window}} [opts]
   * @returns {{apparence:string|null, nom:string|null, couleurs:{fond:string, texte:string, survol:string}}|null}
   */
  function lireHote(opts) {
    opts = opts || {};
    var fenetre = opts.fenetre || (typeof window !== 'undefined' ? window : null);
    var doc = opts.doc || (typeof document !== 'undefined' ? document : null);
    if (!fenetre || !doc || !doc.documentElement) return null;
    var h = doc.documentElement;
    var apparence = lireApparenceHote(h.getAttribute('data-grist-appearance'));
    var couleurs = {};
    Object.keys(VARIABLES_HOTE).forEach(function (role) { couleurs[role] = couleurHote(doc, fenetre, VARIABLES_HOTE[role]); });
    var nomBrut = h.getAttribute('data-grist-theme');
    var nom = typeof nomBrut === 'string' && nomBrut.trim() ? nomBrut.trim().slice(0, 60) : null;
    // Les variables que lit le contrat de l'instance (docs/THEMEDEF-INSTANCE-GRIST.md) : les couleurs, résolues par le navigateur, et la pile de polices brute.
    var vars = {};
    if (Instance && Instance.CLES_INSTANCE) {
      Instance.CLES_INSTANCE.forEach(function (cle) {
        if (cle === 'font-family') {
          var cs = fenetre.getComputedStyle ? fenetre.getComputedStyle(h) : null;
          var brute = cs ? String(cs.getPropertyValue('--grist-theme-font-family') || '').trim() : '';
          if (brute) vars[cle] = brute;
        } else {
          var c = couleurHote(doc, fenetre, cle);
          if (c) vars[cle] = c;
        }
      });
    }
    if (!apparence && !couleurs.fond && !couleurs.texte && !couleurs.survol && !Object.keys(vars).length) return null;
    return { apparence: apparence, nom: nom, couleurs: couleurs, vars: vars };
  }

  /**
   * Le thème qu'on peut tirer de ce que Grist annonce (docs/THEMEDEF-INSTANCE-GRIST.md, décisions D-A et D-B de l'auteur) :
   *
   *   1. le CONTRAT du kit (`shared/theme-instance.js`, copie) transforme les variables de Grist en graines : mode, couleur d'action (première candidate à 4,5:1, sinon
   *      redressée), et, en clair, fond et texte de l'instance ;
   *   2. la DÉRIVATION du kit (`shared/derivation-valeurs.js`, copie) en tire les 26 valeurs, exactement celles du compilateur ;
   *   3. les 22 paires de lisibilité sont MESURÉES sur ce résultat. Une paire qui échoue : on retombe sur l'action seule, puis sur l'origine. Jamais d'application à moitié ;
   *   4. en sombre, fond et texte de l'instance sont des graines du mode clair : ils ne se superposent aux valeurs dérivées que si les paires tiennent encore (politique du widget,
   *      écart E7 de THEMEDEF-ALIGNEMENT.md), sinon l'action seule est gardée et on le dit.
   *
   * La POLICE de l'instance n'est pas reprise : aucune des 26 variables du kit n'est une police. La pile est rendue (`pile`) pour un widget qui saurait la poser.
   * Un hôte clair sans couleur reprenable ne change rien (l'origine est déjà claire) : `null`. Un hôte sombre sans couleur d'action donne le thème sombre de l'apparence
   * d'origine (son action bleue), jamais une couleur inventée. Sans les deux copies du kit, aucun thème de l'hôte n'est posé.
   *
   * @param {object|null} hote la sortie de `lireHote`
   * @param {{mode?:string}} [opts] `mode` : conservé pour compatibilité ; l'apparence que l'hôte annonce prime, et le contrat refuse une apparence absente
   * @returns {{vars:Object<string,string>, mode:string, nom:string, remarques:string[], action:string, repris:{fond:boolean, texte:boolean}, pile:string|null}|null}
   */
  function themeHote(hote, opts) {
    if (!hote || typeof hote !== 'object' || !Instance || !Derivation) return null;
    var mode = hote.apparence === 'sombre' || hote.apparence === 'clair' ? hote.apparence : null;
    if (!mode) return null;
    var hvars = hote.vars && typeof hote.vars === 'object' ? Object.assign({}, hote.vars) : {};
    // Une lecture à l'ancienne forme (la seule couleur des boutons dans `couleurs.fond`) reste lisible : c'est `control-primary-bg`.
    if (!hvars['control-primary-bg'] && hote.couleurs && hote.couleurs.fond) hvars['control-primary-bg'] = hote.couleurs.fond;
    var r = Instance.themeInstance({ apparence: mode, vars: hvars });
    if (r.refus) return null;
    var remarques = [];
    var action = r.themedef ? r.themedef.graines.principal : '';
    var principal = action;
    if (!principal) {
      if (mode !== 'sombre') return null;
      principal = ACTION_ORIGINE;
    }
    (r.notes || []).forEach(function (n) {
      if (n.code === 'action-redressee') remarques.push('La couleur des boutons de Grist ne se détachait pas assez du fond (4,5:1 demandés) : elle est ajustée pour rester lisible.');
      else if (n.code === 'texte-redresse') remarques.push('Le texte de Grist ne se détachait pas assez du fond (4,5:1 demandés) : il est ajusté pour rester lisible.');
    });
    var seuils = seuilsDe({});
    function deriveEtMesure(graines) {
      var d = Derivation.deriverValeurs(Object.assign({}, graines, { mode: mode }));
      if (!d || !d.ok) return null;
      var val = {};
      Object.keys(d.valeurs).forEach(function (k) { val[k] = String(d.valeurs[k]).toLowerCase(); });
      return mesurerPaires(val, seuils).length ? null : val;
    }
    var graines = { principal: principal };
    var repris = { fond: false, texte: false };
    var valeurs = null;
    if (mode === 'clair' && r.themedef) {
      if (r.themedef.graines.fond) graines.fond = r.themedef.graines.fond;
      if (r.themedef.graines.encre) graines.encre = r.themedef.graines.encre;
      valeurs = deriveEtMesure(graines);
      if (valeurs) { repris.fond = !!graines.fond; repris.texte = !!graines.encre; }
      else if (graines.fond || graines.encre) {
        remarques.push("Le fond et le texte de Grist n'ont pas pu être repris tout en gardant le formulaire lisible : seule la couleur des boutons est reprise.");
        graines = { principal: principal };
      }
    }
    if (!valeurs) valeurs = deriveEtMesure(graines);
    if (!valeurs) return null;
    if (mode === 'sombre' && (r.fond || r.texte)) {
      var essai = Object.assign({}, valeurs);
      if (r.fond) essai.fond = r.fond;
      if (r.texte) essai.texte = r.texte;
      if (mesurerPaires(essai, seuils).length === 0) { valeurs = essai; repris.fond = !!r.fond; repris.texte = !!r.texte; }
      else remarques.push('Le fond et le texte de Grist ne tiennent pas la lisibilité avec les couleurs du formulaire : seuls le mode sombre et la couleur des boutons sont repris.');
    }
    return { vars: juger(valeurs), mode: mode, nom: hote.nom || 'Grist', remarques: remarques, action: action || '', repris: repris, pile: r.pile || null };
  }

  function signatureHote(opts) { try { return JSON.stringify(lireHote(opts)); } catch (e) { return 'null'; } }

  /**
   * Appelle `rappel` quand ce que Grist annonce CHANGE (le thème se change à chaud, dans le même document). On compare les lectures : poser
   * nos propres variables sur <html> ne rappelle donc jamais personne. Rend la fonction qui arrête l'écoute.
   */
  function suivreHote(rappel, opts) {
    opts = opts || {};
    var fenetre = opts.fenetre || (typeof window !== 'undefined' ? window : null);
    var doc = opts.doc || (typeof document !== 'undefined' ? document : null);
    if (!fenetre || !doc || typeof fenetre.MutationObserver !== 'function' || !doc.documentElement) return function () {};
    var derniere = signatureHote(opts);
    var o = new fenetre.MutationObserver(function () {
      var s = signatureHote(opts);
      if (s === derniere) return;
      derniere = s;
      rappel();
    });
    o.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-grist-appearance', 'data-grist-theme', 'style'] });
    if (doc.head) o.observe(doc.head, { childList: true, subtree: true, characterData: true });
    return function () { o.disconnect(); };
  }

  /** La lecture de l'hôte, quand elle est déjà là, sinon au plus `ms` millisecondes d'attente (Grist l'envoie après `grist.ready`). `null` s'il n'en vient pas. */
  function attendreHote(opts, ms) {
    var d = lireHote(opts);
    if (d || !(ms > 0)) return Promise.resolve(d);
    return new Promise(function (resolu) {
      var fini = false;
      var arret = function () {};
      function fin(valeur) { if (fini) return; fini = true; arret(); resolu(valeur); }
      arret = suivreHote(function () { fin(lireHote(opts)); }, opts);
      setTimeout(function () { fin(lireHote(opts)); }, ms);
    });
  }

  function vide(raison) { return { theme: null, raison: raison, avertissements: [], ligne: null }; }

  /**
   * L'apparence qu'un formulaire demande : `{ mode, themedef }` dans le FormDef (`apparence`).
   *
   *   - `document` (défaut) : le thème actif du document, quand il en porte un ;
   *   - `formulaire` : le ThemeDef 1.0 donné en entrée avec le formulaire (déposé ou collé dans le compositeur) ;
   *   - `grist` : le thème actif du document, sinon celui de Grist (mode et couleur d'action de la personne), sinon l'origine ;
   *   - `aucune` : l'apparence d'origine, quoi que dise le document.
   *
   * Un thème de formulaire illisible ne casse rien : le formulaire retombe sur le document, et `erreur` dit pourquoi. Un thème PAS ENCORE
   * donné (on vient de choisir « un thème pour ce formulaire ») n'est pas une erreur : `attente` le dit, et le formulaire suit le document.
   *
   * @returns {{mode:string, themedef:object|null, erreur:string|null, attente?:boolean}}
   */
  function apparenceDe(def) {
    var a = def && typeof def === 'object' ? def.apparence : null;
    if (!objetSimple(a)) return { mode: 'document', themedef: null, erreur: null };
    var mode = ['document', 'grist', 'formulaire', 'aucune'].indexOf(a.mode) !== -1 ? a.mode : 'document';
    if (mode !== 'formulaire') return { mode: mode, themedef: null, erreur: null };
    if (a.themedef === undefined || a.themedef === null) return { mode: 'document', themedef: null, erreur: null, attente: true };
    var lu = lireThemeDef(a.themedef);
    if (!lu.ok) return { mode: 'document', themedef: null, erreur: lu.erreur };
    return { mode: 'formulaire', themedef: lu.themedef, erreur: null };
  }

  /** Le thème donné en entrée avec un formulaire, résolu pour un mode ; `null` quand le formulaire n'en porte pas. */
  function themeFormulaire(def, mode) {
    var ap = apparenceDe(def);
    if (ap.mode !== 'formulaire') return null;
    var modeVoulu = mode || modeSysteme();
    if (modeVoulu === 'sombre' && lire(ap.themedef, ['modes', 'sombre']) === 'aucun') return { theme: null, raison: 'sans-mode-sombre', avertissements: [], ligne: null };
    var r = resoudre(ap.themedef, modeVoulu);
    if (r.refus) return { theme: null, raison: r.refus.code, avertissements: r.refus.echecs.map(function (e) { return { code: r.refus.code, chemin: r.refus.chemin, paire: e.paire, mesure: e.mesure, seuil: e.seuil }; }), ligne: null };
    return {
      theme: r.vars, raison: 'formulaire', mode: r.mode, source: r.source, nom: typeof ap.themedef.nom === 'string' ? ap.themedef.nom.slice(0, 80) : '',
      ligne: null, remarques: r.remarques, verifie: false, themedef: ap.themedef,
      avertissements: [{ code: 'non-verifie', conseil: 'Le thème est appliqué tel que lu : seul le compilateur du kit en mesure les contrastes.' }]
    };
  }

  function traiter(lignes, opts) {
    var choix = choisirActif(lignes);
    if (!choix.ligne) return { theme: null, raison: choix.avertissements.some(function (a) { return a.code === 'plusieurs-actifs'; }) ? 'plusieurs-actifs' : 'aucun-actif', avertissements: choix.avertissements, ligne: null };
    // La colonne `version` de la ligne : vide ou absente est tolérée (la version du document fait foi), toute autre valeur que la nôtre est refusée.
    var vc = choix.ligne.version;
    if (vc !== undefined && vc !== null && vc !== '' && vc !== VERSION) {
      return { theme: null, raison: 'version-inconnue', avertissements: [{ code: 'version-inconnue', chemin: '/ligne/version' }], ligne: choix.ligne.cle };
    }
    var lu = lireThemeDef(choix.ligne.themedef);
    if (!lu.ok) return { theme: null, raison: 'invalide', avertissements: [{ code: 'themedef-invalide', detail: lu.erreur }], ligne: choix.ligne.cle };
    var modeDemande = opts.mode || modeSysteme();
    // Un thème qui ne fournit pas de sombre (`modes.sombre: 'aucun'`) n'applique rien en sombre : l'hôte garde son rendu, sans bruit.
    if (modeDemande === 'sombre' && lire(lu.themedef, ['modes', 'sombre']) === 'aucun') return { theme: null, raison: 'sans-mode-sombre', avertissements: [], ligne: choix.ligne.cle };
    var r = resoudre(lu.themedef, modeDemande);
    if (r.refus) {
      return {
        theme: null, raison: r.refus.code, ligne: choix.ligne.cle, source: r.source,
        avertissements: r.refus.echecs.length
          ? r.refus.echecs.map(function (e) { return { code: r.refus.code, chemin: r.refus.chemin, paire: e.paire, mesure: e.mesure, seuil: e.seuil }; })
          : [{ code: r.refus.code, chemin: r.refus.chemin }]
      };
    }
    return {
      theme: r.vars, raison: 'applique', mode: r.mode, source: r.source, nom: typeof lu.themedef.nom === 'string' ? lu.themedef.nom.slice(0, 80) : '',
      ligne: choix.ligne.cle, remarques: r.remarques, verifie: false, themedef: lu.themedef,
      avertissements: [{ code: 'non-verifie', conseil: 'Le thème est appliqué tel que lu : seul le compilateur du kit en mesure les contrastes.' }]
    };
  }

  /**
   * Lit le thème actif du document, SANS RIEN ÉCRIRE : la table n'est lue que si le document la porte.
   *
   * @param {{listTables:function, fetchTable:function}} api l'API de document de Grist (`grist.docApi`)
   * @param {{mode?:string, def?:object}} [opts] `mode` : `clair` ou `sombre` (le système par défaut) ; `def` : le FormDef, dont l'`apparence`
   *   peut donner son propre thème (sans lire le document) ou n'en vouloir aucun
   * @returns {Promise<{theme:Object|null, raison:string, avertissements:Array, ligne:string|null}>} `raison` : `applique`, `aucun-actif`,
   *   `plusieurs-actifs`, `invalide`, `table-absente`, `preference-personne`, `pas-de-document`, `lecture-impossible`
   */
  function charger(api, opts) {
    opts = opts || {};
    if (personneImpose()) return Promise.resolve(vide('preference-personne'));
    var ap = apparenceDe(opts.def);
    if (ap.mode === 'aucune') return Promise.resolve(vide('apparence-aucune'));
    if (ap.mode === 'formulaire') return Promise.resolve(themeFormulaire(opts.def, opts.mode));
    if (!api || typeof api.listTables !== 'function' || typeof api.fetchTable !== 'function') return Promise.resolve(vide('pas-de-document'));
    // Le thème de Grist prend le relais quand le document n'a RIEN dit, ET quand ce qu'il dit est refusé (illisible, incomplet, de version inconnue, ou contradictoire
    // avec plusieurs actifs) : le refus est dit (`refus`), jamais appliqué à moitié, et le formulaire ne reste pas dans l'apparence d'origine au milieu d'un Grist qui a la sienne
    // (décision de l'auteur, 01/11/2026, alignée sur Atlas).
    var REPLI_HOTE = ['aucun-actif', 'table-absente', 'lecture-impossible'];
    var REPLI_APRES_REFUS = ['invalide', 'version-inconnue', 'contraste-insuffisant', 'resolu-incomplet', 'plusieurs-actifs'];
    function repli(r) {
      var refuse = !r.theme && REPLI_APRES_REFUS.indexOf(r.raison) !== -1;
      if (ap.mode !== 'grist' || r.theme || (REPLI_HOTE.indexOf(r.raison) === -1 && !refuse)) return r;
      return attendreHote(opts.lecteurHote, opts.attenteHote === undefined ? ATTENTE_HOTE : opts.attenteHote).then(function (hote) {
        var t = themeHote(hote, { mode: opts.mode });
        if (!t) return r;
        return {
          theme: t.vars, raison: 'hote', mode: t.mode, nom: t.nom, ligne: null, remarques: t.remarques, verifie: false, hote: true,
          refus: refuse ? { raison: r.raison, avertissements: r.avertissements || [], ligne: r.ligne || null } : null,
          avertissements: (refuse ? (r.avertissements || []).concat([{ code: 'document-refuse', raison: r.raison }]) : []).concat([{ code: 'non-verifie', conseil: 'Le thème de Grist est repris tel que Grist l\'annonce : le mode et la couleur des boutons, rendus lisibles.' }])
        };
      });
    }
    return Promise.resolve(api.listTables()).then(function (tables) {
      var noms = (tables || []).map(function (t) { return typeof t === 'string' ? t : (t && t.id); });
      if (noms.indexOf(TABLE) === -1) return vide('table-absente');
      return Promise.resolve(api.fetchTable(TABLE)).then(function (colonnes) { return traiter(lignesDeTable(colonnes), opts); });
    }).then(null, function () { return vide('lecture-impossible'); }).then(repli);
  }

  /**
   * Lit puis POSE le thème sur `racine` (le geste complet d'un formulaire publié). Dans le mode `grist`, suit aussi le thème de Grist à chaud :
   * la promesse rend le résultat de `charger`, avec `arreter()` pour couper le suivi.
   */
  function habiller(racine, api, opts) {
    opts = opts || {};
    var noms = [];
    function poser(r) { retirer(racine, noms); noms = r && r.theme ? appliquer(racine, r.theme) : []; return r; }
    return charger(api, opts).then(function (r) {
      poser(r);
      if (api && apparenceDe(opts.def).mode === 'grist' && !personneImpose()) {
        var suivi = Object.assign({}, opts, { attenteHote: 0 });
        r.arreter = suivreHote(function () { charger(api, suivi).then(poser); }, opts.lecteurHote);
      } else {
        r.arreter = function () {};
      }
      return r;
    });
  }

  return {
    VERSION: VERSION,
    TABLE: TABLE,
    CLES: CLES,
    contraste: contraste,
    redresser: redresser,
    meilleurTexte: meilleurTexte,
    deriver: deriver,
    lireThemeDef: lireThemeDef,
    apparenceDe: apparenceDe,
    themeFormulaire: themeFormulaire,
    lignesDeTable: lignesDeTable,
    choisirActif: choisirActif,
    modesDe: modesDe,
    resoudre: resoudre,
    PAIRES: PAIRES,
    seuilsDe: seuilsDe,
    mesurerPaires: mesurerPaires,
    appliquer: appliquer,
    retirer: retirer,
    modeSysteme: modeSysteme,
    personneImpose: personneImpose,
    charger: charger,
    lireLignes: traiter,
    habiller: habiller,
    lireCouleur: lireCouleur,
    lireHote: lireHote,
    themeHote: themeHote,
    suivreHote: suivreHote,
    attendreHote: attendreHote,
    VARIABLES_HOTE: VARIABLES_HOTE
  };
}));

/* ThemeDoc — le lecteur suit le ThemeDef (themedef-1.0) que porte le document, dans sa table `Theme_document`.
   Règle de lecture du kit (copie de grist_forms/shared/themedef.js, vecteurs du kit) : table absente ou sans ligne active = rien ne change, plusieurs lignes actives = rien n'est appliqué,
   document invalide = rien n'est appliqué et la raison est dite. Le lecteur ne crée ni n'écrit jamais cette table. La préférence de la personne (contraste forcé ou renforcé) passe avant le thème. */
const ThemeDoc = (() => {
  const TABLE = 'Theme_document';
  let noms = [], etat = { raison: 'aucun', theme: null }, mq = null, essai;   // essai : undefined = suivre le document, false = neutre, objet = ThemeDef essayé (non écrit)
  const T = () => window.FormThemeDef;
  function lignes(){
    try{
      if(!q("SELECT name FROM sqlite_master WHERE type='table' AND name=?", [TABLE]).length) return null;
      return q('SELECT id, cle, themedef, actif, maj, version, hash FROM "' + TABLE + '" LIMIT 51').map(l => ({ ...l, actif: l.actif === 1 || l.actif === true || l.actif === '1' }));
    }catch(e){ return null; }
  }
  function retirer(){
    const h = document.documentElement;
    try{ T().retirer(h, noms); }catch(_){}
    noms = []; h.removeAttribute('data-theme-doc'); h.removeAttribute('data-theme-mode');
  }
  function appliquer(){
    retirer();
    const L = essai === false ? [] : essai ? [{ id: 0, cle: 'essai', themedef: JSON.stringify(essai), actif: true, version: 'themedef-1.0' }] : lignes();
    if(!T()) etat = { raison: 'module-absent', theme: null };
    else if(!L) etat = { raison: 'table-absente', theme: null };
    else if(T().personneImpose()) etat = { raison: 'preference-personne', theme: null };
    else{
      const r = T().lireLignes(L, { mode: T().modeSysteme() });
      etat = r;
      if(r.theme){
        const h = document.documentElement;
        noms = T().appliquer(h, r.theme);
        h.setAttribute('data-theme-doc', r.ligne || ''); h.setAttribute('data-theme-mode', r.mode || 'clair');
      }
    }
    etiquette();
    return etat;
  }
  /** Dit, dans la barre de la page Données, quel thème du document est suivi (ou pourquoi aucun). */
  function etiquette(){
    const b = document.getElementById('coqueBarre'); if(!b) return;
    let s = b.querySelector('#coqueTheme');
    if(!s){ s = document.createElement('span'); s.id = 'coqueTheme'; s.className = 'et'; const sp = b.querySelector('.sp'); if(sp) sp.after(s); else b.append(s); }
    s.textContent = etat.theme ? 'Thème du document : ' + (etat.nom || etat.ligne) + ' (' + etat.mode + ')' : '';
    s.title = etat.theme ? 'ThemeDef lu dans la table Theme_document — ligne « ' + etat.ligne + ' »' : '';
  }
  function essayer(v){ essai = v; return appliquer(); }
  /** Ce que dirait le document seul (sans rien appliquer) : { nom, raison }. */
  function detecter(){ const L = lignes(); if(!L || !T()) return { raison: 'table-absente' }; const r = T().lireLignes(L, { mode: T().modeSysteme() }); return { raison: r.raison, nom: r.theme ? (r.nom || r.ligne) : null }; }
  function suivre(){
    essai = window.COQUE_CFG && window.COQUE_CFG.theme === 'aucun' ? false : undefined;
    appliquer();
    if(!mq && window.matchMedia){ mq = matchMedia('(prefers-color-scheme: dark)'); (mq.addEventListener ? mq.addEventListener('change', appliquer) : mq.addListener(appliquer)); }
  }
  return { suivre, appliquer, essayer, detecter, etiquette, etat: () => etat };
})();

window.COQUE_CFG = (() => { const e = document.getElementById('coque-cfg'); try{ return e ? JSON.parse(e.textContent) : null; }catch(_){ return null; } })();
window.__SPLASH_CSS = "<style id=\"coqueSplashCss\">#hero{display:none!important}\n#coqueSplash{position:fixed;inset:0;z-index:100000;box-sizing:border-box;padding:var(--espace-5);background:var(--kit-fond);color:var(--kit-texte);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:var(--espace-3);text-align:center;font:700 var(--fs-4) var(--ff-titre);transition:opacity .3s}\n#coqueSplash img{width:64px;height:64px;border-radius:var(--rayon-grand)}\n#coqueSplash .m{font:400 var(--fs-1) var(--ff-texte);color:var(--kit-texte-2);max-width:70vw}\n#coqueSplash .b{width:160px;height:4px;background:var(--kit-bord);border-radius:var(--rayon-pastille);overflow:hidden}#coqueSplash .b i{display:block;width:40%;height:100%;background:__COULEUR__;animation:cqs 1.1s infinite ease-in-out}\n@keyframes cqs{0%{margin-left:-40%}100%{margin-left:100%}}\n@media (prefers-reduced-motion:reduce){#coqueSplash .b i{animation:none;width:100%}}<\/style>"; window.__SPLASH_HTML = "<div id=\"coqueSplash\" role=\"status\"><img src=\"__ICONE__\" alt=\"\"><div>__TITRE__<\/div><div class=\"b\"><i><\/i><\/div><div class=\"m\">Ouverture de l’application…<\/div><\/div>";
/* =========================================================================
