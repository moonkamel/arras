// Recherche de rue dans la Base Adresse Nationale (service public et gratuit).
// Seule la saisie (ex. « rue saint aubert ») est envoyée, jamais le numéro.

export const ENDPOINTS = [
  'https://data.geopf.fr/geocodage/search', // Géoplateforme (IGN)
  'https://api-adresse.data.gouv.fr/search/', // ancienne adresse du même service
];
// Par défaut : Arras (résultats proches en premier) et Pas-de-Calais. Le site passe
// le centre et le département de sa ville (CONFIG.ville).
const NEAR = { lat: '50.29', lon: '2.78' };
const DEPARTEMENT = '62';
const TIMEOUT_MS = 4000;

// « 34 rue … », « 12 bis, rue … » : le numéro n'est ni utile ni envoyé.
const stripNumber = (q) => q.replace(/^\s*\d+\s*(bis|ter|quater|[a-d](?![a-zà-ÿ]))?\s*,?\s*/i, '').trim();
// Types de voie et articles : seuls, ils ne désignent aucune rue.
const GENERIC = /^(rue|avenue|av|bd|boulevard|chemin|impasse|place|allée|allee|route|résidence|residence|square|quai|cours|sentier|ruelle|voie|cité|cite|hameau|lotissement|chaussée|chaussee|de|du|des|la|le|les|l|d|à|a)$/i;
const hasStreetName = (q) => q.split(/[\s'’,.-]+/).filter((w) => w && !GENERIC.test(w)).join('').length >= 3;

/** Le texte tapé contient-il un nom de rue à chercher ? */
export const isSearchable = (query) => hasStreetName(stripNumber(query ?? ''));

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
 *   rues du département ; liste vide si rien trouvé ou service injoignable
 */
export async function searchStreets(query, { fetch: doFetch = globalThis.fetch, signal, limit = 6, near = NEAR, departement = DEPARTEMENT } = {}) {
  const q = stripNumber(query ?? '');
  if (!hasStreetName(q)) return [];
  for (const endpoint of ENDPOINTS) {
    const url = new URL(endpoint);
    url.search = new URLSearchParams({ q, type: 'street', limit: String(limit + 4), autocomplete: '1', lat: String(near.lat), lon: String(near.lon) }).toString();
    const timeout = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(TIMEOUT_MS) : undefined;
    const sig = signal && timeout && AbortSignal.any ? AbortSignal.any([signal, timeout]) : (signal ?? timeout);
    try {
      const res = await doFetch(url.toString(), { signal: sig });
      if (!res.ok) continue;
      const data = await res.json();
      const seen = new Set();
      return (Array.isArray(data?.features) ? data.features : [])
        .map(toStreet)
        .filter((s) => s && s.citycode.startsWith(departement) && !seen.has(s.label) && seen.add(s.label))
        .slice(0, limit);
    } catch (err) {
      if (signal?.aborted) return [];
      // service suivant
    }
  }
  return [];
}
