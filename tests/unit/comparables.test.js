import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSales, computeEstimate, terrainKey } from '../../site/js/estimate.js';

// Point de référence et décalages : 0,001° de latitude ≈ 111 m.
const at = { lat: 50.29, lon: 2.78 };
const row = (dLat, type, surface, prix, mois = 202501, rue = 0, extra = 0, pieces = 4) =>
  [Math.round((50.29 + dLat) * 1e5), Math.round(2.78 * 1e5), type, surface, pieces, prix, mois, rue, extra];
const sales = (rows) => ({ period: '2022-12 – 2025-12', streets: ['Rue A', 'Rue B'], rows });

test('findSales : même type, surface proche, dans le rayon, triées par distance', () => {
  const data = sales([
    row(0.004, 0, 100, 200000, 202401, 1), // 444 m
    row(0.001, 0, 110, 210000, 202312, 0), // 111 m
    row(0.001, 1, 100, 300000),            // appartement : écarté
    row(0.001, 0, 200, 300000),            // surface trop éloignée
    row(0.010, 0, 100, 200000),            // 1,1 km : hors rayon
  ]);
  const found = findSales(at, 'maison', 100, data, { rayonM: 500, ecart: 0.25 });
  assert.deepEqual(found.map((s) => s.prix), [210000, 200000]);
  assert.deepEqual(found[0], { rue: 'Rue A', mois: 202312, surface: 110, pieces: 4, prix: 210000, extra: 0, distM: found[0].distM });
  assert.ok(Math.abs(found[0].distM - 111) < 2);
});

test('findSales : sans coordonnées ou sans données → liste vide', () => {
  assert.deepEqual(findSales({}, 'maison', 100, sales([row(0, 0, 100, 1)]), { rayonM: 500, ecart: 0.25 }), []);
  assert.deepEqual(findSales(at, 'maison', 100, null, { rayonM: 500, ecart: 0.25 }), []);
});

test('terrainKey classe la surface de terrain dans les tranches du formulaire', () => {
  assert.equal(terrainKey(0), 'moins_150');
  assert.equal(terrainKey(150), '150_400');
  assert.equal(terrainKey(799), '400_800');
  assert.equal(terrainKey(1500), 'plus_1500');
});

const config = {
  prices: { _defaut: { maison: 2000, appartement: 2000 } },
  coefficients: {
    etat: { bon_etat: 1 },
    surface: { maison: [{ coef: 1 }], appartement: [{ coef: 1 }] },
    maison: { terrain: { moins_150: 0.9, '150_400': 1, '400_800': 1, '800_1500': 1, plus_1500: 1 } },
    appartement: { annexe: { oui: 1, non: 1 } },
  },
  comparables: {
    max: 15,
    maison: { rayonM: 500, ecart: 0.25, min: 3, poids: 6 },
    appartement: { rayonM: 1200, ecart: 0.35, min: 5, poids: 6 },
  },
  margin: 0,
  bounds: { min: 20000, max: 1500000 },
};
const maison = { type: 'maison', commune: 'x', surface: 100, etat: 'bon_etat', terrain: '150_400', ...at };

test('computeEstimate mélange le médian des ventes comparables au prix de départ', () => {
  // 6 ventes à 3000 €/m², poids 6 → (6 × 3000 + 6 × 2000) / 12 = 2500 €/m²
  const data = sales(Array.from({ length: 6 }, () => row(0.001, 0, 100, 300000, 202501, 0, 300)));
  assert.deepEqual(computeEstimate(maison, config, null, data), { low: 250000, high: 250000, comparables: 6 });
});

test('computeEstimate : ventes comparables ramenées au terrain du bien estimé', () => {
  // Ventes avec petite cour (coef 0,9) : 2700 €/m² ≙ 3000 €/m² avec terrain 150–400 m².
  const data = sales(Array.from({ length: 6 }, () => row(0.001, 0, 100, 270000, 202501, 0, 50)));
  assert.equal(computeEstimate(maison, config, null, data).low, 250000);
});

test('computeEstimate : trop peu de ventes comparables → méthode sans comparables', () => {
  const data = sales([row(0.001, 0, 100, 300000), row(0.001, 0, 100, 300000)]);
  assert.deepEqual(computeEstimate(maison, config, null, data), { low: 200000, high: 200000 });
  assert.deepEqual(computeEstimate({ ...maison, lat: undefined }, config, null, data), { low: 200000, high: 200000 });
});

test('computeEstimate : au plus « max » ventes, les plus proches', () => {
  const near = Array.from({ length: 15 }, () => row(0.001, 0, 100, 300000, 202501, 0, 300));
  const far = Array.from({ length: 20 }, () => row(0.004, 0, 100, 100000, 202501, 0, 300));
  const est = computeEstimate(maison, { ...config, comparables: { ...config.comparables, maison: { ...config.comparables.maison, poids: 0 } } }, null, sales([...far, ...near]));
  assert.equal(est.low, 300000);
  assert.equal(est.comparables, 15);
});
