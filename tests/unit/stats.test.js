import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStepCounter, trafficSource } from '../../site/js/stats.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};

test('chaque étape est comptée une seule fois par visite', () => {
  const sent = [];
  const count = createStepCounter({ storage: memory(), source: 'facebook', send: (body) => sent.push(JSON.parse(body)) });
  count('visite'); count('s2'); count('s2'); count('s3'); count('envoi');
  assert.deepEqual(sent, [
    { e: 'visite', src: 'facebook' }, { e: 's2', src: 'facebook' }, { e: 's3', src: 'facebook' }, { e: 'envoi', src: 'facebook' },
  ]);
});

test('étape inconnue ignorée', () => {
  const sent = [];
  const count = createStepCounter({ storage: memory(), source: 'autre', send: (b) => sent.push(b) });
  count('s9'); count('<script>');
  assert.equal(sent.length, 0);
});

test('stockage indisponible : on compte quand même', () => {
  const sent = [];
  const broken = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  createStepCounter({ storage: broken, source: 'autre', send: (b) => sent.push(b) })('visite');
  assert.equal(sent.length, 1);
});

test('source : Facebook/Instagram via utm_source ou fbclid, sinon « autre »', () => {
  assert.equal(trafficSource(new URLSearchParams('utm_source=facebook')), 'facebook');
  assert.equal(trafficSource(new URLSearchParams('utm_source=ig')), 'facebook');
  assert.equal(trafficSource(new URLSearchParams('fbclid=abc')), 'facebook');
  assert.equal(trafficSource(new URLSearchParams('utm_source=google')), 'autre');
  assert.equal(trafficSource(new URLSearchParams('')), 'autre');
});

test('vue unique : même navigateur, même jour, nouvel onglet ou réouverture → pas recompté', () => {
  const sent = [];
  const storage = memory();
  const send = (b) => sent.push(JSON.parse(b).e);
  createStepCounter({ storage, source: 'autre', send, today: () => '2026-12-08' })('visite');
  createStepCounter({ storage, source: 'autre', send, today: () => '2026-12-08' })('visite');
  assert.deepEqual(sent, ['visite']);
});

test('vue unique par jour : le lendemain, la visite est comptée à nouveau', () => {
  const sent = [];
  const storage = memory();
  const send = (b) => sent.push(JSON.parse(b).e);
  createStepCounter({ storage, source: 'autre', send, today: () => '2026-12-08' })('visite');
  const next = createStepCounter({ storage, source: 'autre', send, today: () => '2026-12-09' });
  next('visite'); next('visite');
  assert.deepEqual(sent, ['visite', 'visite']);
});

test('le jour change pendant la visite : compté sur le nouveau jour', () => {
  const sent = [];
  let day = '2026-12-08';
  const count = createStepCounter({ storage: memory(), source: 'autre', send: (b) => sent.push(JSON.parse(b).e), today: () => day });
  count('visite'); day = '2026-12-09'; count('visite');
  assert.deepEqual(sent, ['visite', 'visite']);
});
