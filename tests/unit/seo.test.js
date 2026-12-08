import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import CONFIG from '../../site/config.js';
import { buildSite, communePath, formatPpm } from '../../scripts/seo/build.js';

const stats = JSON.parse(readFileSync(new URL('../../data/seo-stats.json', import.meta.url), 'utf8'));
const quartiers = JSON.parse(readFileSync(new URL('../../data/seo-quartiers.json', import.meta.url), 'utf8'));
const indexHtml = readFileSync(new URL('../../site/index.html', import.meta.url), 'utf8');
const files = buildSite({ config: CONFIG, stats, quartiers, indexHtml });
const SITE = new URL('../../site/', import.meta.url);

const pick = (html, re) => html.match(re)?.[1];

test('une page de prix par commune, au bon chemin', () => {
  for (const c of CONFIG.communes) {
    assert.equal(communePath(c), `prix-immobilier-${c.id}.html`);
    assert.ok(files[communePath(c)], c.id);
  }
});

test('titres, H1, descriptions et canonical uniques', () => {
  const pages = Object.entries(files).filter(([p]) => p.endsWith('.html') && p !== 'index.html');
  for (const tag of [/<title>([^<]+)<\/title>/, /<h1>([^<]+)<\/h1>/, /<meta name="description" content="([^"]+)"/]) {
    const values = pages.map(([, html]) => pick(html, tag));
    assert.ok(values.every(Boolean), String(tag));
    assert.equal(new Set(values).size, values.length, `doublon pour ${tag}`);
  }
  for (const [p, html] of pages) {
    assert.equal(pick(html, /<link rel="canonical" href="([^"]+)"/), `${CONFIG.siteUrl}/${p}`);
  }
});

test('la page d\'une commune affiche le prix utilisé par l\'estimateur', () => {
  const html = files['prix-immobilier-achicourt.html'];
  assert.match(html, /Achicourt/);
  assert.ok(html.includes(formatPpm(CONFIG.prices.achicourt.maison)));
  assert.ok(html.includes('/?commune=achicourt'), 'lien vers l\'estimation pré-remplie');
});

