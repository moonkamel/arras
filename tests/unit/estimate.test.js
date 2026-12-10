import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeEstimate, surfaceCoef } from '../../site/js/estimate.js';

const config = {
  prices: { _defaut: { maison: 1000, appartement: 1500 }, x: { maison: 2000, appartement: 2500 } },
  coefficients: {
    etat: { a_renover: 0.85, bon_etat: 1.0, refait_neuf: 1.1 },
    surface: {
      maison: [{ upTo: 70, coef: 1.1 }, { upTo: 130, coef: 1.0 }, { coef: 0.9 }],
      appartement: [{ upTo: 30, coef: 1.1 }, { coef: 1.0 }],
    },
    maison: {
      mitoyennete: { individuelle: 1.05, un_cote: 1.0, deux_cotes: 0.95 },
      terrain: { moins_150: 0.9, '150_400': 1.0, '400_800': 1.1 },
    },
    appartement: {
      exterieur: 1.05,
      annexe: { oui: 1.02, non: 0.95 },
    },
    dpe: {
      maison: { f: 0.9, g: 0.8 },
      appartement: { g: 0.9 },
    },
  },
  margin: 0.1,
  bounds: { min: 20000, max: 1500000 },
};
const maison = {
  type: 'maison', commune: 'x', surface: 100, etat: 'bon_etat',
  mitoyennete: 'un_cote', terrain: '150_400',
};
const appart = { type: 'appartement', commune: 'x', surface: 50, etat: 'bon_etat', exterieur: false, annexe: 'oui' };

// centre → fourchette ±10 % arrondie au millier (bas vers le bas, haut vers le haut)
const range = (centre) => ({
  low: Math.floor(Math.round(centre * 0.9 * 100) / 100 / 1000) * 1000,
  high: Math.ceil(Math.round(centre * 1.1 * 100) / 100 / 1000) * 1000,
});

test('maison de référence 100 m² à 2000 €/m² → 180 000 – 220 000', () => {
  assert.deepEqual(computeEstimate(maison, config), { low: 180000, high: 220000 });
});

test('commune inconnue ou « autre » → prix par défaut de la zone', () => {
  assert.deepEqual(computeEstimate({ ...maison, commune: 'autre' }, config), range(100000));
  assert.deepEqual(computeEstimate({ ...maison, commune: 'zzz' }, config), range(100000));
});

test('surfaceCoef choisit la tranche du type (bornes incluses)', () => {
  const k = config.coefficients.surface;
  assert.equal(surfaceCoef(60, k.maison), 1.1);
  assert.equal(surfaceCoef(70, k.maison), 1.1);
  assert.equal(surfaceCoef(70.5, k.maison), 1.0);
  assert.equal(surfaceCoef(500, k.maison), 0.9);
  assert.equal(surfaceCoef(25, k.appartement), 1.1);
  assert.equal(surfaceCoef(31, k.appartement), 1.0);
});

test('la tranche de surface s\'applique au calcul', () => {
  assert.deepEqual(computeEstimate({ ...maison, surface: 200 }, config), range(200 * 2000 * 0.9));
});

test('mitoyenneté : individuelle +5 %, deux côtés −5 %', () => {
  assert.deepEqual(computeEstimate({ ...maison, mitoyennete: 'individuelle' }, config), range(210000));
  assert.deepEqual(computeEstimate({ ...maison, mitoyennete: 'deux_cotes' }, config), range(190000));
});

test('terrain : petite cour −10 %, grand jardin +10 %', () => {
  assert.deepEqual(computeEstimate({ ...maison, terrain: 'moins_150' }, config), range(180000));
  assert.deepEqual(computeEstimate({ ...maison, terrain: '400_800' }, config), range(220000));
});

test('les critères se multiplient', () => {
  const a = { ...maison, mitoyennete: 'individuelle', terrain: '400_800', etat: 'refait_neuf' };
  assert.deepEqual(computeEstimate(a, config), range(200000 * 1.05 * 1.1 * 1.1));
});

test('appartement de référence 50 m² avec annexe → 2500 × 50 × 1,02', () => {
  assert.deepEqual(computeEstimate(appart, config), range(127500));
});

test('appartement : sans annexe −5 %, balcon/terrasse +5 %', () => {
  assert.deepEqual(computeEstimate({ ...appart, annexe: 'non' }, config), range(125000 * 0.95));
  assert.deepEqual(computeEstimate({ ...appart, exterieur: true }, config), range(125000 * 1.02 * 1.05));
});

test('les critères d\'un type ne s\'appliquent pas à l\'autre', () => {
  // un appartement ignore mitoyenneté/terrain, une maison ignore extérieur/annexe
  assert.deepEqual(
    computeEstimate({ ...appart, mitoyennete: 'deux_cotes', terrain: 'moins_150' }, config),
    computeEstimate(appart, config),
  );
  assert.deepEqual(
    computeEstimate({ ...maison, exterieur: true, annexe: 'non' }, config),
    computeEstimate(maison, config),
  );
});

