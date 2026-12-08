import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import CONFIG from '../../site/config.js';
import { buildSite, communePath, formatPpm } from '../../scripts/seo/build.js';

const stats = JSON.parse(readFileSync(new URL('../../data/seo-stats.json', import.meta.url), 'utf8'));
const indexHtml = readFileSync(new URL('../../site/index.html', import.meta.url), 'utf8');
const files = buildSite({ config: CONFIG, stats, indexHtml });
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
