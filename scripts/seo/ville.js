// Nom de la ville principale dans une phrase : « d'Arras », « de Douai »,
// « au Touquet », « du Havre ». config.ville.de / config.ville.a priment
// quand la règle automatique se trompe (h aspiré, nom composé…).

const VOYELLE = /^[aeiouyhàâäéèêëîïôöùûüAEIOUYHÀÂÄÉÈÊËÎÏÔÖÙÛÜ]/;

/** « d'Arras », « de Douai », « du Havre », « des Mureaux », « de La Rochelle ». */
export function deVille(v, apostrophe = "'") {
  if (v.de) return apostrophe === "'" ? v.de : v.de.replace(/'/g, apostrophe);
  const l = v.label;
  if (l.startsWith('Le ')) return `du ${l.slice(3)}`;
  if (l.startsWith('Les ')) return `des ${l.slice(4)}`;
  return VOYELLE.test(l) ? `d${apostrophe}${l}` : `de ${l}`;
}

/** « à Arras », « au Havre », « aux Mureaux ». */
export function aVille(v) {
  if (v.a) return v.a;
  const l = v.label;
  if (l.startsWith('Le ')) return `au ${l.slice(3)}`;
  if (l.startsWith('Les ')) return `aux ${l.slice(4)}`;
  return `à ${l}`;
}

/** Adresses des pages propres à la ville principale. */
export const villePaths = (v) => ({
  commune: `prix-immobilier-${v.id}.html`,
  rues: `prix-m2-rues-${v.id}.html`,
  evolution: `evolution-prix-immobilier-${v.id}.html`,
  dpe: `vendre-maison-dpe-f-g-${v.id}.html`,
  vendre: `vendre-maison-${v.id}-etapes-delais.html`,
  choisir: `quel-quartier-choisir-${v.id}.html`,
  quartier: (q) => `prix-immobilier-${v.id}-${q.id}.html`,
});
