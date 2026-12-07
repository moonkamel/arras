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

/**
 * @param {{type:string, commune:string, surface:number, etat:string,
 *          lat?:number, lon?:number,                    // rue choisie
 *          mitoyennete?:string, terrain?:string,        // maison
 *          exterieur?:boolean, annexe?:string,          // appartement
 *          dpe?:string}} answers
 * @param {object} config CONFIG (prices, coefficients, margin, bounds, voisinage)
 * @param {object|null} [grid] prix du voisinage (voir localPrice)
 * @returns {{low:number, high:number, nearby?:number} | null}
 *   nearby : nombre de ventes proches utilisées, si le prix du voisinage a servi
 */
export function computeEstimate(answers, config, grid = null) {
  const { type, commune, surface, etat } = answers;
  const { prices, coefficients: k, margin, bounds } = config;

  if (!TYPES.includes(type)) return null;
  if (typeof surface !== 'number' || !Number.isFinite(surface) || surface <= 0) return null;
  const coefEtat = k.etat[etat];
  if (!coefEtat) return null;

  const base = (prices[commune] ?? prices._defaut)[type];
  const local = localPrice(answers, type, base, grid, config.voisinage);
  const pricePerM2 = local ? local.price : base;

  let coef = coefEtat * surfaceCoef(surface, k.surface?.[type]);
  if (type === 'maison') {
    coef *= pick(k.maison?.mitoyennete, answers.mitoyennete);
    coef *= pick(k.maison?.terrain, answers.terrain);
  } else {
    if (answers.exterieur === true) coef *= k.appartement?.exterieur ?? 1;
    coef *= pick(k.appartement?.annexe, answers.annexe);
  }
  coef *= pick(k.dpe?.[type], answers.dpe);

  const centre = clean(surface * pricePerM2 * coef);
  if (centre < bounds.min || centre > bounds.max) return null;

  const range = {
    low: Math.floor(clean(centre * (1 - margin)) / 1000) * 1000,
    high: Math.ceil(clean(centre * (1 + margin)) / 1000) * 1000,
  };
  return local ? { ...range, nearby: local.n } : range;
}
