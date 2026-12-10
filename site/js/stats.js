// Compteur anonyme des étapes du formulaire (site/stats.php) : combien de
// visiteurs uniques atteignent chaque étape, par jour et par source. Ni cookie,
// ni identifiant, ni adresse IP : le navigateur garde seulement la date du jour
// et les étapes déjà comptées (localStorage), pour qu'un rechargement, un nouvel
// onglet ou une réouverture le même jour ne compte pas une seconde fois.

export const EVENTS = ['visite', 's2', 's3', 's4', 's5', 's6', 'envoi'];
const KEY = 'estim.compte';

/** Facebook ou Instagram (publicité Meta) → « facebook », sinon « autre ». */
export function trafficSource(params) {
  const src = (params.get('utm_source') ?? '').toLowerCase();
  if (params.has('fbclid') || /^(facebook|fb|instagram|ig|meta)$/.test(src)) return 'facebook';
  return 'autre';
}

/** Date du jour à Paris (AAAA-MM-JJ), comme le serveur. */
export function parisDay(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(date);
}

/**
 * @param {{storage: Storage, source: string, send: (body: string) => void, today?: () => string}} deps
 * @returns {(event: string) => void}
 */
export function createStepCounter({ storage, source, send, today = () => parisDay() }) {
  let state = { day: '', done: [] };
  try {
    const saved = JSON.parse(storage.getItem(KEY) ?? 'null');
    if (saved && typeof saved.day === 'string' && Array.isArray(saved.done)) state = saved;
  } catch { /* état vide */ }
  return (event) => {
    if (!EVENTS.includes(event)) return;
    const day = today();
    if (state.day !== day) state = { day, done: [] };
    if (state.done.includes(event)) return;
    state.done.push(event);
    try { storage.setItem(KEY, JSON.stringify(state)); } catch { /* compte quand même */ }
    send(JSON.stringify({ e: event, src: source }));
  };
}
