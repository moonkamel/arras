// Pages « Prix immobilier quartier … » (Arras) et « Prix au m² par rue à Arras ».
// Données : data/seo-quartiers.json (scripts/dvf-quartiers.py). Uniquement des
// médianes : jamais de vente une à une sur une page indexée (règles DVF).

import {
  NBSP, MIN_SALES, num, pct, esc, formatPpm, formatEur, layout, cta, frPeriod,
} from './build.js';

export const quartierPath = (q) => `prix-immobilier-arras-${q.id}.html`;
export const RUES_PATH = 'prix-m2-rues-arras.html';
const LABEL = { maison: 'maisons', appartement: 'appartements' };
const ONE = { maison: 'Une maison', appartement: 'Un appartement' };

const arrasPrice = (ctx, type) => ctx.config.prices.arras[type];

// Prix publié pour un type dans un quartier (mêmes règles que les communes).
function info(q, type) {
  const s = q[type] ?? { n: 0 };
  if (s.n < MIN_SALES) return { kind: 'rare', n: s.n };
  if (s.dominated) return { kind: 'neuf', n: s.n };
  return { kind: 'local', n: s.n, price: s.median_ppm, s };
}

function vsArras(price, ref) {
  const d = price / ref - 1;
  if (Math.abs(d) < 0.03) return `dans la médiane d'Arras (${formatPpm(ref)})`;
  return `${pct(d)} ${d > 0 ? 'au-dessus' : 'en dessous'} de la médiane d'Arras (${formatPpm(ref)})`;
}

const cell = (q, type) => {
  const p = info(q, type);
  return p.kind === 'local' ? formatPpm(p.price) : '<span class="muted">peu de ventes</span>';
};

/** Tableau de tous les quartiers (quartier courant en gras). */
function quartiersTable(ctx, current) {
  const rows = ctx.quartiers.quartiers.map((q) => {
    const name = q.id === current ? `<strong>${esc(q.name)}</strong>` : `<a href="/${quartierPath(q)}">${esc(q.name)}</a>`;
    return `        <tr><th scope="row">${name}</th><td>${cell(q, 'maison')}</td><td>${cell(q, 'appartement')}</td><td>${num(q.n)}</td></tr>`;
  }).join('\n');
  return `    <div class="table-wrap">
      <table>
        <thead><tr><th scope="col">Quartier</th><th scope="col">Maison</th><th scope="col">Appartement</th><th scope="col">Ventes</th></tr></thead>
        <tbody>
${rows}
        </tbody>
      </table>
    </div>
    <p class="small">Prix médian au m², ventes de ${esc(period(ctx))} (base publique DVF). Quartiers&nbsp;: zones IRIS de l'INSEE. «&nbsp;Peu de ventes&nbsp;»&nbsp;: moins de ${MIN_SALES} ventes, ou ventes dominées par un même programme.</p>`;
}

