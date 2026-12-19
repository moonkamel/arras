// Rubrique « Actualités » : le journal du marché immobilier de la ville.
// Articles du rédacteur (agents/redacteur.js), rangés dans
// villes/<id>/articles/*.json ; seuls les articles au statut « publie »
// arrivent ici, les brouillons restent dans le dépôt pour relecture.
//
// Pages produites : index paginé (actualites.html, actualites-2.html…),
// une page par rubrique (actualites/rubrique-<x>.html), une page par article,
// un flux RSS (actualites.xml) et l'encart de la page d'accueil.

import { esc } from './build.js';
import { markdownEnHtml } from './markdown.js';

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MOIS_COURT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const morceaux = (iso) => iso.slice(0, 10).split('-').map(Number);
export const dateLongue = (iso) => { const [y, m, d] = morceaux(iso); return `${d === 1 ? '1er' : d} ${MOIS[m - 1]} ${y}`; };
const dateCourte = (iso) => { const [y, m, d] = morceaux(iso); return `${d === 1 ? '1er' : d} ${MOIS_COURT[m - 1]} ${y}`; };

// Rubriques affichées (l'ordre est celui des onglets). Les rubriques du
// rédacteur qui ne figurent pas ici sont rangées via ALIAS.
export const RUBRIQUES = {
  local: { nom: 'Local', titre: 'Actualité locale', page: 'local' },
  credit: { nom: 'Crédit', titre: 'Taux et crédit', page: 'credit' },
  reglementation: { nom: 'Réglementation', titre: 'Réglementation et fiscalité', page: 'reglementation' },
  marche: { nom: 'Marché', titre: 'Marché immobilier', page: 'marche' },
  prix: { nom: 'Prix', titre: 'Prix par commune et quartier', page: 'prix' },
  conseils: { nom: 'Conseils', titre: 'Conseils pour vendre', page: 'conseils' },
};
const ALIAS = { actualite: 'marche', commune: 'prix', quartier: 'prix', guide: 'conseils' };
const rubrique = (a) => (RUBRIQUES[a.rubrique] ? a.rubrique : ALIAS[a.rubrique] ?? 'marche');

export const actualitePath = (a) => `actualites/${a.slug}.html`;
export const INDEX_ACTUALITES = 'actualites.html';
export const FLUX_ACTUALITES = 'actualites.xml';
const PAR_PAGE = 12;
const pageIndex = (n) => (n === 1 ? INDEX_ACTUALITES : `actualites-${n}.html`);
const pageRubrique = (r, n = 1) => `actualites/rubrique-${RUBRIQUES[r].page}${n === 1 ? '' : `-${n}`}.html`;

const mots = (a) => a.corps.split(/\s+/).filter(Boolean).length;
const lecture = (a) => `${Math.max(2, Math.round(mots(a) / 220))} min de lecture`;
const ancre = (s) => s.replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const aLaVille = (config) => `à ${esc(config.ville.label)}`;
const deLaVille = (config) => (/^[aeiouyéèêâîôûh]/i.test(config.ville.label) ? `d'${esc(config.ville.label)}` : `de ${esc(config.ville.label)}`);

const publiesTries = (articles) => articles.filter((a) => a.statut === 'publie')
  .sort((a, b) => (b.publieLe ?? b.date).localeCompare(a.publieLe ?? a.date) || a.slug.localeCompare(b.slug));

// --- Composants --------------------------------------------------------------

/** Sépare « 2 410 €/m² » en valeur (2 410) et unité (€/m²). */
function chiffre(valeur) {
  const m = String(valeur).match(/^([+\-−]?\s?[\d\s\u00a0\u202f.,]*\d)\s*(.*)$/);
  return m ? `<span class="cover-num">${esc(m[1].trim())}</span>${m[2] ? `<span class="cover-unit">${esc(m[2])}</span>` : ''}` : `<span class="cover-num cover-num--txt">${esc(valeur)}</span>`;
}

