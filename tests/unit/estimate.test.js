import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeEstimate } from '../../site/js/estimate.js';

const config = {
  prices: { _defaut: { maison: 1000, appartement: 1500 }, x: { maison: 2000, appartement: 2500 } },
  coefficients: {
    etat: { a_renover: 0.85, bon_etat: 1.0, refait_neuf: 1.1 },
    exterieur: 0.05, parking: 0.03,
    petiteSurface: { maxM2: 30, coef: 1.05 },
    grandeSurface: { minM2: 150, coef: 0.95 },
  },
  margin: 0.08,
  bounds: { min: 20000, max: 1500000 },
};
const base = { type: 'maison', commune: 'x', surface: 100, etat: 'bon_etat', exterieur: false, parking: false };

test('maison 100 m² à 2000 €/m², bon état → 184 000 – 216 000', () => {
  assert.deepEqual(computeEstimate(base, config), { low: 184000, high: 216000 });
});

test('extérieur +5 % → 193 000 – 227 000', () => {
  assert.deepEqual(computeEstimate({ ...base, exterieur: true }, config), { low: 193000, high: 227000 });
});

test('commune inconnue ou « autre » → prix par défaut', () => {
  const expected = { low: 92000, high: 108000 };
  assert.deepEqual(computeEstimate({ ...base, commune: 'autre' }, config), expected);
  assert.deepEqual(computeEstimate({ ...base, commune: 'zzz' }, config), expected);
});

test('petite surface ×1,05 et grande surface ×0,95', () => {
  // 25 × 2500 × 1.05 = 65 625 → 60 375 / 70 875
  assert.deepEqual(computeEstimate({ ...base, type: 'appartement', surface: 25 }, config), { low: 60000, high: 71000 });
  // 200 × 2000 × 0.95 = 380 000 → 349 600 / 410 400
  assert.deepEqual(computeEstimate({ ...base, surface: 200 }, config), { low: 349000, high: 411000 });
});

test('le stationnement ne compte que pour un appartement', () => {
  assert.deepEqual(computeEstimate({ ...base, parking: true }, config), { low: 184000, high: 216000 });
  // 100 × 2500 × 1.03 = 257 500 → 236 900 / 278 100
  assert.deepEqual(computeEstimate({ ...base, type: 'appartement', parking: true }, config), { low: 236000, high: 279000 });
});

test('état à rénover ×0,85', () => {
  // 170 000 → 156 400 / 183 600
  assert.deepEqual(computeEstimate({ ...base, etat: 'a_renover' }, config), { low: 156000, high: 184000 });
});

test('entrées invalides → null', () => {
  for (const surface of [0, -10, NaN, undefined]) {
    assert.equal(computeEstimate({ ...base, surface }, config), null);
  }
  assert.equal(computeEstimate({ ...base, type: 'chateau' }, config), null);
  assert.equal(computeEstimate({ ...base, etat: '?' }, config), null);
});

test('centre hors bornes → null', () => {
  assert.equal(computeEstimate({ ...base, surface: 1000 }, { ...config, bounds: { min: 20000, max: 1000000 } }), null);
  assert.equal(computeEstimate({ ...base, surface: 5 }, config), null);
});
