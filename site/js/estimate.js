// Calcul de la fourchette d'estimation indicative.

const TYPES = ['maison', 'appartement'];

// Évite les artefacts flottants (216000.00000000003) avant floor/ceil.
const clean = (x) => Math.round(x * 100) / 100;

// Coefficient d'une réponse ; réponse absente ou inconnue → neutre.
const pick = (table, key) => table?.[key] ?? 1;

/**
 * Coefficient de la tranche de surface (tranches triées ; la dernière sans
 * `upTo` couvre le reste).
 * @param {number} surface
 * @param {{upTo?:number, coef:number}[]} bands
 */
export function surfaceCoef(surface, bands) {
  if (!bands) return 1;
  const band = bands.find((b) => b.upTo === undefined || surface <= b.upTo);
  return band ? band.coef : 1;
}

/**
 * Prix au m² de départ tiré des ventes proches de la rue (site/data/voisinage.json,
 * produit par scripts/dvf-voisinage.py), mélangé au prix de la commune :
 * (n × médian local + poids × prix commune) / (n + poids), borné à
 * [plancher, plafond] × prix commune pour adoucir les écarts extrêmes.
 * @param {{lat?:number, lon?:number}} point
 * @param {'maison'|'appartement'} type
 * @param {number} base prix au m² de la commune
 * @param {{cellM:number, kx:number, ky:number, cells:Object<string, {m?:number[], a?:number[]}>}|null} grid
 * @param {{poids:number, plancher:number, plafond:number}} opts
 * @returns {{price:number, n:number} | null}
 */