/** Couverture typographique : chiffre clé (ou lieu) et légende, aux couleurs de la rubrique. */
function couverture(a, config, grande = false) {
  const r = rubrique(a);
  const fig = a.chiffreCle?.valeur
    ? `<span class="cover-fig">${chiffre(a.chiffreCle.valeur)}</span><span class="cover-cap">${esc(a.chiffreCle.libelle)}</span>`
    : `<span class="cover-fig"><span class="cover-num cover-num--txt">${esc(a.lieu ?? config.ville.label)}</span></span><span class="cover-cap">${esc(RUBRIQUES[r].titre)}</span>`;
  return `<div class="cover cover--${r}${grande ? ' cover--grande' : ''}" aria-hidden="true">${grande ? `<span class="cover-kicker">${esc(RUBRIQUES[r].titre)}</span>` : ''}<span class="cover-main">${fig}</span></div>`;
}

const meta = (a) => `<p class="news-meta"><span class="tag tag--${rubrique(a)}">${esc(RUBRIQUES[rubrique(a)].nom)}</span><time datetime="${a.date}">${dateCourte(a.date)}</time><span class="news-read">${lecture(a).replace(' de lecture', '')}</span></p>`;

function carte(a, config) {
  return `      <article class="news-card">
        <a class="news-card-link" href="/${actualitePath(a)}">
          ${couverture(a, config)}
          <div class="news-card-body">
            ${meta(a)}
            <h3 class="news-card-title">${esc(a.titre)}</h3>
            <p class="news-excerpt">${esc(a.description)}</p>
          </div>
        </a>
      </article>`;
}

function une(a, config) {
  return `    <article class="news-feature">
      <a class="news-feature-link" href="/${actualitePath(a)}">
        ${couverture(a, config, true)}
        <div class="news-feature-body">
          <p class="kicker">À la une</p>
          ${meta(a)}
          <h2 class="news-feature-title">${esc(a.titre)}</h2>
          <p class="news-excerpt">${esc(a.description)}</p>
          <span class="read-more">Lire l'article <span aria-hidden="true">→</span></span>
        </div>
      </a>
    </article>`;
}

const ctaBande = (config) => `    <div class="news-cta">
      <div>
        <p class="news-cta-title">Combien vaut votre bien aujourd'hui&nbsp;?</p>
        <p>Une fourchette de prix immédiate ${aLaVille(config)} et alentours, calculée sur les ventes réelles de votre secteur. Gratuit, sans engagement.</p>
      </div>
      <a class="btn-primary" href="/">Estimer mon bien</a>
    </div>`;

const fil = (items) => `<nav class="breadcrumb" aria-label="Fil d'Ariane">${items.map(([href, t], i) => (i === items.length - 1 ? `<span aria-current="page">${esc(t)}</span>` : `<a href="${href}">${esc(t)}</a>`)).join(' <span aria-hidden="true">›</span> ')}</nav>`;

function onglets(rubriques, actif) {
  const liens = [[`/${INDEX_ACTUALITES}`, 'À la une', actif === null], ...rubriques.map((r) => [`/${pageRubrique(r)}`, RUBRIQUES[r].titre, actif === r])];
  return `<nav class="news-tabs" aria-label="Rubriques">${liens.map(([h, t, on]) => `<a href="${h}"${on ? ' aria-current="page"' : ''}>${esc(t)}</a>`).join('')}</nav>`;
}

function pagination(n, total, chemin) {
  if (total <= 1) return '';
  const liens = [];
  if (n > 1) liens.push(`<a class="page-prev" href="/${chemin(n - 1)}">← Plus récents</a>`);
  for (let i = 1; i <= total; i++) liens.push(i === n ? `<span aria-current="page">${i}</span>` : `<a href="/${chemin(i)}">${i}</a>`);
  if (n < total) liens.push(`<a class="page-next" href="/${chemin(n + 1)}">Plus anciens →</a>`);
  return `    <nav class="pagination" aria-label="Pages">${liens.join('')}</nav>\n`;
}

