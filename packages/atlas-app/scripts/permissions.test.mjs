import test from 'node:test';
import assert from 'node:assert/strict';
import { ajouterPermissions, fermerLaSauvegarde, PERMISSIONS, MATERIELS } from './permissions.mjs';

/** Le manifeste tel que `cap add android` le produit (Capacitor 6). */
const GABARIT = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="@string/app_name">
    </application>

    <!-- Permissions -->

    <uses-permission android:name="android.permission.INTERNET" />
</manifest>
`;

test('le manifeste recoit position, appareil photo et micro', () => {
  const xml = ajouterPermissions(GABARIT);
  for (const p of PERMISSIONS) assert.ok(xml.includes(`android:name="${p}"`), p);
  assert.ok(xml.includes('android.permission.INTERNET'), 'rien n est retire');
});

test('les materiels sont facultatifs : un appareil sans GPS s installe quand meme', () => {
  const xml = ajouterPermissions(GABARIT);
  for (const m of MATERIELS) {
    assert.match(xml, new RegExp(`<uses-feature android:name="${m.replace(/\./g, '\\.')}" android:required="false" />`));
  }
});

test('relancer le script ne double rien', () => {
  const une = ajouterPermissions(GABARIT);
  assert.equal(ajouterPermissions(une), une);
  assert.equal(une.split('android.permission.CAMERA').length - 1, 1);
});

test('une permission deja declaree n est pas repetee', () => {
  const avecCamera = GABARIT.replace('</manifest>',
    '    <uses-permission android:name="android.permission.CAMERA" />\n</manifest>');
  const xml = ajouterPermissions(avecCamera);
  assert.equal(xml.split('android.permission.CAMERA').length - 1, 1);
  assert.ok(xml.includes('android.permission.RECORD_AUDIO'));
});

test('un manifeste illisible leve, au lieu d un APK sans permissions', () => {
  assert.throws(() => ajouterPermissions('<pas-un-manifeste/>'), /illisible/);
});

/* ---------- Sauvegarde automatique : la cle API ne doit pas sortir de l'appareil ---------- */

const AVEC_SAUVEGARDE = GABARIT.replace('<application ', '<application android:allowBackup="true" ');

test('la sauvegarde automatique est fermee', () => {
  const xml = fermerLaSauvegarde(AVEC_SAUVEGARDE);
  assert.match(xml, /android:allowBackup="false"/);
  assert.doesNotMatch(xml, /android:allowBackup="true"/);
});

test('sans attribut allowBackup, il est ajoute a la balise application', () => {
  const xml = fermerLaSauvegarde(GABARIT);
  assert.match(xml, /<application android:allowBackup="false" /);
});

test('fermer la sauvegarde deux fois ne change rien', () => {
  const une = fermerLaSauvegarde(AVEC_SAUVEGARDE);
  assert.equal(fermerLaSauvegarde(une), une);
  assert.equal(une.split('allowBackup').length - 1, 1);
});

test('un manifeste sans balise application leve', () => {
  assert.throws(() => fermerLaSauvegarde('<manifest></manifest>'), /illisible/);
});

test('les permissions et la sauvegarde se combinent sans se gener', () => {
  const xml = fermerLaSauvegarde(ajouterPermissions(AVEC_SAUVEGARDE));
  assert.match(xml, /android:allowBackup="false"/);
  assert.ok(xml.includes('android.permission.CAMERA'));
});
