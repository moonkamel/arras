import { test } from 'node:test';
import assert from 'node:assert/strict';
import CONFIG from '../../site/config.js';

test('Arras est la première commune', () => {
  assert.equal(CONFIG.communes[0].id, 'arras');
});

test('chaque commune a un prix maison et appartement plausible', () => {
  for (const c of CONFIG.communes) {
    const p = CONFIG.prices[c.id];
    assert.ok(p, `prix manquant pour ${c.id}`);
    for (const t of ['maison', 'appartement']) {
      assert.ok(p[t] >= 800 && p[t] <= 6000, `${c.id}.${t} = ${p[t]}`);
    }
  }
});

test('un prix par défaut de zone existe', () => {
  assert.ok(CONFIG.prices._defaut.maison > 0);
  assert.ok(CONFIG.prices._defaut.appartement > 0);
});

test('marge de ±8 %', () => {
  assert.equal(CONFIG.margin, 0.08);
});
