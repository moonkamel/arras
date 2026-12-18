// Garde-fou contre les chiffres inventés : tout nombre significatif d'un texte
// produit par Claude doit figurer dans les sources fournies (faits DVF,
// actualités du jour). Sinon l'article reste en brouillon.

const NOMBRE = /\d+(?:[ \u00a0\u202f]\d{3})*(?:[.,]\d+)?/g;

/** Nombres d'un texte français : « 2 410 », « 3,2 », « 1.5 » → 2410, 3.2, 1.5. */
export function nombres(texte) {
  return (String(texte).match(NOMBRE) ?? []).map((s) => Number(s.replace(/[ \u00a0\u202f]/g, '').replace(',', '.'))).filter(Number.isFinite);
}

// Années, petits entiers (nombre de pièces, étapes…) : non contrôlés.
const anodin = (n) => (Number.isInteger(n) && n >= 1900 && n <= 2100) || (Number.isInteger(n) && n <= 12);

/**
 * @param {string} texte    texte à contrôler
 * @param {string[]} sources textes dont les chiffres sont autorisés
 * @returns {number[]} nombres absents des sources
 */
export function chiffresNonSources(texte, sources) {
  const permis = new Set(sources.flatMap(nombres).map((n) => Math.round(n * 100)));
  const orphelins = nombres(texte).filter((n) => !anodin(n) && !permis.has(Math.round(n * 100)));
  return [...new Set(orphelins)];
}