test('commune sans ventes d\'appartements : pas de prix inventé', () => {
  const html = files['prix-immobilier-agny.html'];
  assert.match(html, /Pas assez de ventes d'appartements/);
});

test('commune dont les ventes d\'appartements sont dominées par du neuf : référence du secteur', () => {
  const html = files['prix-immobilier-saint-nicolas.html'];
  const local = stats.communes['62764'].appartement.median_ppm;
  assert.ok(!html.includes(formatPpm(local)), 'le médian biaisé par le neuf n\'est pas publié');
  assert.match(html, /programme neuf/);
});

test('le sitemap liste toutes les pages indexables, robots.txt le déclare', () => {
  const sitemap = files['sitemap.xml'];
  for (const p of Object.keys(files).filter((f) => f.endsWith('.html'))) {
    const loc = p === 'index.html' ? `${CONFIG.siteUrl}/` : `${CONFIG.siteUrl}/${p}`;
    assert.ok(sitemap.includes(`<loc>${loc}</loc>`), p);
  }
  assert.ok(!sitemap.includes('mentions-legales'));
  assert.match(files['robots.txt'], new RegExp(`Sitemap: ${CONFIG.siteUrl}/sitemap.xml`));
  // Données DVF ligne à ligne et suivi : jamais indexés (conditions de réutilisation de DVF).
  assert.match(files['robots.txt'], /^Disallow: \/data\/$/m);
  assert.match(files['robots.txt'], /^Disallow: \/stats\.php$/m);
});

test('tableau des communes : « peu de ventes » plutôt qu\'un prix avec astérisque', () => {
  const table = files['index.html'].match(/<!-- seo:prix -->[\s\S]*?<!-- \/seo:prix -->/)[0];
  assert.match(table, /<span class="muted">peu de ventes<\/span>/);
  assert.ok(!table.includes('*'));
});

test('tous les liens internes mènent à une page existante', () => {
  for (const [p, html] of Object.entries(files)) {
    if (!p.endsWith('.html')) continue;
    for (const [, href] of html.matchAll(/href="(\/[^"#?]*)/g)) {
      const target = href === '/' ? 'index.html' : href.slice(1);
      assert.ok(files[target] || existsSync(new URL(target, SITE)), `${p} → ${href}`);
    }
  }
});

test('l\'accueil liste les prix de toutes les communes', () => {
  const html = files['index.html'];
  for (const c of CONFIG.communes) assert.ok(html.includes(`href="/${communePath(c)}"`), c.id);
});

test('les pages générées sur disque sont à jour (lancer node scripts/build-seo.js)', () => {
  for (const [p, content] of Object.entries(files)) {
    assert.equal(readFileSync(new URL(p, SITE), 'utf8'), content, p);
  }
});

test('un prix local égal par hasard à celui du secteur reste un prix local', () => {
  // Beaurains (136 ventes de maisons) a le même médian que le secteur.
  const row = files['index.html'].match(/prix-immobilier-beaurains\.html">Beaurains<\/a><\/th><td>([^<]+)</)[1];
  assert.equal(row, formatPpm(CONFIG.prices.beaurains.maison));
});

// --- Quartiers d'Arras et rues ------------------------------------------------
const qPath = (q) => `prix-immobilier-arras-${q.id}.html`;

test('une page par quartier d\'Arras, liée depuis la page d\'Arras', () => {
  assert.equal(quartiers.quartiers.length, 13);
  const arras = files['prix-immobilier-arras.html'];
  for (const q of quartiers.quartiers) {
    assert.ok(files[qPath(q)], q.id);
    assert.ok(arras.includes(`href="/${qPath(q)}"`), `lien vers ${q.id}`);
    assert.match(files[qPath(q)], new RegExp(`<h1>[^<]*${q.name}`));
  }
  assert.ok(arras.includes('href="/prix-m2-rues-arras.html"'));
});

test('quartier : médiane publiée à partir de 15 ventes, sinon « pas assez de ventes »', () => {
  const hyper = quartiers.quartiers.find((q) => q.id === 'hyper-centre');
  assert.ok(files[qPath(hyper)].includes(formatPpm(hyper.appartement.median_ppm)));
  const hochettes = quartiers.quartiers.find((q) => q.id === 'les-hochettes');
  assert.ok(hochettes.appartement.n < 15);
  assert.match(files[qPath(hochettes)], /Pas assez de ventes d'appartements/);
});

test('quartier dominé par un programme : médiane biaisée non publiée', () => {
  const q = quartiers.quartiers.find((x) => x.appartement.dominated);
  assert.ok(q, 'au moins un cas dans les données');
  assert.ok(!files[qPath(q)].includes(formatPpm(q.appartement.median_ppm)));
  assert.match(files[qPath(q)], /programme/);
});

test('quartier : plan avec le quartier mis en évidence, autres quartiers cliquables', () => {
  const html = files['prix-immobilier-arras-saint-michel.html'];
  assert.match(html, /<svg class="plan"/);
  assert.match(html, /<path class="on" d="M/);
  assert.match(html, /<a href="\/prix-immobilier-arras-ronville\.html"/);
});

test('page des rues : médianes des rues d\'au moins 10 ventes, triées, sans vente détaillée', () => {
  const html = files['prix-m2-rues-arras.html'];
  for (const t of ['maison', 'appartement']) {
    for (const r of quartiers.rues[t]) {
      assert.ok(r.n >= 10);
      assert.ok(html.includes(r.rue.replace(/'/g, '&#39;')) || html.includes(r.rue), r.rue);
    }
  }
  const first = quartiers.rues.appartement[0];
  assert.ok(html.indexOf(first.rue) < html.indexOf(quartiers.rues.appartement.at(-1).rue));
  assert.ok(!/\b(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre) 20\d\d\b/.test(html.replace(/Mis à jour en [^<]+/, '')));
});

test('l\'accueil mène aux prix par quartier et par rue', () => {
  assert.ok(files['index.html'].includes('href="/prix-m2-rues-arras.html"'));
});
