// Accès à Claude pour les trois agents : réponses JSON au schéma imposé, et
// recherche web (actualités, site d'une agence). Le client est injectable pour
// les tests ; sans clé API, creerClaude() renvoie null et les agents passent
// en mode modèle de texte (sans Claude).

import Anthropic from '@anthropic-ai/sdk';

// Modèles qui acceptent le repli serveur en cas de refus (fallbacks: "default").
const AVEC_REPLI = /^claude-(opus-5|sonnet-5-5|fable-5)/;

export class ErreurClaude extends Error {}

/**
 * @param {{client?: object, modele: string}} o
 * @returns {null | {modele: string, json: Function, recherche: Function, usage: object}}
 */
export function creerClaude({ client, modele }) {
  if (!client) {
    if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) return null;
    client = new Anthropic();
  }
  const usage = { appels: 0, entree: 0, cacheLu: 0, cacheEcrit: 0, sortie: 0, recherches: 0 };
  const repli = AVEC_REPLI.test(modele) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {};

  async function appel(params) {
    const r = await client.beta.messages.create({ model: modele, ...repli, ...params });
    usage.appels += 1;
    usage.entree += r.usage?.input_tokens ?? 0;
    usage.cacheLu += r.usage?.cache_read_input_tokens ?? 0;
    usage.cacheEcrit += r.usage?.cache_creation_input_tokens ?? 0;
    usage.sortie += r.usage?.output_tokens ?? 0;
    usage.recherches += r.usage?.server_tool_use?.web_search_requests ?? 0;
    if (r.stop_reason === 'refusal') throw new ErreurClaude(`Refus du modèle (${r.stop_details?.category ?? 'sans catégorie'})`);
    if (r.stop_reason === 'max_tokens') throw new ErreurClaude('Réponse coupée (max_tokens atteint)');
    return r;
  }

  const texte = (content) => content.filter((b) => b.type === 'text').map((b) => b.text).join('');

  return {
    modele,
    usage,

    /** Réponse JSON conforme à `schema` (sorties structurées). */
    async json({ system, prompt, schema, maxTokens = 8000, effort = 'medium' }) {
      const r = await appel({
        max_tokens: maxTokens,
        system,
        messages: [{ role: 'user', content: prompt }],
        output_config: { effort, format: { type: 'json_schema', schema } },
      });
      try {
        return JSON.parse(texte(r.content));
      } catch {
        throw new ErreurClaude('Réponse JSON illisible');
      }
    },

    /**
     * Recherche web : renvoie le texte final et la liste des pages réellement
     * consultées par l'outil (sert à vérifier les sources citées).
     * Chaque page lue est facturée en tokens d'entrée, et relue à chaque tour :
     * maxPages et maxContenu (tokens par page) bornent ce coût.
     */
    async recherche({ system, prompt, maxRecherches = 4, maxPages = maxRecherches, maxContenu = 6000, maxTokens = 8000, effort = 'medium', domainesBloques }) {
      const outil = { type: 'web_search_20260318', name: 'web_search', max_uses: maxRecherches };
      if (domainesBloques?.length) outil.blocked_domains = domainesBloques;
      const outils = [outil];
      if (maxPages > 0) outils.push({ type: 'web_fetch_20260318', name: 'web_fetch', max_uses: maxPages, max_content_tokens: maxContenu });
      const messages = [{ role: 'user', content: prompt }];
      const pages = new Map();
      for (let tour = 0; tour < 6; tour++) {
        const r = await appel({ max_tokens: maxTokens, system, messages, tools: outils, output_config: { effort } });
        for (const b of r.content) {
          if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
            for (const res of b.content) if (res.url) pages.set(res.url, res.title ?? res.url);
          }
          if (b.type === 'web_fetch_tool_result' && b.content?.url) pages.set(b.content.url, b.content.content?.title ?? b.content.url);
        }
        if (r.stop_reason !== 'pause_turn') return { texte: texte(r.content), pages: [...pages].map(([url, titre]) => ({ url, titre })) };
        messages.push({ role: 'assistant', content: r.content });
      }
      throw new ErreurClaude('Recherche interrompue (trop de reprises)');
    },
  };
}

/** Coût approximatif en dollars (tarifs publics au 2026-11 ; cache : lecture ×0,1, écriture ×1,25). */
export function coutEstime(usage, modele) {
  const tarifs = { 'claude-opus-5-5': [4, 20], 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.1, 0.5] };
  const [e, s] = tarifs[modele] ?? [4, 20];
  const entree = usage.entree + 0.1 * (usage.cacheLu ?? 0) + 1.25 * (usage.cacheEcrit ?? 0);
  return (entree * e + usage.sortie * s) / 1e6 + usage.recherches * 0.01;
}

/** Différence entre deux relevés d'usage (coût d'une étape). */
export function ecartUsage(apres, avant) {
  return Object.fromEntries(Object.keys(apres).map((k) => [k, apres[k] - (avant[k] ?? 0)]));
}
