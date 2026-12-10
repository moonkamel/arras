import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLead, sendLead } from '../../site/js/submit.js';

const answers = { type: 'maison', commune: 'arras', surface: 95, pieces: 4, etat: 'bon_etat', mitoyennete: 'deux_cotes', terrain: '150_400', dpe: 'f', projet: 'vendre_3_mois' };
const contact = { prenom: ' Marie ', telephone: '06 12 34 56 78', email: 'marie@exemple.fr', website: '' };
const meta = {
  params: new URLSearchParams('utm_source=facebook&utm_campaign=arras-dec&utm_content=v1&fbclid=abc'),
  token: 'tok', elapsedMs: 42000, communeLabel: 'Arras', now: new Date('2026-12-07T10:00:00Z'),
};

test('buildLead produit les clés attendues', () => {
  const lead = buildLead(answers, contact, { low: 170000, high: 200000 }, meta);
  assert.deepEqual(Object.keys(lead), [
    'date', 'prenom', 'telephone', 'email', 'type', 'commune', 'rue', 'surface', 'pieces', 'etat',
    'mitoyennete', 'terrain', 'exterieur', 'annexe', 'dpe', 'projet', 'creneau', 'estimation_basse', 'estimation_haute',
    'utm_source', 'utm_campaign', 'utm_content', 'fbclid', 'token', 'hp', 'elapsed_ms',
  ]);
  assert.equal(lead.telephone, '+33612345678');
  assert.equal(lead.prenom, 'Marie');
  assert.equal(lead.commune, 'Arras');
  assert.equal(lead.rue, '');
  assert.equal(lead.utm_source, 'facebook');
  assert.equal(lead.utm_campaign, 'arras-dec');
  assert.equal(lead.fbclid, 'abc');
  assert.equal(lead.estimation_basse, 170000);
  assert.equal(lead.mitoyennete, 'Mitoyenne des deux côtés');
  assert.equal(lead.terrain, '150 à 400 m²');
  assert.equal(lead.dpe, 'F');
  assert.equal(lead.exterieur, '');
  assert.equal(lead.annexe, '');
  assert.equal(lead.date, '2026-12-07T10:00:00.000Z');
  assert.equal(lead.creneau, '');
});

test('buildLead : créneau de rappel en clair', () => {
  assert.equal(buildLead({ ...answers, creneau: 'matin' }, contact, null, meta).creneau, 'Le matin');
  assert.equal(buildLead({ ...answers, creneau: 'soir' }, contact, null, meta).creneau, 'En fin de journée');
});

test('buildLead : e-mail facultatif', () => {
  assert.equal(buildLead(answers, { ...contact, email: '  ' }, null, meta).email, '');
});

test('buildLead appartement : extérieur et annexe, pas de critères maison', () => {
  const a = { type: 'appartement', commune: 'arras', surface: 55, pieces: 3, etat: 'bon_etat', exterieur: true, annexe: 'non', mitoyennete: 'un_cote', projet: 'curiosite' };
  const lead = buildLead(a, contact, null, meta);
  assert.equal(lead.exterieur, 'oui');
  assert.equal(lead.annexe, 'non');
  assert.equal(lead.mitoyennete, '');
  assert.equal(lead.terrain, '');
  assert.equal(lead.dpe, 'Ne sait pas');
});

test('buildLead : estimation null → champs vides', () => {
  const lead = buildLead(answers, contact, null, meta);
  assert.equal(lead.estimation_basse, '');
  assert.equal(lead.estimation_haute, '');
});

test('buildLead : commune libre conservée', () => {
  const lead = buildLead({ ...answers, commune: 'autre', communeLibre: 'Duisans' }, contact, null, { ...meta, communeLabel: undefined });
  assert.equal(lead.commune, 'Autre : Duisans');
});

test('sendLead réessaie une fois puis réussit', async () => {
  let calls = 0;
  const fetchImpl = async (url, opts) => {
    calls++;
    assert.equal(opts.method, 'POST');
    assert.equal(opts.mode, 'no-cors');
    assert.equal(JSON.parse(opts.body).prenom, 'Marie');
    if (calls === 1) throw new TypeError('network');
    return {};
  };
  assert.equal(await sendLead({ prenom: 'Marie' }, { endpoint: 'https://x.test', fetchImpl, retryDelayMs: 1 }), true);
  assert.equal(calls, 2);
});

test('sendLead renvoie false après deux échecs', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; throw new TypeError('network'); };
  assert.equal(await sendLead({}, { endpoint: 'https://x.test', fetchImpl, retryDelayMs: 1 }), false);
  assert.equal(calls, 2);
});

test('sendLead sans endpoint ne fait aucun appel', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; };
  const warn = console.warn; console.warn = () => {};
  assert.equal(await sendLead({}, { endpoint: '', fetchImpl }), false);
  console.warn = warn;
  assert.equal(calls, 0);
});

test('buildLead : la rue choisie est transmise', () => {
  const lead = buildLead({ ...answers, rue: 'Rue Saint-Aubert' }, contact, null, meta);
  assert.equal(lead.rue, 'Rue Saint-Aubert');
});
