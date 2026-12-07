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
 * @param {{type:string, commune:string, surface:number, etat:string,
 *          mitoyennete?:string, terrain?:string,        // maison
 *          exterieur?:boolean, annexe?:string,          // appartement
 *          dpe?:string}} answers
 * @param {object} config CONFIG (prices, coefficients, margin, bounds)
 * @returns {{low:number, high:number} | null}
 */
export function computeEstimate(answers, config) {
  const { type, commune, surface, etat } = answers;
  const { prices, coefficients: k, margin, bounds } = config;

  if (!TYPES.includes(type)) return null;
  if (typeof surface !== 'number' || !Number.isFinite(surface) || surface <= 0) return null;
  const coefEtat = k.etat[etat];
  if (!coefEtat) return null;

  const pricePerM2 = (prices[commune] ?? prices._defaut)[type];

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

  return {
    low: Math.floor(clean(centre * (1 - margin)) / 1000) * 1000,
    high: Math.ceil(clean(centre * (1 + margin)) / 1000) * 1000,
  };
}
