// Génère les pages de contenu (prix par commune, guides), le sitemap et
// robots.txt à partir de site/config.js et data/seo-stats.json.
// Fonction pure : renvoie { chemin: contenu } ; scripts/build-seo.js écrit les fichiers.

import { articles } from './articles.js';
import { quartierPages, quartiersSection } from './quartiers.js';
import { communeContext } from './communes.js';
import { encartAccueil, pagesActualites } from './actualites.js';
import { aVille, deVille, villePaths } from './ville.js';

export const NBSP = ' ';
const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
export const num = (n) => nf.format(n).replace(/ /g, NBSP);
export const formatPpm = (n) => `${num(n)}${NBSP}€/m²`;
export const formatEur = (n) => `${num(n)}${NBSP}€`;
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/** "2022-12 – 2025-12" → "décembre 2022 à décembre 2025" */
export const frPeriod = (p) => p.replace(/(\d{4})-(\d{2})/g, (_, y, m) => `${MONTHS[Number(m) - 1]} ${y}`).replace(' – ', ' à ');

export const pct = (x) => `${num(Math.abs(Math.round(x * 100)))}${NBSP}%`;
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export const communePath = (c) => `prix-immobilier-${c.id}.html`;

export const MIN_SALES = 15;
const TERRAIN_LABELS = {
  moins_150: 'Moins de 150 m²', '150_400': '150 à 400 m²', '400_800': '400 à 800 m²', plus_800: 'Plus de 800 m²',
};
const TYPE_LABEL = { maison: 'maisons', appartement: 'appartements' };

// Prix publié pour un type dans une commune : celui de l'estimateur, sauf
// quand l'estimateur se rabat sur la référence du secteur (même règles que
// scripts/dvf-prix.py : moins de 15 ventes, ou une rue > 40 % des ventes).
export function priceInfo(c, type, { config, stats }) {
  const s = stats.communes[c.insee]?.[type] ?? { n: 0 };
  const price = config.prices[c.id]?.[type];
  const zone = config.prices._defaut[type];
  if (s.n < MIN_SALES) return { kind: 'rare', n: s.n, zone };
  if (s.dominated) return { kind: 'neuf', n: s.n, zone };
  return { kind: 'local', n: s.n, price, zone, s };
}

function compare(price, zone) {
  const d = price / zone - 1;
  if (Math.abs(d) < 0.03) return 'dans la moyenne du secteur';
  return `${pct(d)} ${d > 0 ? 'au-dessus' : 'en dessous'} de la moyenne du secteur`;
}

// --- Gabarit ---------------------------------------------------------------

