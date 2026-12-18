import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import CONFIG from '../../site/config.js';
import { buildSite, communePath, formatPpm } from '../../scripts/seo/build.js';

const stats = JSON.parse(readFileSync(new URL('../../villes/arras/data/seo-stats.json', import.meta.url), 'utf8'));
const quartiers = JSON.parse(readFileSync(new URL('../../villes/arras/data/seo-quartiers.json', import.meta.url), 'utf8'));
const indexHtml = readFileSync(new URL('../../site/index.html', import.meta.url), 'utf8');
const tendance = JSON.parse(readFileSync(new URL('../../villes/arras/data/seo-tendance.json', import.meta.url), 'utf8'));
const contexte = JSON.parse(readFileSync(new URL('../../villes/arras/data/seo-contexte.json', import.meta.url), 'utf8'));
// Articles publiés par le rédacteur (agents/redacteur.js), comme dans scripts/build-ville.js.
const ART = new URL('../../villes/arras/articles/', import.meta.url);
const actualites = existsSync(ART) ? readdirSync(ART).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(new URL(f, ART), 'utf8'))) : [];
const files = buildSite({ config: CONFIG, stats, quartiers, tendance, contexte, actualites, indexHtml });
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
  assert.ok(!/\b(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre) 20\d\d\b/.test(html.replace(/Mis à jour en [^<]+/, '').replace(/de \S+ 20\d\d à \S+ 20\d\d/g, '')));
});

test('l\'accueil mène aux prix par quartier et par rue', () => {
  assert.ok(files['index.html'].includes('href="/prix-m2-rues-arras.html"'));
});

// --- Articles : tendance, DPE, étapes de la vente -----------------------------
const buildWith = (t) => buildSite({ config: CONFIG, stats, quartiers, tendance: t, indexHtml });

test('article tendance : médianes annuelles tirées des données, sans prédiction', () => {
  const html = files['evolution-prix-immobilier-arras.html'];
  assert.ok(html, 'page générée');
  for (const t of ['maison', 'appartement']) {
    for (const r of tendance.ville[t]) assert.ok(html.includes(formatPpm(r.median_ppm)), `${t} ${r.year}`);
  }
  assert.match(html, /<h1>[^<]*2027/);
  assert.match(html, /personne ne peut/i);
  assert.ok(!/(vont|devraient) (remonter|baisser|augmenter)\b(?![^<]*\?)/.test(html), 'aucune prédiction affirmée');
  assert.ok(files['prix-immobilier-arras.html'].includes('href="/evolution-prix-immobilier-arras.html"'));
});

test('article tendance : le texte suit les chiffres (hausse, baisse ou stabilité)', () => {
  const t = structuredClone(tendance);
  t.ville.maison = [{ year: 2021, n: 100, median_ppm: 2000 }, { year: 2022, n: 100, median_ppm: 1600 }];
  const html = buildWith(t)['evolution-prix-immobilier-arras.html'];
  assert.match(html, /baisse de 20/);
});

test('sans données de tendance : pas de page tendance', () => {
  assert.equal(buildWith(null)['evolution-prix-immobilier-arras.html'], undefined);
});

test('article DPE F/G : décotes de l\'estimateur issues de la config, source notaires citée', () => {
  const html = files['vendre-maison-dpe-f-g-arras.html'];
  assert.ok(html);
  const d = CONFIG.coefficients.dpe;
  assert.ok(html.includes(`−${Math.round((1 - d.maison.g) * 100)}`), 'décote G maison de l\'estimateur');
  assert.ok(html.includes(`−${Math.round((1 - d.maison.f) * 100)}`), 'décote F maison de l\'estimateur');
  assert.match(html, /notaires\.fr/);
  assert.match(html, /audit énergétique/i);
});

test('article étapes de la vente : délai de rétractation légal de 10 jours', () => {
  const html = files['vendre-maison-arras-etapes-delais.html'];
  assert.ok(html);
  assert.match(html, /10(&nbsp;| | )jours/);
  assert.match(html, /préemption/);
});

test('preuve sociale de l\'accueil : nombre réel de ventes analysées, calculé depuis les données', () => {
  const total = Object.values(stats.communes).reduce((s, c) => s + c.maison.n + c.appartement.n, 0);
  const block = files['index.html'].match(/<!-- seo:preuve -->([\s\S]*?)<!-- \/seo:preuve -->/)[1];
  assert.ok(block.replace(/\s/g, '').includes(String(total)), `total ${total}`);
  assert.match(block, /ventes réelles/);
  assert.ok(!/avis|étoile|propriétaires nous/i.test(block), 'pas de faux avis');
});

