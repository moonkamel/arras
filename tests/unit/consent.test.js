import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getConsent, setConsent, trackLead, CONSENT_KEY } from '../../site/js/consent.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
}

test('aucun choix enregistré → null', () => {
  assert.equal(getConsent(memoryStorage()), null);
});

test('setConsent puis getConsent', () => {
  const s = memoryStorage();
  setConsent(s, 'granted');
  assert.equal(getConsent(s), 'granted');
  setConsent(s, 'denied');
  assert.equal(getConsent(s), 'denied');
});

test('un choix de plus de 182 jours expire', () => {
  const old = Date.now() - 183 * 24 * 3600 * 1000;
  const s = memoryStorage({ [CONSENT_KEY]: JSON.stringify({ value: 'granted', at: old }) });
  assert.equal(getConsent(s), null);
});

test('une valeur corrompue → null', () => {
  assert.equal(getConsent(memoryStorage({ [CONSENT_KEY]: 'x' })), null);
});

test('trackLead sans fbq ne lève pas d\'erreur', () => {
  delete globalThis.fbq;
  assert.doesNotThrow(() => trackLead('maison'));
});

test('trackLead appelle fbq Lead avec la catégorie', () => {
  const calls = [];
  globalThis.window = globalThis;
  globalThis.fbq = (...args) => calls.push(args);
  trackLead('appartement');
  assert.deepEqual(calls, [['track', 'Lead', { content_category: 'appartement' }]]);
  delete globalThis.fbq;
});