const period = (ctx) => frPeriod(ctx.quartiers.period);
/** « quartier Saint-Michel », mais « Quartier Universitaire » (pas de mot en double). */
const inQ = (name) => (/^quartier\b/i.test(name) ? name : `quartier ${name}`);
const capFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Plan des quartiers : le quartier courant en couleur, les autres mènent à leur page. */
function plan(ctx, current) {
  const { width, height, paths } = ctx.quartiers.map;
  const byId = Object.fromEntries(ctx.quartiers.quartiers.map((q) => [q.id, q]));
  const shapes = Object.entries(paths).map(([id, d]) => {
    const q = byId[id];
    const title = `<title>${esc(q?.name ?? id)}</title>`;
    if (id === current) return `<path class="on" d="${d}">${title}</path>`;
    return q ? `<a href="/${quartierPath(q)}" aria-label="${esc(`Prix immobilier ${q.name}`)}"><path d="${d}">${title}</path></a>` : `<path d="${d}">${title}</path>`;
  }).join('');
  const name = current ? byId[current].name : null;
  return `    <figure class="plan-wrap">
      <svg class="plan" viewBox="0 0 ${width} ${height}" role="group" aria-label="${esc(name ? `Plan des quartiers d'Arras, ${name} en couleur` : 'Plan des quartiers d\'Arras')}">${shapes}</svg>
      <figcaption class="small">${name ? `${esc(name)} en couleur. ` : ''}Touchez un quartier pour voir ses prix. Contours&nbsp;: IGN / INSEE (zones IRIS).</figcaption>
    </figure>`;
}

function typeSection(ctx, q, type) {
  const p = info(q, type);
  const label = LABEL[type];
  const ref = arrasPrice(ctx, type);
  const title = `    <h2>Prix des ${label} dans le ${esc(inQ(q.name))}</h2>`;
  if (p.kind === 'rare') {
    return `${title}
    <p>Pas assez de ventes d'${label} dans le quartier sur la période (${p.n}) pour publier un prix fiable. Repère&nbsp;: la médiane d'Arras est de ${formatPpm(ref)}.</p>`;
  }
  if (p.kind === 'neuf') {
    return `${title}
    <p>Les ${num(p.n)} ventes d'${label} de la période sont dominées par un même programme (une seule adresse concentre une grande partie des ventes)&nbsp;: leur médiane ne reflète pas le marché du quartier et n'est pas publiée. Repère&nbsp;: la médiane d'Arras est de ${formatPpm(ref)}.</p>`;
  }
  const { s } = p;
  const parts = [`${title}
    <p>Sur ${num(p.n)} ventes, le prix médian est de <strong>${formatPpm(p.price)}</strong>, ${vsArras(p.price, ref)}. La moitié des ${label} se sont vendu${type === 'maison' ? 'e' : ''}s entre ${formatPpm(s.p25_ppm)} et ${formatPpm(s.p75_ppm)}. ${ONE[type]} typique de ${num(s.median_surface)}${NBSP}m² s'est vendu${type === 'maison' ? 'e' : ''} autour de ${formatEur(s.median_price)}.</p>`];
  if (type === 'maison' && s.median_land) {
    parts.push(`    <p>Le terrain médian vendu avec une maison du quartier mesure ${num(s.median_land)}${NBSP}m².</p>`);
  }
  if (type === 'appartement' && typeof s.share_annexe === 'number') {
    parts.push(`    <p>${pct(s.share_annexe)} des appartements vendus l'ont été avec une cave, un garage ou une place de parking.</p>`);
  }
  const years = Object.entries(s.years ?? {});
  if (years.length >= 2) {
    const rows = years.map(([y, v]) => `        <tr><th scope="row">${y}</th><td>${formatPpm(v.median_ppm)}</td><td>${num(v.n)}</td></tr>`).join('\n');
    parts.push(`    <div class="table-wrap">
      <table>
        <caption>Prix médian des ${label} par année (années d'au moins 30 ventes)</caption>
        <thead><tr><th scope="col">Année</th><th scope="col">Prix médian au m²</th><th scope="col">Ventes</th></tr></thead>
        <tbody>
${rows}
        </tbody>
      </table>
    </div>`);
  }
  return parts.join('\n');
}

const arras = (ctx) => ctx.config.communes.find((c) => c.id === 'arras');