test('accessibilité : plan des quartiers en groupe de liens nommés, pas de landmarks en double', () => {
  for (const [path, html] of Object.entries(files)) {
    if (!path.endsWith('.html')) continue;
    assert.doesNotMatch(html, /<svg class="plan"[^>]*role="img"/, `${path} : plan déclaré comme image`);
    for (const a of html.match(/<svg class="plan"[\s\S]*?<\/svg>/)?.[0].match(/<a [^>]*>/g) ?? []) {
      assert.match(a, /aria-label="[^"]+"/, `${path} : lien du plan sans nom`);
    }
    assert.ok((html.match(/<aside\b/g) ?? []).length <= 1, `${path} : plusieurs <aside>`);
  }
});

test('SEO quartiers : titres courts sur « quartier X Arras », descriptions sous 160 caractères', () => {
  const pages = Object.entries(files).filter(([p]) => /^prix-immobilier-arras-.+\.html$|^prix-m2-rues-arras\.html$/.test(p));
  assert.ok(pages.length >= 14);
  for (const [p, html] of pages) {
    const title = pick(html, /<title>([^<]*)<\/title>/).replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'");
    const desc = pick(html, /<meta name="description" content="([^"]*)"/).replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'");
    assert.ok(title.length <= 62, `${p} : titre de ${title.length} caractères`);
    assert.ok(desc.length <= 158, `${p} : description de ${desc.length} caractères`);
    if (p !== 'prix-m2-rues-arras.html') assert.match(title, /^Quartier .+, Arras : prix au m²/, p);
  }
});

test('SEO quartiers : pas de « quartier Quartier », dates en toutes lettres, accord correct', () => {
  for (const [p, html] of Object.entries(files)) {
    if (!p.endsWith('.html')) continue;
    assert.doesNotMatch(html, /quartier Quartier/i, p);
    // Texte visible seulement (les attributs datetime="AAAA-MM-JJ" sont voulus).
    assert.doesNotMatch(html.replace(/<script[\s\S]*?<\/script>|<head>[\s\S]*?<\/head>/g, '').replace(/<[^>]+>/g, ' '), /\b20\d\d-(0[1-9]|1[0-2])\b/, `${p} : date au format AAAA-MM`);
    assert.doesNotMatch(html, /maisons se sont vendus/, p);
  }
  assert.match(files['prix-immobilier-arras-saint-michel.html'], /de décembre 2022 à décembre 2025/);
  assert.match(files['prix-immobilier-arras.html'], /<h1[^>]*>Prix immobilier à Arras : prix au m² et par quartier<\/h1>/);
});

const CHOISIR = 'quel-quartier-choisir-arras.html';
const strip = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&nbsp;| /g, ' ').replace(/\s+/g, ' ');

test('page « quel quartier choisir » : titre et description courts, liée depuis les pages de prix', () => {
  const html = files[CHOISIR];
  assert.ok(html, 'page générée');
  const title = pick(html, /<title>([^<]+)<\/title>/);
  const desc = pick(html, /<meta name="description" content="([^"]+)"/);
  assert.match(title, /^Quel quartier choisir à Arras/);
  assert.ok(title.length <= 62, title);
  assert.ok(desc.length <= 158, desc);
  for (const p of ['prix-immobilier-arras.html', 'prix-m2-rues-arras.html', 'prix-immobilier-arras-vauban.html']) {
    assert.ok(files[p].includes(`href="/${CHOISIR}"`), p);
  }
  assert.ok(files['sitemap.xml'].includes(`/${CHOISIR}`));
  for (const q of quartiers.quartiers) assert.ok(html.includes(`href="/prix-immobilier-arras-${q.id}.html"`), q.id);
});

test('page « quel quartier choisir » : classements calculés depuis les ventes, médianes biaisées exclues', () => {
  const text = strip(files[CHOISIR]);
  const local = (t) => quartiers.quartiers.filter((q) => q[t].n >= 15 && !q[t].dominated);
  // Budget maison : les 3 prix de vente médians les plus bas, dans l'ordre.
  const cheap = local('maison').sort((a, b) => a.maison.median_price - b.maison.median_price).slice(0, 3);
  const budget = text.slice(text.indexOf('petit budget'));
  let at = 0;
  for (const q of cheap) {
    const i = budget.indexOf(q.name);
    assert.ok(i > at - 1, `${q.name} dans l'ordre`);
    at = i;
  }
  // Grand terrain : le quartier au terrain médian le plus grand est cité.
  const land = local('maison').sort((a, b) => b.maison.median_land - a.maison.median_land)[0];
  assert.ok(text.slice(text.indexOf('jardin')).includes(land.name));
  // Faubourg d'Amiens : appartements dominés par un programme, prix 850 €/m² jamais publié.
  assert.ok(!text.includes('850 €/m²'));
  // Honnêteté : pas de « meilleur quartier », limites rappelées.
  assert.ok(!/meilleur quartier/i.test(text.replace(/Quel est le meilleur quartier/g, '')));
  assert.match(text, /écoles|transports/);
});