export function localPrice(point, type, base, grid, opts) {
  const { lat, lon } = point ?? {};
  if (!grid?.cells || !opts || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const step = grid.cellM / 1000;
  const cell = grid.cells[`${Math.floor((lon * grid.kx) / step)},${Math.floor((lat * grid.ky) / step)}`];
  const entry = cell?.[type === 'maison' ? 'm' : 'a'];
  if (!Array.isArray(entry)) return null;
  const [median, n] = entry;
  if (!(median > 0) || !(n > 0)) return null;
  const blended = (n * median + opts.poids * base) / (n + opts.poids);
  const price = Math.min(base * opts.plafond, Math.max(base * opts.plancher, blended));
  return { price: clean(price), n };
}

const TERRAIN_BANDS = [[150, 'moins_150'], [400, '150_400'], [800, '400_800'], [1500, '800_1500']];
/** Surface de terrain en m² → tranche du formulaire. */
export function terrainKey(m2) {
  return (TERRAIN_BANDS.find(([upTo]) => m2 < upTo) ?? [0, 'plus_1500'])[1];
}

const KM_LAT = 110.57;
const kmLon = (lat) => Math.cos((lat * Math.PI) / 180) * 111.32;

/**
 * Ventes du même type, de surface proche (± ecart), à moins de rayonM du point,
 * de la plus proche à la plus lointaine. Données : site/data/ventes.json
 * (scripts/dvf-ventes.py).
 * @returns {{rue:string, mois:number, surface:number, pieces:number, prix:number,
 *            extra:number, distM:number}[]}
 */
export function findSales(point, type, surface, sales, { rayonM, ecart }) {
  const { lat, lon } = point ?? {};
  if (!Array.isArray(sales?.rows) || !Number.isFinite(lat) || !Number.isFinite(lon) || !(surface > 0)) return [];
  const t = type === 'maison' ? 0 : 1;
  const kx = kmLon(lat);
  const found = [];
  for (const [la, lo, ty, surf, pieces, prix, mois, rue, extra] of sales.rows) {
    if (ty !== t || Math.abs(surf / surface - 1) > ecart) continue;
    const distM = 1000 * Math.hypot((lo / 1e5 - lon) * kx, (la / 1e5 - lat) * KM_LAT);
    if (distM > rayonM) continue;
    found.push({ rue: sales.streets?.[rue] ?? '', mois, surface: surf, pieces, prix, extra, distM });
  }
  return found.sort((a, b) => a.distM - b.distM);
}

const median = (xs) => {
  const v = [...xs].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

/**
 * @param {{type:string, commune:string, surface:number, etat:string,
 *          lat?:number, lon?:number,                    // rue choisie
 *          mitoyennete?:string, terrain?:string,        // maison
 *          exterieur?:boolean, annexe?:string,          // appartement
 *          dpe?:string}} answers
 * @param {object} config CONFIG (prices, coefficients, margin, bounds, voisinage)
 * @param {object|null} [grid] prix du voisinage (voir localPrice)
 * @param {object|null} [sales] ventes récentes (voir findSales)
 * @returns {{low:number, high:number, nearby?:number, comparables?:number} | null}
 *   nearby : nombre de ventes proches utilisées, si le prix du voisinage a servi
 *   comparables : nombre de ventes comparables (même type, surface proche) utilisées
 */
export function computeEstimate(answers, config, grid = null, sales = null) {
  const { type, commune, surface, etat } = answers;
  const { prices, coefficients: k, margin, bounds } = config;

  if (!TYPES.includes(type)) return null;
  if (typeof surface !== 'number' || !Number.isFinite(surface) || surface <= 0) return null;
  const coefEtat = k.etat[etat];
  if (!coefEtat) return null;

  const base = (prices[commune] ?? prices._defaut)[type];
  const local = localPrice(answers, type, base, grid, config.voisinage);
  let pricePerM2 = local ? local.price : base;

  // Critères connus aussi pour les ventes DVF : surface, terrain ou annexe.
  const measured = (surf, terrain, annexe) => surfaceCoef(surf, k.surface?.[type]) * (type === 'maison'
    ? pick(k.maison?.terrain, terrain)
    : pick(k.appartement?.annexe, annexe));
  const own = measured(surface, answers.terrain, answers.annexe);

  // Ventes comparables : leur prix au m², ramené aux critères du bien, est mélangé
  // au prix de départ (poids = nombre de ventes « fictives » à ce prix).
  const opts = config.comparables?.[type];
  let comparables = 0;
  if (opts) {
    const found = findSales(answers, type, surface, sales, opts).slice(0, config.comparables.max ?? 15);
    if (found.length >= opts.min) {
      const adjusted = found.map((s) => (s.prix / s.surface) * own
        / measured(s.surface, terrainKey(s.extra), s.extra ? 'oui' : 'non'));
      const n = found.length;
      pricePerM2 = (n * median(adjusted) + opts.poids * pricePerM2 * own) / (n + opts.poids) / own;
      comparables = n;
    }
  }

  let coef = coefEtat * own;
  if (type === 'maison') {
    coef *= pick(k.maison?.mitoyennete, answers.mitoyennete);
  } else if (answers.exterieur === true) {
    coef *= k.appartement?.exterieur ?? 1;
  }
  coef *= pick(k.dpe?.[type], answers.dpe);

  const centre = clean(surface * pricePerM2 * coef);
  if (centre < bounds.min || centre > bounds.max) return null;

  const range = {
    low: Math.floor(clean(centre * (1 - margin)) / 1000) * 1000,
    high: Math.ceil(clean(centre * (1 + margin)) / 1000) * 1000,
  };
  if (local) range.nearby = local.n;
  if (comparables) range.comparables = comparables;
  return range;
}

/**
 * Phrase affichée avant la demande de coordonnées : l'estimation est calculée,
 * avec le nombre réel de ventes utilisées (jamais de prix à ce stade).
 * @param {{nearby?:number}|null} estimate
 * @param {{radiusM?:number, place?:string}} ctx
 * @returns {string|null}
 */
export function readyMessage(estimate, { radiusM, place } = {}) {
  if (!estimate) return null;
  if (estimate.nearby) return `Calculée à partir de ${estimate.nearby} ventes signées à moins de ${radiusM ?? 500} m de votre rue.`;
  return `Calculée à partir des ventes signées ${place ?? 'près de chez vous'}.`;
}