// --- Pages -------------------------------------------------------------------

function pagesListe({ config }, publies, rubriques, r) {
  const v = config.ville;
  const liste = r ? publies.filter((a) => rubrique(a) === r) : publies;
  const reste = r ? liste.length : liste.length - 1;
  const total = Math.max(1, Math.ceil(reste / PAR_PAGE));
  const chemin = (n) => (r ? pageRubrique(r, n) : pageIndex(n));
  const pages = [];
  for (let n = 1; n <= total; n++) {
    const avecUne = !r && n === 1;
    const debut = (r ? 0 : 1) + (n - 1) * PAR_PAGE;
    const lot = liste.slice(debut, debut + PAR_PAGE);
    const suffixe = n > 1 ? ` – page ${n}` : '';
    const h1 = r ? `${RUBRIQUES[r].titre} : ${v.label} et alentours` : `Actualités immobilières ${aLaVille(config)} et alentours`;
    const crumbs = [['/', 'Accueil'], ...(r ? [[`/${INDEX_ACTUALITES}`, 'Actualités'], ['', RUBRIQUES[r].titre]] : [['', 'Actualités']])];
    const body = `  <header class="news-hero">
    <div class="wrap">
      ${fil(crumbs)}
      <p class="kicker">Le journal immobilier ${deLaVille(config)}</p>
      <h1>${h1}${suffixe ? `<span class="h1-page">${esc(suffixe)}</span>` : ''}</h1>
      <p class="news-hero-lead">${r ? `${esc(RUBRIQUES[r].titre)} : nos articles` : "L'actualité qui fait bouger les prix — taux de crédit, réglementation, marché, projets locaux —"} décryptée pour les propriétaires ${aLaVille(config)} et dans les communes voisines, chiffres de ventes réelles à l'appui.</p>
      <p class="news-updated">Dernière publication&nbsp;: <time datetime="${liste[0].publieLe ?? liste[0].date}">${dateLongue(liste[0].date)}</time> · ${liste.length} article${liste.length > 1 ? 's' : ''}</p>
      ${onglets(rubriques, r)}
    </div>
  </header>
  <div class="wrap news-wrap">
${avecUne ? `${une(liste[0], config)}\n` : ''}${lot.length ? `    <h2 class="section-title">${avecUne ? 'Derniers articles' : 'Articles'}</h2>
    <div class="news-grid">
${lot.map((a) => carte(a, config)).join('\n')}
    </div>
` : ''}${pagination(n, total, chemin)}${ctaBande(config)}
  </div>`;
    pages.push({
      path: chemin(n),
      bare: true,
      h1: h1 + suffixe,
      title: `${r ? `${RUBRIQUES[r].titre} ${v.label}` : `Actualités immobilières ${v.label} : prix, crédit, marché`}${suffixe} | ${config.brand.name}`,
      description: r
        ? `${RUBRIQUES[r].titre} à ${v.label} et alentours : l'actualité immobilière décryptée pour les propriétaires, avec les chiffres des ventes réelles.`
        : `Le journal immobilier ${v.label} : taux de crédit, réglementation, marché et projets locaux décryptés chaque jour pour les propriétaires, chiffres des ventes à l'appui.`,
      lastmod: liste[0].date,
      body,
      crumbs,
      jsonld: [{
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: h1 + suffixe,
        url: `${config.siteUrl}/${chemin(n)}`,
        inLanguage: 'fr-FR',
        hasPart: [...(avecUne ? [liste[0]] : []), ...lot].map((a) => ({ '@type': 'NewsArticle', headline: a.titre, url: `${config.siteUrl}/${actualitePath(a)}`, datePublished: a.publieLe ?? a.date })),
      }],
    });
  }
  return pages;
}