function quartierPage(ctx, q) {
  const { config } = ctx;
  const path = quartierPath(q);
  const m = info(q, 'maison');
  const a = info(q, 'appartement');
  const head = [m.kind === 'local' ? `maisons ${formatPpm(m.price)}` : null, a.kind === 'local' ? `appartements ${formatPpm(a.price)}` : null].filter(Boolean).join(', ');
  const h1 = `Prix immobilier ${inQ(q.name)} à Arras`;
  const title = `${capFirst(inQ(q.name))}, Arras : prix au m² ${ctx.years}`;
  const description = `${capFirst(inQ(q.name))} à Arras${head ? ` : ${head}` : ''}. Médianes de ${num(q.n)} ventes réelles (DVF). Estimez votre bien gratuitement.`;
  const streets = q.streets.length
    ? `    <h2>Rues du quartier où il s'est le plus vendu</h2>
    <ul class="streets">
${q.streets.map((r) => `      <li>${esc(r.rue)} <span class="muted">(${num(r.n)} vente${r.n > 1 ? 's' : ''})</span></li>`).join('\n')}
    </ul>
    <p>Prix au m² des rues les plus actives d'Arras&nbsp;: <a href="/${RUES_PATH}">prix par rue</a>.</p>`
    : '';
  const body = [
    `    <p class="lead">Prix calculés sur les ${num(q.n)} ventes de maisons et d'appartements réellement enregistrées dans le ${esc(inQ(q.name))} de ${esc(period(ctx))} (base publique DVF), et non sur des prix d'annonces.</p>`,
    `    <div class="kpis">
      <div class="kpi"><span class="kpi-label">Maison</span><span class="kpi-value">${m.kind === 'local' ? formatPpm(m.price) : '—'}</span></div>
      <div class="kpi"><span class="kpi-label">Appartement</span><span class="kpi-value">${a.kind === 'local' ? formatPpm(a.price) : '—'}</span></div>
    </div>`,
    plan(ctx, q.id),
    typeSection(ctx, q, 'maison'),
    cta(arras(ctx), `Votre bien dans le ${inQ(q.name)} vaut-il plus ou moins que la médiane ?`),
    typeSection(ctx, q, 'appartement'),
    streets,
    `    <h2>Prix dans les autres quartiers d'Arras</h2>`,
    quartiersTable(ctx, q.id),
    `    <h2>D'où viennent ces chiffres&nbsp;?</h2>
    <p>Base DVF (Demandes de valeurs foncières), publiée par l'administration fiscale sous Licence Ouverte&nbsp;; quartiers selon les zones IRIS de l'INSEE. Seules les ventes d'une maison ou d'un appartement seul sont retenues&nbsp;; les 5${NBSP}% de prix au m² les plus bas et les plus hauts sont écartés. En dessous de ${MIN_SALES} ventes, aucun prix n'est publié. Une médiane décrit le marché du quartier&nbsp;: la valeur d'un bien précis dépend de sa rue, de son état et de ses prestations. Voir aussi <a href="/prix-immobilier-arras.html">les prix à Arras et dans les communes voisines</a>.</p>`,
    cta(arras(ctx), `Estimez votre bien dans le ${inQ(q.name)}.`),
  ].filter(Boolean).join('\n');
  return [path, layout({ config, path, title, description, h1, body, jsonld: [crumbs(config, path, h1)], updated: ctx.updated })];
}

const crumbs = (config, path, name) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Accueil', item: `${config.siteUrl}/` },
    { '@type': 'ListItem', position: 2, name: 'Prix immobilier à Arras', item: `${config.siteUrl}/prix-immobilier-arras.html` },
    { '@type': 'ListItem', position: 3, name, item: `${config.siteUrl}/${path}` },
  ],
});

function streetsTable(ctx, type) {
  const byName = Object.fromEntries(ctx.quartiers.quartiers.map((q) => [q.name, q]));
  const rows = ctx.quartiers.rues[type].map((r) => {
    const q = byName[r.quartier];
    const quartier = q ? `<a href="/${quartierPath(q)}">${esc(q.name)}</a>` : '—';
    return `        <tr><th scope="row">${esc(r.rue)}</th><td>${quartier}</td><td>${formatPpm(r.median_ppm)}<small>${num(r.n)} ventes</small></td></tr>`;
  }).join('\n');
  return `    <div class="table-wrap">
      <table>
        <thead><tr><th scope="col">Rue</th><th scope="col">Quartier</th><th scope="col">Prix médian au m²</th></tr></thead>
        <tbody>
${rows}
        </tbody>
      </table>
    </div>`;
}

