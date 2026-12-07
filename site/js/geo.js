// Recherche de rue dans la Base Adresse Nationale (service public et gratuit).
// Seule la saisie (ex. « rue saint aubert ») est envoyée, jamais le numéro.

export const ENDPOINTS = [
  'https://data.geopf.fr/geocodage/search', // Géoplateforme (IGN)
  'https://api-adresse.data.gouv.fr/search/', // ancienne adresse du même service
];
const NEAR = { lat: '50.29', lon: '2.78' }; // Arras : résultats proches en premier
const TIMEOUT_MS = 4000;

const toStreet = (f) => {
  const p = f?.properties;
  const [lon, lat] = f?.geometry?.coordinates ?? [];
  if (!p?.name || !p.city || !p.citycode || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return {
    label: p.label ?? `${p.name} ${p.city}`, name: p.name, city: p.city,
    citycode: String(p.citycode), postcode: p.postcode ?? '', lat, lon,
  };
};

/**
 * @param {string} query texte tapé
 * @param {{fetch?:typeof fetch, signal?:AbortSignal, limit?:number}} [opts]
 * @returns {Promise<{label:string, name:string, city:string, citycode:string, postcode:string, lat:number, lon:number}[]>}
 *   rues du Pas-de-Calais ; liste vide si rien trouvé ou service injoignable
 */
export async function searchStreets(query, { fetch: doFetch = globalThis.fetch, signal, limit = 6 } = {}) {
  const q = (query ?? '').trim();
  if (q.length < 3) return [];
  for (const endpoint of ENDPOINTS) {
    const url = new URL(endpoint);
    url.search = new URLSearchParams({ q, type: 'street', limit: String(limit + 4), autocomplete: '1', ...NEAR }).toString();
    const timeout = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(TIMEOUT_MS) : undefined;
    const sig = signal && timeout && AbortSignal.any ? AbortSignal.any([signal, timeout]) : (signal ?? timeout);
    try {
      const res = await doFetch(url.toString(), { signal: sig });
      if (!res.ok) continue;
      const data = await res.json();
      const seen = new Set();
      return (Array.isArray(data?.features) ? data.features : [])
        .map(toStreet)
        .filter((s) => s && s.citycode.startsWith('62') && !seen.has(s.label) && seen.add(s.label))
        .slice(0, limit);
    } catch (err) {
      if (signal?.aborted) return [];
      // service suivant
    }
  }
  return [];
}