/** Ajoute un identifiant aux intertitres et renvoie le sommaire. */
function intertitres(html) {
  const sommaire = [];
  const vus = new Set();
  const out = html.replace(/<h2>(.+?)<\/h2>/g, (m, t) => {
    let id = ancre(t) || 'partie';
    while (vus.has(id)) id = `${id}-bis`;
    vus.add(id);
    sommaire.push([id, t]);
    return `<h2 id="${id}">${t}</h2>`;
  });
  return { html: out, sommaire };
}

function voisins(a, publies) {
  const autres = publies.filter((x) => x.slug !== a.slug);
  const score = (x) => (x.lieu && x.lieu === a.lieu ? 3 : 0) + (rubrique(x) === rubrique(a) ? 2 : 0) + (x.faits ?? []).filter((f) => (a.faits ?? []).includes(f)).length;
  return [...autres].sort((x, y) => score(y) - score(x) || (y.publieLe ?? y.date).localeCompare(x.publieLe ?? x.date)).slice(0, 3);
}

const MARQUE = '<svg width="16" height="21" viewBox="0 0 200 260"><path fill="currentColor" d="M76 44V57H54V79H32V101H12V138C12 182 62 208 100 254C138 208 188 182 188 138V101H168V79H146V57H124V44H108V73H130V95H152V117H172V138C172 164 132 184 100 214C68 184 28 164 28 138V117H48V95H70V73H92V44Z"/></svg>';

function pageArticle(a, { config }, publies) {
  const path = actualitePath(a);
  const r = rubrique(a);
  const { html, sommaire } = intertitres(markdownEnHtml(a.corps, '        '));
  const sources = [...(a.sources ?? []).map((s) => `<li><a href="${esc(s.url)}" rel="noopener nofollow">${esc(s.titre || s.url)}</a></li>`), '<li>Prix immobiliers : Demandes de valeurs foncières (DVF), DGFiP, data.gouv.fr</li>'];
  const crumbs = [['/', 'Accueil'], [`/${INDEX_ACTUALITES}`, 'Actualités'], [`/${pageRubrique(r)}`, RUBRIQUES[r].titre], ['', a.titre]];
  const lies = voisins(a, publies);
  const body = `  <article class="post">
    <header class="post-head wrap">
      ${fil(crumbs)}
      <a class="tag tag--${r}" href="/${pageRubrique(r)}">${esc(RUBRIQUES[r].titre)}</a>
      <h1>${esc(a.titre)}</h1>
      <p class="post-deck">${esc(a.description)}</p>
      <p class="post-byline"><span class="post-avatar" aria-hidden="true">${MARQUE}</span><span>Par la rédaction <strong>${esc(config.brand.name)}</strong></span><span class="sep" aria-hidden="true">·</span><time datetime="${a.publieLe ?? a.date}">${dateLongue(a.date)}</time><span class="sep" aria-hidden="true">·</span><span>${lecture(a)}</span></p>
    </header>
    <div class="wrap post-cover">${couverture(a, config, true)}</div>
    <div class="wrap post-layout">
      <div class="post-body">
${html}
        <div class="post-method">
          <p class="post-method-title">Sources et méthode</p>
          <p>Les prix locaux cités sont des médianes calculées sur les ventes réellement enregistrées par l'administration fiscale&nbsp;: la moitié des ventes se situe au-dessus, l'autre en dessous.</p>
          <ul>${sources.join('')}</ul>
        </div>
      </div>
      <aside class="post-aside">
${sommaire.length >= 2 ? `        <nav class="toc" aria-label="Sommaire"><p class="toc-title">Sommaire</p><ol>${sommaire.map(([id, t]) => `<li><a href="#${id}">${t}</a></li>`).join('')}</ol></nav>\n` : ''}        <div class="aside-cta">
          <p class="aside-cta-title">Votre bien ${aLaVille(config)} vaut combien&nbsp;?</p>
          <p>Fourchette de prix immédiate, d'après les ventes de votre rue et de votre quartier.</p>
          <a class="btn-primary" href="/">Estimer gratuitement</a>
          <p class="aside-cta-note">2 minutes · sans engagement</p>
        </div>
      </aside>
    </div>
${lies.length ? `    <section class="wrap related" aria-labelledby="a-lire">
      <h2 id="a-lire" class="section-title">À lire aussi</h2>
      <div class="news-grid">
${lies.map((x) => carte(x, config)).join('\n')}
      </div>
    </section>
` : ''}  </article>`;
  return {
    path,
    bare: true,
    h1: a.titre,
    title: `${a.titre} | ${config.brand.name}`,
    description: a.description,
    lastmod: a.date,
    body,
    crumbs,
    jsonld: [{
      '@context': 'https://schema.org',
      '@type': 'NewsArticle',
      headline: a.titre,
      description: a.description,
      datePublished: a.publieLe ?? a.date,
      dateModified: a.publieLe ?? a.date,
      articleSection: RUBRIQUES[r].titre,
      ...(a.motCle ? { keywords: a.motCle } : {}),
      wordCount: mots(a),
      inLanguage: 'fr-FR',
      image: `${config.siteUrl}/og.png`,
      mainEntityOfPage: `${config.siteUrl}/${path}`,
      ...(a.sources?.length ? { citation: a.sources.map((s) => s.url) } : {}),
      author: { '@type': 'Organization', name: config.brand.name, url: `${config.siteUrl}/` },
      publisher: { '@type': 'Organization', name: config.brand.name, url: `${config.siteUrl}/`, logo: { '@type': 'ImageObject', url: `${config.siteUrl}/apple-touch-icon.png` } },
    }],
  };
}