test('DPE : décote propre au type ; inconnu ou absent → neutre', () => {
  assert.deepEqual(computeEstimate({ ...maison, dpe: 'g' }, config), range(160000));
  assert.deepEqual(computeEstimate({ ...maison, dpe: 'f' }, config), range(180000));
  assert.deepEqual(computeEstimate({ ...appart, dpe: 'g' }, config), range(127500 * 0.9));
  assert.deepEqual(computeEstimate({ ...appart, dpe: 'f' }, config), computeEstimate(appart, config));
  assert.deepEqual(computeEstimate({ ...maison, dpe: 'inconnu' }, config), computeEstimate(maison, config));
});

test('critère facultatif manquant → neutre (pas de plantage)', () => {
  const { mitoyennete, terrain, ...sansCriteres } = maison;
  assert.deepEqual(computeEstimate(sansCriteres, config), range(200000));
  const { annexe, ...sansAnnexe } = appart;
  assert.deepEqual(computeEstimate(sansAnnexe, config), range(125000));
});

test('état à rénover ×0,85', () => {
  assert.deepEqual(computeEstimate({ ...maison, etat: 'a_renover' }, config), range(170000));
});

test('entrées invalides → null', () => {
  for (const surface of [0, -10, NaN, undefined]) {
    assert.equal(computeEstimate({ ...maison, surface }, config), null);
  }
  assert.equal(computeEstimate({ ...maison, type: 'chateau' }, config), null);
  assert.equal(computeEstimate({ ...maison, etat: '?' }, config), null);
});

test('centre hors bornes → null', () => {
  assert.equal(computeEstimate({ ...maison, surface: 1000 }, { ...config, bounds: { min: 20000, max: 1000000 } }), null);
  assert.equal(computeEstimate({ ...maison, surface: 5 }, config), null);
});

// --- Prix du voisinage --------------------------------------------------------
import { localPrice } from '../../site/js/estimate.js';

const KX = 71.1; const KY = 110.57;
const at = { lat: 50.29, lon: 2.78 };
const key = `${Math.floor((at.lon * KX) / 0.2)},${Math.floor((at.lat * KY) / 0.2)}`;
const grid = (cell) => ({ cellM: 200, radiusM: 500, kx: KX, ky: KY, cells: { [key]: cell } });
const voisinage = { poids: 20, plancher: 0.75, plafond: 1.3 };

test('localPrice mélange le médian local et le prix de la commune selon le nombre de ventes', () => {
  assert.deepEqual(localPrice(at, 'maison', 2000, grid({ m: [3000, 20] }), voisinage), { price: 2500, n: 20 });
});

test('localPrice : écart extrême adouci (plafond et plancher)', () => {
  assert.deepEqual(localPrice(at, 'maison', 2000, grid({ m: [5000, 200] }), voisinage), { price: 2600, n: 200 });
  assert.deepEqual(localPrice(at, 'maison', 2000, grid({ m: [500, 200] }), voisinage), { price: 1500, n: 200 });
});

test('localPrice : pas de données pour ce carreau, ce type ou ces coordonnées → null', () => {
  assert.equal(localPrice(at, 'maison', 2000, grid({ a: [3000, 40] }), voisinage), null);
  assert.equal(localPrice({ lat: 48, lon: 2 }, 'maison', 2000, grid({ m: [3000, 40] }), voisinage), null);
  assert.equal(localPrice({}, 'maison', 2000, grid({ m: [3000, 40] }), voisinage), null);
  assert.equal(localPrice(at, 'maison', 2000, null, voisinage), null);
});

test('computeEstimate part du prix du voisinage quand la rue est connue', () => {
  const cfg = { ...config, voisinage };
  const g = grid({ m: [3000, 20] }); // commune x : 2000 → local 2500
  assert.deepEqual(computeEstimate({ ...maison, ...at }, cfg, g), { ...range(250000), nearby: 20 });
  // sans grille ou sans rue : prix de la commune, comme avant
  assert.deepEqual(computeEstimate({ ...maison, ...at }, cfg, null), range(200000));
  assert.deepEqual(computeEstimate(maison, cfg, g), range(200000));
});

test('readyMessage : annonce une estimation prête, avec le vrai nombre de ventes', async () => {
  const { readyMessage } = await import('../../site/js/estimate.js');
  assert.equal(readyMessage({ low: 1, high: 2, nearby: 34 }, { radiusM: 500 }),
    'Calculée à partir de 34 ventes signées à moins de 500 m de votre rue.');
  assert.equal(readyMessage({ low: 1, high: 2, nearby: 34, comparables: 9 }, { radiusM: 500 }),
    'Calculée à partir de 34 ventes signées à moins de 500 m de votre rue.');
  assert.equal(readyMessage({ low: 1, high: 2 }, { place: 'à Achicourt' }),
    'Calculée à partir des ventes signées à Achicourt.');
  assert.equal(readyMessage({ low: 1, high: 2 }, {}), 'Calculée à partir des ventes signées près de chez vous.');
  assert.equal(readyMessage(null, {}), null);
});