export function layout({ config, path, title, description, h1, body, jsonld = [], updated, bare = false, ogType = 'article' }) {
  const url = path === 'index.html' ? `${config.siteUrl}/` : `${config.siteUrl}/${path}`;
  const ld = jsonld.map((o) => `  <script type="application/ld+json">${JSON.stringify(o)}</script>\n`).join('');
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${url}">
  <meta property="og:type" content="${ogType}">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:image" content="${config.siteUrl}/og.png">
  <meta name="theme-color" content="${config.brand.primaryColor}">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="stylesheet" href="/css/style.css?v=15">
${config.pages?.actualites ? `  <link rel="alternate" type="application/rss+xml" title="Actualités immobilières ${esc(config.ville.label)}" href="/actualites.xml">\n` : ''}${ld}</head>
<body>
  <header class="site-header">
    <a class="brand" href="/">
      <svg class="brand-mark" width="23" height="30" viewBox="0 0 200 260" aria-hidden="true"><path fill="#1E3A5F" d="M76 44V57H54V79H32V101H12V138C12 182 62 208 100 254C138 208 188 182 188 138V101H168V79H146V57H124V44H108V73H130V95H152V117H172V138C172 164 132 184 100 214C68 184 28 164 28 138V117H48V95H70V73H92V44Z"/><path fill="#C9A227" d="M100 6L122 30H110L100 19L90 30H78Z"/></svg>
      <span class="brand-name">Estimation <b>${esc(config.ville.label)}</b></span>
    </a>
    <a class="header-cta" href="/">Estimer mon bien</a>
  </header>
${bare ? `  <main class="magazine">\n${body}\n  </main>` : `  <main class="article">
    <nav class="breadcrumb" aria-label="Fil d'Ariane"><a href="/">Accueil</a> › <span>${esc(h1)}</span></nav>
    <h1>${esc(h1)}</h1>
    <p class="updated">Mis à jour en ${esc(updated)}</p>
${body}
  </main>`}
  <footer class="site-footer">
${footerLinks(config)}    <a href="/mentions-legales.html">Mentions légales</a>
    <a href="/confidentialite.html">Confidentialité</a>
  </footer>
</body>
</html>
`;
}

// Liens du pied de page vers les pages de la ville principale (celles qui existent).
function footerLinks(config) {
  const P = villePaths(config.ville);
  const has = config.pages ?? {};
  return [
    `    <a href="/${P.commune}">Prix par commune</a>\n`,
    has.quartiers ? `    <a href="/${P.rues}">Prix par quartier et par rue</a>\n` : '',
    has.tendance ? `    <a href="/${P.evolution}">Évolution des prix</a>\n` : '',
    has.actualites ? '    <a href="/actualites.html">Actualités</a>\n' : '',
  ].join('');
}

export const breadcrumb = (config, path, name) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Accueil', item: `${config.siteUrl}/` },
    { '@type': 'ListItem', position: 2, name, item: `${config.siteUrl}/${path}` },
  ],
});

/** Fil d'Ariane à plusieurs niveaux : [[href, nom], …], le dernier sans href (page courante). */
const filAriane = (config, path, crumbs) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: crumbs.map(([href, name], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${config.siteUrl}${i === crumbs.length - 1 ? `/${path}` : href}` })),
});

export const cta = (c, text) => `    <div class="cta">
      <p><strong>${esc(text)}</strong> Fourchette de prix immédiate selon votre surface, votre terrain et l'état du bien, puis rappel d'un conseiller du secteur si vous le souhaitez.</p>
      <a class="btn-primary" href="/${c ? `?commune=${c.id}` : ''}">Estimer mon bien gratuitement</a>
    </div>`;

// Tableau des communes (accueil et pages de prix).
export function communesTable({ config, stats }, current) {
  const cell = (c, t) => {
    const p = priceInfo(c, t, { config, stats });
    return p.kind === 'local' ? formatPpm(p.price) : '<span class="muted">peu de ventes</span>';
  };
  const rows = config.communes.map((c) => {
    const name = c.id === current ? `<strong>${esc(c.label)}</strong>` : `<a href="/${communePath(c)}">${esc(c.label)}</a>`;
    return `        <tr><th scope="row">${name}</th><td>${cell(c, 'maison')}</td><td>${cell(c, 'appartement')}</td></tr>`;
  }).join('\n');
  return `    <div class="table-wrap">
      <table>
        <thead><tr><th scope="col">Commune</th><th scope="col">Maison</th><th scope="col">Appartement</th></tr></thead>
        <tbody>
${rows}
        </tbody>
      </table>
    </div>
    <p class="small">Prix médian au m², ventes de ${esc(frPeriod(config.priceSource.period))} (base publique DVF). «&nbsp;Peu de ventes&nbsp;»&nbsp;: trop peu de ventes, ou ventes dominées par un programme neuf, pour publier un prix fiable&nbsp;; l'estimation utilise alors la référence du secteur.</p>`;
}

// --- Page commune -------------------------------------------------------------