function ruesPage(ctx) {
  const { config } = ctx;
  const path = RUES_PATH;
  const { rues } = ctx.quartiers;
  const top = rues.appartement[0];
  const h1 = 'Prix au m² par rue et par quartier à Arras';
  const title = `Prix au m² par rue et par quartier à Arras (${ctx.years})`;
  const description = `Prix au m² des ${ctx.quartiers.quartiers.length} quartiers d'Arras et des rues les plus vendues, d'après les ventes réelles (DVF). Plan interactif et estimation gratuite.`;
  const body = [
    `    <p class="lead">Le prix au m² varie nettement d'une rue à l'autre à Arras. Voici les médianes calculées sur les ventes réellement enregistrées de ${esc(period(ctx))} (base publique DVF), pour chaque quartier et pour les rues qui comptent au moins 10 ventes.</p>`,
    plan(ctx, null),
    `    <h2>Prix par quartier</h2>`,
    quartiersTable(ctx, null),
    cta(arras(ctx), 'Et votre rue ? L\'estimation part des ventes à moins de 500 m de chez vous.'),
    `    <h2>Appartements&nbsp;: prix au m² par rue</h2>
    <p>${rues.appartement.length} rues comptent au moins 10 ventes d'appartements. La plus chère au m², ${esc(top.rue)}, affiche une médiane de ${formatPpm(top.median_ppm)}, contre ${formatPpm(arrasPrice(ctx, 'appartement'))} pour l'ensemble d'Arras.</p>`,
    streetsTable(ctx, 'appartement'),
    `    <h2>Maisons&nbsp;: prix au m² par rue</h2>
    <p>Les ventes de maisons sont plus dispersées&nbsp;: ${rues.maison.length} rues seulement comptent au moins 10 ventes. Médiane d'Arras&nbsp;: ${formatPpm(arrasPrice(ctx, 'maison'))}.</p>`,
    streetsTable(ctx, 'maison'),
    `    <h2>Comment lire ces chiffres&nbsp;?</h2>
    <p>Une médiane calculée sur 10 à 20 ventes reste sensible à la composition des ventes&nbsp;: quelques grands logements ou un immeuble vendu en partie suffisent à la déplacer de 10${NBSP}% ou plus. Ces prix donnent un ordre de grandeur, pas la valeur d'un bien précis, qui dépend de sa surface, de son état, de son étage ou de son terrain. Rues absentes&nbsp;: moins de 10 ventes sur la période.</p>
    <p>Source&nbsp;: base DVF (Demandes de valeurs foncières), Licence Ouverte. Ventes d'une maison ou d'un appartement seul&nbsp;; 5${NBSP}% de prix au m² extrêmes écartés.</p>`,
    cta(arras(ctx), 'Estimez votre bien à Arras en 2 minutes.'),
  ].join('\n');
  return [path, layout({ config, path, title, description, h1, body, jsonld: [crumbs(config, path, h1)], updated: ctx.updated })];
}

/** Section « Prix par quartier » de la page d'Arras. */
export function quartiersSection(ctx) {
  return `    <h2>Prix par quartier à Arras</h2>
    <p>Le prix médian varie d'un quartier à l'autre. Détail par quartier, et par rue pour les rues les plus actives&nbsp;: <a href="/${RUES_PATH}">prix au m² par rue à Arras</a>.</p>
${quartiersTable(ctx, null)}`;
}

/** @returns {Record<string,string>} */
export function quartierPages(ctx) {
  const files = {};
  for (const q of ctx.quartiers.quartiers) {
    const [p, html] = quartierPage(ctx, q);
    files[p] = html;
  }
  const [p, html] = ruesPage(ctx);
  files[p] = html;
  return files;
}
