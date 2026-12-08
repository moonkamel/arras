// Compteur anonyme des étapes du formulaire (site/stats.php) : combien de
// visiteurs atteignent chaque étape, par jour et par source. Ni cookie, ni
// identifiant, ni adresse IP : seul un repère « déjà compté » est gardé le temps
// de l'onglet (sessionStorage) pour ne pas compter deux fois la même étape.

export const EVENTS = ['visite', 's2', 's3', 's4', 's5', 's6', 'envoi'];
const KEY = 'estim.compte';

/** Facebook ou Instagram (publicité Meta) → « facebook », sinon « autre ». */
export function trafficSource(params) {
  const src = (params.get('utm_source') ?? '').toLowerCase();
  if (params.has('fbclid') || /^(facebook|fb|instagram|ig|meta)$/.test(src)) return 'facebook';
  return 'autre';
}

/**
 * @param {{storage: Storage, source: string, send: (body: string) => void}} deps
 * @returns {(event: string) => void}
 */
export function createStepCounter({ storage, source, send }) {
  let done = [];
  try { done = JSON.parse(storage.getItem(KEY) ?? '[]'); } catch { done = []; }
  return (event) => {
    if (!EVENTS.includes(event) || done.includes(event)) return;
    done.push(event);
    try { storage.setItem(KEY, JSON.stringify(done)); } catch { /* compte quand même */ }
    send(JSON.stringify({ e: event, src: source }));
  };
}