function typeSection(c, type, ctx) {
  const p = priceInfo(c, type, ctx);
  const label = TYPE_LABEL[type];
  const title = `    <h2>Prix des ${label} à ${esc(c.label)}</h2>`;
  if (p.kind === 'rare') {
    return `${title}
    <p>Pas assez de ${type === 'appartement' ? "ventes d'appartements" : 'ventes de maisons'} à ${esc(c.label)} sur la période (${p.n}) pour publier un prix fiable. L'estimation utilise la référence du secteur ${deVille(ctx.config.ville)}&nbsp;: ${formatPpm(p.zone)}.</p>`;
  }
  if (p.kind === 'neuf') {
    return `${title}
    <p>Les ${p.n} ventes d'${type === 'appartement' ? 'appartements' : 'maisons'} de la période sont dominées par un programme neuf, dont les prix ne reflètent pas le marché de l'ancien. L'estimation utilise donc la référence du secteur ${deVille(ctx.config.ville)}&nbsp;: ${formatPpm(p.zone)}.</p>`;
  }
  const s = p.s;
  const parts = [`${title}
    <p>Sur ${num(p.n)} ventes, le prix médian est de <strong>${formatPpm(p.price)}</strong>, ${compare(p.price, p.zone)} (${formatPpm(p.zone)}). La moitié des ${label} se sont vendues entre ${formatPpm(s.p25_ppm)} et ${formatPpm(s.p75_ppm)}. ${type === 'maison' ? 'Une maison' : 'Un appartement'} typique de ${num(s.median_surface)}${NBSP}m² s'est vendu${type === 'maison' ? 'e' : ''} autour de ${formatEur(s.median_price)}.</p>`];
  if (type === 'maison' && s.terrain && Object.keys(s.terrain).length >= 2) {
    const rows = Object.entries(s.terrain).map(([k, v]) => `        <tr><th scope="row">${TERRAIN_LABELS[k]}</th><td>${formatPpm(v.median_ppm)}</td><td>${formatEur(v.median_price)}</td><td>${num(v.n)}</td></tr>`).join('\n');
    parts.push(`    <p>Le terrain médian vendu avec une maison à ${esc(c.label)} mesure ${num(s.median_land)}${NBSP}m².</p>
    <div class="table-wrap">
      <table>
        <caption>Maisons à ${esc(c.label)} selon la surface du terrain</caption>
        <thead><tr><th scope="col">Terrain</th><th scope="col">Prix médian au m²</th><th scope="col">Prix médian</th><th scope="col">Ventes</th></tr></thead>
        <tbody>
${rows}
        </tbody>
      </table>
    </div>`);
  }
  if (type === 'appartement' && typeof s.share_annexe === 'number') {
    parts.push(`    <p>${pct(s.share_annexe)} des appartements vendus l'ont été avec une cave, un garage ou une place de parking.</p>`);
  }
  const years = Object.entries(s.years ?? {});
  if (years.length === 3 && years.every(([, v]) => v.n >= 30)) {
    const rows = years.map(([y, v]) => `        <tr><th scope="row">${y}</th><td>${formatPpm(v.median_ppm)}</td><td>${num(v.n)}</td></tr>`).join('\n');
    parts.push(`    <div class="table-wrap">
      <table>
        <caption>Évolution du prix médian des ${label} à ${esc(c.label)}</caption>
        <thead><tr><th scope="col">Année</th><th scope="col">Prix médian au m²</th><th scope="col">Ventes</th></tr></thead>
        <tbody>
${rows}
        </tbody>
      </table>
    </div>`);
  }
  return parts.join('\n');
}

