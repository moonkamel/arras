import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync(new URL('../../apps-script/Code.gs', import.meta.url), 'utf8');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(code, ctx);
const { shouldReject, formatLeadRow, HEADER } = ctx;

const lead = {
  date: '2026-12-07T10:00:00.000Z', prenom: 'Marie', telephone: '+33612345678', email: 'm@e.fr',
  type: 'maison', commune: 'Arras', surface: 95, pieces: 4, etat: 'bon_etat',
  mitoyennete: 'Individuelle', terrain: '400 à 800 m²', exterieur: '', annexe: '', dpe: 'D', projet: 'vendre_3_mois', estimation_basse: 178000, estimation_haute: 211000,
  utm_source: 'facebook', utm_campaign: 'c', utm_content: 'v', fbclid: 'f',
  token: 'tok', hp: '', elapsed_ms: 42000,
};

test('rejette le champ piège rempli', () => {
  assert.equal(shouldReject({ ...lead, hp: 'http://spam' }, 'tok'), true);
});

test('rejette un envoi en moins de 4 s', () => {
  assert.equal(shouldReject({ ...lead, elapsed_ms: 3999 }, 'tok'), true);
});

test('rejette un mauvais jeton', () => {
  assert.equal(shouldReject(lead, 'autre'), true);
});

test('accepte un lead valide', () => {
  assert.equal(shouldReject(lead, 'tok'), false);
});

test('accepte un lead quand aucun jeton n\'est configuré', () => {
  assert.equal(shouldReject({ ...lead, token: '' }, ''), false);
});

test('l\'en-tête exclut token, hp, elapsed_ms et finit par statut', () => {
  assert.equal(HEADER.includes('token'), false);
  assert.equal(HEADER.includes('hp'), false);
  assert.equal(HEADER.includes('elapsed_ms'), false);
  assert.equal(HEADER[HEADER.length - 1], 'statut');
});

test('la ligne suit l\'ordre de l\'en-tête, statut vide', () => {
  const row = formatLeadRow(lead);
  assert.equal(row.length, HEADER.length);
  assert.equal(row[HEADER.indexOf('prenom')], 'Marie');
  assert.equal(row[HEADER.indexOf('estimation_haute')], 211000);
  assert.equal(row[row.length - 1], '');
});

test('neutralise les formules dans les champs texte', () => {
  const row = formatLeadRow({ ...lead, prenom: '=HYPERLINK("x")' });
  assert.equal(row[HEADER.indexOf('prenom')], "'=HYPERLINK(\"x\")");
});

test('le téléphone +33 reste du texte dans le tableur', () => {
  const row = formatLeadRow(lead);
  assert.equal(row[HEADER.indexOf('telephone')], "'+33612345678");
});

test('l\'en-tête suit les critères du formulaire (mitoyenneté, terrain, annexe, DPE)', () => {
  for (const k of ['mitoyennete', 'terrain', 'exterieur', 'annexe', 'dpe']) assert.ok(HEADER.includes(k), k);
  assert.equal(HEADER.includes('parking'), false);
  assert.equal(formatLeadRow(lead)[HEADER.indexOf('terrain')], '400 à 800 m²');
});