function flux({ config }, publies) {
  const items = publies.slice(0, 30).map((a) => `    <item>
      <title>${esc(a.titre)}</title>
      <link>${config.siteUrl}/${actualitePath(a)}</link>
      <guid isPermaLink="true">${config.siteUrl}/${actualitePath(a)}</guid>
      <pubDate>${new Date(a.publieLe ?? `${a.date}T07:00:00Z`).toUTCString()}</pubDate>
      <category>${esc(RUBRIQUES[rubrique(a)].titre)}</category>
      <description>${esc(a.description)}</description>
    </item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Actualités immobilières ${esc(config.ville.label)} | ${esc(config.brand.name)}</title>
    <link>${config.siteUrl}/${INDEX_ACTUALITES}</link>
    <description>Le journal immobilier ${deLaVille(config)} et alentours.</description>
    <language>fr-FR</language>
${items}
  </channel>
</rss>
`;
}

/** Encart « Dernières actualités » de la page d'accueil ('' sans article publié). */
export function encartAccueil(articles, config, n = 3) {
  const publies = publiesTries(articles).slice(0, n);
  if (!publies.length) return '';
  return `
<!-- seo:actualites -->
      <section class="home-news" aria-labelledby="home-news-title">
        <div class="home-news-head">
          <h2 id="home-news-title">Dernières actualités immobilières</h2>
          <a class="home-news-all" href="/${INDEX_ACTUALITES}">Toutes les actualités <span aria-hidden="true">→</span></a>
        </div>
        <div class="news-grid news-grid--home">
${publies.map((a) => carte(a, config)).join('\n')}
        </div>
      </section>
<!-- /seo:actualites -->`;
}

/**
 * @returns {{pages: object[], fichiers: Record<string,string>}} pages HTML
 * (bare: true, le corps contient tout le contenu principal) et fichiers bruts
 * (flux RSS) ; vides si aucun article publié.
 */
export function pagesActualites(ctx, articles) {
  const publies = publiesTries(articles);
  if (!publies.length) return { pages: [], fichiers: {} };
  const rubriques = Object.keys(RUBRIQUES).filter((r) => publies.some((a) => rubrique(a) === r));
  return {
    pages: [
      ...pagesListe(ctx, publies, rubriques, null),
      ...rubriques.flatMap((r) => pagesListe(ctx, publies, rubriques, r)),
      ...publies.map((a) => pageArticle(a, ctx, publies)),
    ],
    fichiers: { [FLUX_ACTUALITES]: flux(ctx, publies) },
  };
}