function communePage(c, ctx) {
  const { config } = ctx;
  const path = communePath(c);
  const m = priceInfo(c, 'maison', ctx);
  const a = priceInfo(c, 'appartement', ctx);
  const v = config.ville;
  const P = villePaths(v);
  const isVille = c.id === v.id;
  const total = (m.n ?? 0) + (a.n ?? 0);
  const head = [m.kind === 'local' ? `maisons ${formatPpm(m.price)}` : null, a.kind === 'local' ? `appartements ${formatPpm(a.price)}` : null].filter(Boolean).join(', ');
  const h1 = `Prix immobilier à ${c.label} : prix au m² ${isVille ? 'et par quartier' : 'des maisons et appartements'}`;
  const title = `Prix m² ${c.label} (${c.insee.slice(0, 2)}) en ${ctx.annee} : ventes réelles${isVille ? ' et quartiers' : ''} | ${config.brand.name}`;
  const description = `Prix au m² à ${c.label}${head ? ` : ${head}` : ''}. Médianes calculées sur ${num(total)} ventes réelles (DVF), terrain, évolution et estimation gratuite.`;
  const k = config.coefficients;
  const body = [
    `    <p class="lead">Prix calculés sur les ventes réellement enregistrées à ${esc(c.label)} de ${esc(frPeriod(config.priceSource.period))} (base publique DVF, dernières données publiées), et non sur des prix d'annonces.</p>`,
    `    <div class="kpis">
      <div class="kpi"><span class="kpi-label">Maison</span><span class="kpi-value">${m.kind === 'local' ? formatPpm(m.price) : '—'}</span></div>
      <div class="kpi"><span class="kpi-label">Appartement</span><span class="kpi-value">${a.kind === 'local' ? formatPpm(a.price) : '—'}</span></div>
    </div>`,
    isVille ? '' : communeContext(ctx, c).portrait,
    typeSection(c, 'maison', ctx),
    cta(c, `Votre bien à ${c.label} vaut-il plus ou moins que la médiane ?`),
    typeSection(c, 'appartement', ctx),
    isVille && ctx.quartiers ? quartiersSection(ctx) : '',
    `    <h2>Ce qui fait varier le prix d'un bien à ${esc(c.label)}</h2>
    <p>À quartier égal, les ventes du secteur montrent que le prix au m² baisse avec la surface (une maison de plus de 160${NBSP}m² se vend environ ${pct(1 - k.surface.maison.at(-1).coef)} moins cher au m² que la moyenne) et monte avec le terrain (jusqu'à ${pct(k.maison.terrain.plus_1500 - 1)} au-delà de 1${NBSP}500${NBSP}m²). La mitoyenneté, l'étiquette énergie et l'état comptent aussi&nbsp;: voir <a href="/maison-mitoyenne-prix.html">l'impact de la mitoyenneté sur le prix</a> et <a href="/${P.dpe}">la décote d'une maison classée F ou G</a>.</p>`,
    isVille && ctx.tendance ? `    <p>Comment ces prix ont-ils évolué depuis ${ctx.tendance.years[0]}&nbsp;? <a href="/${P.evolution}">Évolution des prix ${aVille(v)}, année par année</a>.</p>` : '',
    isVille ? '' : communeContext(ctx, c).vivre,
    isVille ? '' : communeContext(ctx, c).voisines,
    `    <h2>${isVille ? `Prix dans les communes autour ${deVille(v)}` : 'Prix dans les autres communes du secteur'}</h2>`,
    communesTable(ctx, c.id),
    `    <h2>D'où viennent ces chiffres&nbsp;?</h2>
    <p>Base DVF (Demandes de valeurs foncières), publiée par l'administration fiscale sous Licence Ouverte. Seules les ventes d'une maison ou d'un appartement seul sont retenues&nbsp;; les 5${NBSP}% de prix au m² les plus bas et les plus hauts sont écartés. En dessous de ${MIN_SALES} ventes, aucun prix local n'est publié. Ces médianes décrivent le marché&nbsp;: la valeur d'un bien précis dépend de sa rue, de son état et de ses prestations. <a href="/estimation-immobiliere-deroulement.html">Comment se passe une estimation&nbsp;?</a></p>`,
    cta(c, `Estimez votre bien à ${c.label}.`),
  ].filter(Boolean).join('\n');
  const jsonld = [breadcrumb(config, path, h1)];
  return [path, layout({ config, path, title, description, h1, body, jsonld, updated: ctx.updated })];
}

// Preuve sociale de l'accueil : uniquement des faits vérifiables (nombre de ventes analysées).
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const moisAnnee = (ym) => { const [y, m] = ym.split('-'); return `${MOIS[Number(m) - 1]} ${y}`; };
function proof({ config, stats }) {
  const total = Object.values(stats.communes).reduce((s, c) => s + (c.maison?.n ?? 0) + (c.appartement?.n ?? 0), 0);
  const [a, b] = config.priceSource.period.match(/\d{4}-\d{2}/g);
  return `<strong>${num(total)} ventes réelles</strong> analysées ${aVille(config.ville)} et alentours, de ${moisAnnee(a)} à ${moisAnnee(b)}`;
}

// --- Assemblage --------------------------------------------------------------

