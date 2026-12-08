// Construction et envoi du lead vers le Google Apps Script.
import { normalizePhone } from './validate.js';

const yesNo = (v) => (v === true ? 'oui' : v === false ? 'non' : '');

// Libellés lisibles dans le tableur et l'e-mail.
const LABELS = {
  mitoyennete: { individuelle: 'Individuelle', un_cote: 'Mitoyenne d\'un côté', deux_cotes: 'Mitoyenne des deux côtés' },
  terrain: {
    moins_150: 'Moins de 150 m²', '150_400': '150 à 400 m²', '400_800': '400 à 800 m²',
    '800_1500': '800 à 1 500 m²', plus_1500: 'Plus de 1 500 m²',
  },
  dpe: { a_b: 'A ou B', c: 'C', d: 'D', e: 'E', f: 'F', g: 'G' },
  creneau: { matin: 'Le matin', midi: 'Entre midi et 14 h', soir: 'En fin de journée', indifferent: 'Peu importe' },
};

/**
 * @param {object} answers  réponses du formulaire
 * @param {{prenom:string, telephone:string, email:string, website:string}} contact
 * @param {{low:number, high:number}|null} estimate
 * @param {{params:URLSearchParams, token:string, elapsedMs:number, communeLabel?:string, now?:Date}} meta
 */
export function buildLead(answers, contact, estimate, meta) {
  const p = meta.params;
  const isMaison = answers.type === 'maison';
  const commune = answers.commune === 'autre'
    ? `Autre : ${(answers.communeLibre ?? '').trim()}`
    : (meta.communeLabel ?? answers.commune);
  return {
    date: (meta.now ?? new Date()).toISOString(),
    prenom: contact.prenom.trim(),
    telephone: normalizePhone(contact.telephone) ?? contact.telephone,
    email: (contact.email ?? '').trim(),
    type: answers.type,
    commune,
    rue: answers.sansRue ? '' : (answers.rue ?? ''),
    surface: answers.surface,
    pieces: answers.pieces === 6 ? '6+' : answers.pieces,
    etat: answers.etat,
    mitoyennete: isMaison ? (LABELS.mitoyennete[answers.mitoyennete] ?? '') : '',
    terrain: isMaison ? (LABELS.terrain[answers.terrain] ?? '') : '',
    exterieur: isMaison ? '' : yesNo(answers.exterieur),
    annexe: isMaison ? '' : (answers.annexe ?? ''),
    dpe: LABELS.dpe[answers.dpe] ?? 'Ne sait pas',
    projet: answers.projet,
    creneau: LABELS.creneau[answers.creneau] ?? '',
    estimation_basse: estimate ? estimate.low : '',
    estimation_haute: estimate ? estimate.high : '',
    utm_source: p.get('utm_source') ?? '',
    utm_campaign: p.get('utm_campaign') ?? '',
    utm_content: p.get('utm_content') ?? '',
    fbclid: p.get('fbclid') ?? '',
    token: meta.token,
    hp: contact.website ?? '',
    elapsed_ms: meta.elapsedMs,
  };
}

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * Envoie le lead (no-cors : la réponse n'est pas lisible ; seule une erreur
 * réseau est détectable). Un nouvel essai après échec.
 * @returns {Promise<boolean>}
 */
export async function sendLead(lead, { endpoint, fetchImpl = globalThis.fetch, retryDelayMs = 1500 }) {
  if (!endpoint) {
    console.warn('lead.endpoint non configuré : le lead n\'est pas envoyé.');
    return false;
  }
  const options = {
    method: 'POST',
    mode: 'no-cors',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(lead),
    keepalive: true,
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await fetchImpl(endpoint, options);
      return true;
    } catch {
      if (attempt === 0) await wait(retryDelayMs);
    }
  }
  return false;
}