const qPage = (id) => files[`prix-immobilier-arras-${id}.html`];

test('contenu propre : équipements IGN du quartier listés, source citée', () => {
  for (const q of quartiers.quartiers) {
    const html = qPage(q.id);
    for (const names of Object.values(contexte.quartiers[q.id].equipements)) {
      for (const raw of names) {
        const n = raw.charAt(0).toUpperCase() + raw.slice(1);
        assert.ok(html.includes(n.replace(/'/g, '&#39;')) || html.includes(n), `${q.id} : ${n}`);
      }
    }
    assert.match(html, /IGN/);
  }
  assert.ok(qPage('saint-sauveur').includes('Gare d&#39;Arras') || qPage('saint-sauveur').includes("Gare d'Arras"));
});

test('contenu propre : quartiers voisins liés avec leurs prix', () => {
  for (const q of quartiers.quartiers) {
    const html = qPage(q.id);
    const at = html.indexOf('Quartiers voisins');
    assert.ok(at > 0, q.id);
    for (const v of contexte.quartiers[q.id].voisins) assert.ok(html.indexOf(`href="/prix-immobilier-arras-${v}.html"`, at) > 0, `${q.id} → ${v}`);
  }
});

test('contenu propre : portrait chiffré avec le rang du quartier', () => {
  const text = (id) => strip(qPage(id));
  assert.match(text('saint-michel'), /appartements[^.]*le plus cher des \d+ quartiers/);
  assert.match(text('blancs-monts-baudimont'), /maisons[^.]*le moins cher des \d+ quartiers/);
  assert.match(text('hyper-centre'), /plus de ventes|le plus actif/);
  // Sans données de contexte, les pages se construisent quand même.
  const bare = buildSite({ config: CONFIG, stats, quartiers, tendance, indexHtml });
  assert.ok(bare['prix-immobilier-arras-vauban.html'].includes('Prix des maisons'));
  assert.ok(!bare['prix-immobilier-arras-vauban.html'].includes('Quartiers voisins'));
});

const voisines = CONFIG.communes.filter((c) => c.id !== 'arras');
const cPage = (c) => files[communePath(c)];

test('communes : équipements IGN, population INSEE et distance à Arras', () => {
  for (const c of voisines) {
    const html = cPage(c);
    const k = contexte.communes[c.id];
    for (const names of Object.values(k.equipements)) {
      for (const n of names) assert.ok(html.includes(n.replace(/'/g, '&#39;')) || html.includes(n), `${c.id} : ${n}`);
    }
    assert.ok(strip(html).includes(`${new Intl.NumberFormat('fr-FR').format(k.population).replace(/\s/g, ' ')} habitants`), `${c.id} population`);
    if (k.mairie_km) assert.ok(strip(html).includes(`${String(k.mairie_km).replace('.', ',')} km`), `${c.id} distance`);
    assert.match(html, /IGN/);
  }
});

test('communes : communes voisines liées avec leurs prix, voisines hors secteur citées', () => {
  for (const c of voisines) {
    const html = cPage(c);
    const at = html.indexOf('Communes voisines');
    assert.ok(at > 0, c.id);
    for (const v of contexte.communes[c.id].voisins) assert.ok(html.indexOf(`href="/prix-immobilier-${v}.html"`, at) > 0, `${c.id} → ${v}`);
    for (const n of contexte.communes[c.id].autres_voisins) assert.ok(html.indexOf(n, at) > 0, `${c.id} ~ ${n}`);
  }
});

test('communes : portrait chiffré avec le rang de la commune', () => {
  const text = strip(cPage(CONFIG.communes.find((c) => c.id === 'achicourt')));
  assert.match(text, /Achicourt en bref/);
  assert.match(text, /maisons[^.]*(le plus cher|le moins cher|\d+e sur \d+)[^.]*communes/);
  // La page d'Arras garde ses quartiers et n'a pas de section « en bref » de commune.
  assert.ok(!files['prix-immobilier-arras.html'].includes('Communes voisines'));
});