function sitemap(config, paths, updated, lastmod = {}) {
  // Les pages d'actualités portent leur propre date ; l'accueil et l'index suivent la dernière publication.
  const plusRecent = Object.values(lastmod).sort().at(-1);
  const date = (p) => lastmod[p] ?? (p === 'index.html' && plusRecent > updated ? plusRecent : updated);
  const urls = paths.map((p) => `  <url><loc>${p === 'index.html' ? `${config.siteUrl}/` : `${config.siteUrl}/${p}`}</loc><lastmod>${date(p)}</lastmod></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

/**
 * @param {{config:object, stats:object, indexHtml:string}} input
 * @returns {Record<string,string>} chemin (relatif à site/) → contenu
 */
export function buildSite({ config: baseConfig, stats, quartiers = null, tendance = null, contexte = null, actualites = [], indexHtml }) {
  // Pages facultatives : quartiers (zones IRIS), évolution (données annuelles),
  // actualités (articles publiés par agents/redacteur.js).
  const actus = pagesActualites({ config: baseConfig, stats }, actualites);
  const config = { ...baseConfig, pages: { quartiers: Boolean(quartiers), tendance: Boolean(tendance), actualites: actus.pages.length > 0 } };
  const [y0, y1] = config.priceSource.period.match(/\d{4}/g);
  const years = `${Number(y0) + (config.priceSource.period.includes('-12 ') ? 1 : 0)}-${y1}`;
  const annee = config.contentUpdated.iso.slice(0, 4);
  const ctx = { config, stats, quartiers, tendance, contexte, years, annee, updated: config.contentUpdated.label };
  const files = {};
  for (const c of config.communes) {
    const [p, html] = communePage(c, ctx);
    files[p] = html;
  }
  if (quartiers) Object.assign(files, quartierPages(ctx));
  for (const a of articles(ctx)) {
    files[a.path] = layout({ config, updated: ctx.updated, jsonld: [breadcrumb(config, a.path, a.h1)], ...a });
  }
  const lastmod = {};
  for (const a of pagesActualites({ config, stats }, actualites).pages) {
    files[a.path] = layout({ config, ...a, jsonld: [filAriane(config, a.path, a.crumbs), ...a.jsonld] });
    lastmod[a.path] = a.lastmod;
  }
  Object.assign(files, actus.fichiers);
  const marker = /(<!-- seo:prix -->\n)[\s\S]*?(\s*<!-- \/seo:prix -->)/;
  if (!marker.test(indexHtml)) throw new Error('Marqueur <!-- seo:prix --> absent de index.html');
  const proofMarker = /(<!-- seo:preuve -->)[\s\S]*?(<!-- \/seo:preuve -->)/;
  if (!proofMarker.test(indexHtml)) throw new Error('Marqueur <!-- seo:preuve --> absent de index.html');
  files['index.html'] = indexHtml
    .replace(marker, (_, open, close) => `${open}${communesTable(ctx)}${close}`)
    .replace(proofMarker, (_, open, close) => `${open}${proof(ctx)}${close}`);
  // Accueil : les derniers articles avant la FAQ, et le lien en pied de page
  // (retirés puis remis, pour pouvoir reconstruire à partir d'une page déjà générée).
  files['index.html'] = files['index.html']
    .replace(/\n<!-- seo:actualites -->[\s\S]*?<!-- \/seo:actualites -->/, '')
    .replace(/\n {4}<a href="\/actualites\.html">Actualités<\/a>(?=\n {4}<a href="\/mentions-legales)/, '');
  if (actus.pages.length) {
    files['index.html'] = files['index.html']
      .replace(/\n(\s*<h2>Questions fréquentes<\/h2>)/, (_, faq) => `${encartAccueil(actualites, config)}\n${faq}`)
      .replace(/(<footer class="site-footer">\n)/, '$1    <a href="/actualites.html">Actualités</a>\n');
  }
  files['sitemap.xml'] = sitemap(config, ['index.html', ...Object.keys(files).filter((p) => p.endsWith('.html') && p !== 'index.html')], config.contentUpdated.iso, lastmod);
  files['robots.txt'] = `User-agent: *\nAllow: /\nDisallow: /data/\nDisallow: /stats.php\n\nSitemap: ${config.siteUrl}/sitemap.xml\n`;
  return files;
}
