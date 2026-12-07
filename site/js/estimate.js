// Calcul de la fourchette d'estimation indicative.

const TYPES = ['maison', 'appartement'];

// Évite les artefacts flottants (216000.00000000003) avant floor/ceil.
const clean = (x) => Math.round(x * 100) / 100;

/**
 * @param {{type:string, commune:string, surface:number, etat:string,
 *          exterieur:boolean, parking:boolean}} answers
 * @param {object} config CONFIG (prices, coefficients, margin, bounds)
 * @returns {{low:number, high:number} | null}
 */
export function computeEstimate(answers, config) {
  const { type, commune, surface, etat, exterieur, parking } = answers;
  const { prices, coefficients: k, margin, bounds } = config;

  if (!TYPES.includes(type)) return null;
  if (typeof surface !== 'number' || !Number.isFinite(surface) || surface <= 0) return null;
  const coefEtat = k.etat[etat];
  if (!coefEtat) return null;

  const pricePerM2 = (prices[commune] ?? prices._defaut)[type];

  let coef = coefEtat;
  if (exterieur) coef *= 1 + k.exterieur;
  if (parking && type === 'appartement') coef *= 1 + k.parking;
  if (surface <= k.petiteSurface.maxM2) coef *= k.petiteSurface.coef;
  else if (surface >= k.grandeSurface.minM2) coef *= k.grandeSurface.coef;

  const centre = clean(surface * pricePerM2 * coef);
  if (centre < bounds.min || centre > bounds.max) return null;

  return {
    low: Math.floor(clean(centre * (1 - margin)) / 1000) * 1000,
    high: Math.ceil(clean(centre * (1 + margin)) / 1000) * 1000,
  };
}
