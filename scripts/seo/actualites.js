// Pages « Actualités » : articles du rédacteur (agents/redacteur.js), rangés
// dans villes/<id>/articles/*.json. Seuls les articles au statut « publie »
// arrivent ici ; les brouillons restent dans le dépôt pour relecture.

import { esc } from './build.js';
import { markdownEnHtml } from './markdown.js';

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const dateLongue = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d === 1 ? '1er' : d} ${MOIS[m - 1]} ${y}`; };
const moisAnnee = (iso) => { const [y, m] = iso.split('-').map(Number); return `${MOIS[m - 1]} ${y}`; };

export const actualitePath = (a) => `actualites/${a.slug}.html`;
export const INDEX_ACTUALITES = 'actualites.html';

const cta = `    <div class="cta">
      <p><strong>Combien vaut votre bien aujourd'hui&nbsp;?</strong> Fourchette de prix immédiate à partir des ventes réelles du secteur.</p>
      <a class="btn-primary" href="/">Estimer mon bien gratuitement</a>
    </div>`;

function pageArticle(a, { config }) {
  const path = actualitePath(a);
  const sources = (a.sources ?? []).length
    ? `\n    <h2>Sources</h2>\n    <ul class="sources">\n${a.sources.map((s) => `      <li><a href="${esc(s.url)}" rel="noopener nofollow">${esc(s.titre || s.url)}</a></li>`).join('\n')}\n      <li>Ventes immobilières : Demandes de valeurs foncières (DVF), DGFiP, data.gouv.fr</li>\n    </ul>`
    : '';
  return {
    path,
    h1: a.titre,
    title: `${a.titre} | ${config.brand.name}`,
    description: a.description,
    updated: moisAnnee(a.date),
    body: `    <p class="lead"><time datetime="${a.date}">${dateLongue(a.date)}</time></p>\n${markdownEnHtml(a.corps)}\n${cta}${sources}\n    <p><a href="/${INDEX_ACTUALITES}">Toutes les actualités</a></p>`,
    jsonld: [{
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: a.titre,
      description: a.description,
      datePublished: a.date,
      dateModified: a.date,
      mainEntityOfPage: `${config.siteUrl}/${path}`,
      author: { '@type': 'Organization', name: config.brand.name, url: `${config.siteUrl}/` },
      publisher: { '@type': 'Organization', name: config.brand.name, url: `${config.siteUrl}/` },
    }],
  };
}

function pageIndex(articles, { config }) {
  const v = config.ville;
  const items = articles.map((a) => `      <li><a href="/${actualitePath(a)}">${esc(a.titre)}</a> <time datetime="${a.date}">${dateLongue(a.date)}</time><br>${esc(a.description)}</li>`).join('\n');
  return {
    path: INDEX_ACTUALITES,
    h1: `Actualités du marché immobilier : ${v.label} et alentours`,
    title: `Actualités immobilières ${v.label} : prix, ventes, tendances | ${config.brand.name}`,
    description: `Les dernières analyses du marché immobilier ${v.label} et alentours, chiffrées à partir des ventes réelles (DVF) et de l'actualité du logement.`,
    updated: moisAnnee(articles[0].date),
    body: `    <p class="lead">Chaque article s'appuie sur les ventes réellement enregistrées (base DVF) dans le secteur.</p>\n    <ul class="actualites">\n${items}\n    </ul>\n${cta}`,
    jsonld: [],
  };
}

/** @returns {object[]} pages (même forme que articles(ctx)) ; [] si aucun article publié. */
const publiesTries = (articles) => articles.filter((a) => a.statut === 'publie').sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));

/** Encart « Dernières actualités » de la page d'accueil ('' sans article publié). */
export function encartAccueil(articles, n = 3) {
  const publies = publiesTries(articles).slice(0, n);
  if (!publies.length) return '';
  const items = publies.map((a) => `        <li><a href="/${actualitePath(a)}">${esc(a.titre)}</a> <time datetime="${a.date}">${dateLongue(a.date)}</time></li>`).join('\n');
  return `\n<!-- seo:actualites -->\n      <h2>Dernières actualités du marché</h2>\n      <ul class="actualites">\n${items}\n      </ul>\n      <p><a href="/${INDEX_ACTUALITES}">Toutes les actualités</a></p>\n<!-- /seo:actualites -->`;
}

export function pagesActualites(ctx, articles) {
  const publies = publiesTries(articles);
  if (!publies.length) return [];
  return [pageIndex(publies, ctx), ...publies.map((a) => pageArticle(a, ctx))];
}
