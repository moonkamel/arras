// Recherche de l'e-mail de contact d'une agence :
//  1. son site web (accueil, contact, mentions légales) ;
//  2. sinon Claude cherche le site officiel sur le web ; l'adresse proposée
//     n'est retenue que si on la retrouve nous-mêmes sur la page indiquée.

import { EMAIL } from '../lib/email.js';

const IGNORER = /\.(png|jpe?g|gif|svg|webp)$|@(example|sentry|wixpress|domain|email|exemple)\.|^(no-?reply|noreply|webmaster|postmaster|abuse|rgpd|dpo|privacy|support)@/i;
const PAGES = ['', 'contact', 'contact.html', 'nous-contacter', 'contactez-nous', 'mentions-legales', 'mentions-legales.html'];

export function extraireEmails(html) {
  const t = String(html)
    .replace(/&#64;|&#x40;|\s?\[at\]\s?|\s?\(at\)\s?/gi, '@')
    .replace(/&#46;|\s?\[dot\]\s?/gi, '.')
    .replace(/%40/g, '@');
  const vus = new Set();
  for (const m of t.matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)) {
    const e = m[0].toLowerCase().replace(/\.$/, '');
    if (EMAIL.test(e) && !IGNORER.test(e)) vus.add(e);
  }
  return [...vus];
}

const domaine = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

/** Meilleure adresse : celle du domaine du site, sinon contact@/agence@, sinon la première. */
export function choisirEmail(emails, site) {
  const d = domaine(site);
  return emails.find((e) => d && e.endsWith(`@${d}`))
    ?? emails.find((e) => /^(contact|agence|info|accueil|bonjour|transaction)/.test(e))
    ?? emails[0] ?? '';
}

async function lirePage(url, fetch) {
  try {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; estimation-agents/1.0)' }, signal: AbortSignal.timeout(15000), redirect: 'follow' });
    if (!r.ok || !/text\/html|text\/plain/.test(r.headers.get('content-type') ?? 'text/html')) return '';
    return (await r.text()).slice(0, 600000);
  } catch {
    return '';
  }
}

export async function emailDuSite(site, { fetch = globalThis.fetch } = {}) {
  const base = site.startsWith('http') ? site : `https://${site}`;
  const trouves = [];
  for (const p of PAGES) {
    const url = new URL(p, base.endsWith('/') ? base : `${base}/`).href;
    trouves.push(...extraireEmails(await lirePage(url, fetch)));
    const e = choisirEmail([...new Set(trouves)], base);
    if (e && e.endsWith(`@${domaine(base)}`)) return { email: e, page: url };
  }
  const e = choisirEmail([...new Set(trouves)], base);
  return e ? { email: e, page: base } : null;
}

const SYSTEME = `Tu retrouves le site web officiel et l'adresse e-mail de contact publique d'une agence immobilière française.
Ne donne une adresse que si tu l'as lue sur une page (site de l'agence, annuaire professionnel, page de réseau). N'invente jamais.
Termine ta réponse par exactement trois lignes :
SITE: <url du site officiel ou AUCUN>
EMAIL: <adresse ou AUCUN>
PAGE: <url de la page où l'adresse est écrite ou AUCUN>`;

export async function trouverEmail(prospect, { fetch = globalThis.fetch, claude } = {}) {
  if (prospect.site) {
    const r = await emailDuSite(prospect.site, { fetch });
    if (r) return { ...r, site: prospect.site, source: 'site' };
  }
  if (!claude) return null;
  const r = await claude.recherche({
    system: SYSTEME,
    prompt: `Agence : ${prospect.nom}${prospect.raisonSociale && prospect.raisonSociale !== prospect.nom ? ` (société ${prospect.raisonSociale})` : ''}, ${prospect.adresse || prospect.commune || ''}. SIRET ${prospect.siret ?? 'inconnu'}.`,
    maxRecherches: 2,
    maxPages: 2,
    maxContenu: 4000,
    effort: 'low',
    maxTokens: 3000,
  });
  const champ = (n) => (r.texte.match(new RegExp(`^${n}:\\s*(\\S+)`, 'mi'))?.[1] ?? '').replace(/[<>]/g, '');
  const site = /^https?:\/\//.test(champ('SITE')) ? champ('SITE') : '';
  const email = champ('EMAIL').toLowerCase();
  const page = champ('PAGE');
  if (EMAIL.test(email) && /^https?:\/\//.test(page)) {
    // Vérification indépendante : l'adresse doit figurer sur la page citée.
    if (extraireEmails(await lirePage(page, fetch)).includes(email)) return { email, page, site, source: 'recherche' };
  }
  if (site) {
    const s = await emailDuSite(site, { fetch });
    if (s) return { ...s, site, source: 'site' };
  }
  return site ? { email: '', page: '', site, source: 'recherche' } : null;
}

/** Complète les prospects sans e-mail (limite quotidienne : la recherche web coûte). */
export async function completerEmails({ etat, fetch, claude, limite, date }) {
  const cibles = Object.values(etat.prospects).filter((p) => p.statut === 'sans_email' && !p.rechercheEmail).slice(0, limite);
  let trouves = 0;
  for (const p of cibles) {
    p.rechercheEmail = date;
    let r = null;
    try {
      r = await trouverEmail(p, { fetch, claude });
    } catch (e) {
      console.warn(`Recherche e-mail ${p.nom} : ${e.message}`);
    }
    if (r?.site) p.site ||= r.site;
    if (r?.email && !etat.suppression.includes(r.email)) {
      Object.assign(p, { email: r.email, emailSource: `${r.source} ${r.page}`.trim(), statut: 'a_contacter' });
      trouves += 1;
    }
  }
  return { cherches: cibles.length, trouves };
}
