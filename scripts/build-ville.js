#!/usr/bin/env node
// Construit le site complet d'une ville à partir de villes/<id>/ :
//   - config.js           configuration (prix, communes, éditeur, réception des leads)
//   - data/*.json         statistiques DVF (scripts/dvf-*.py) pour les pages de prix
//   - public/             fichiers copiés tels quels (data/voisinage.json, data/ventes.json,
//                         images, og.png…)
// Les fichiers communs (CSS, JS, polices, PHP) viennent de site/, les pages
// d'accueil et légales de modele/.
//
// Usage : node scripts/build-ville.js <id> [--sortie <dossier>]
//   sortie par défaut : dist/<id>/
//   Arras, ville d'origine, se construit dans site/ : npm run build:seo
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSite } from './seo/build.js';
import { aVille, deVille, villePaths } from './seo/ville.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Fichiers communs à toutes les villes (copiés depuis site/).
export const COMMUNS = ['css', 'js', 'fonts', 'favicon.svg', 'apple-touch-icon.png', 'lead.php', 'stats.php', 'retention.php'];
const MODELES = ['index.html', 'mentions-legales.html', 'confidentialite.html', '.htaccess'];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Vérifie qu'une configuration de ville est complète et cohérente. */
export function checkConfig(config) {
  const errors = [];
  const v = config.ville;
  if (!v) return ['bloc « ville » absent'];
  for (const k of ['id', 'label', 'insee', 'departement', 'rueExemple']) if (!v[k]) errors.push(`ville.${k} manquant`);
  if (!v.centre?.lat || !v.centre?.lon) errors.push('ville.centre manquant');
  if (config.communes?.[0]?.id !== v.id) errors.push('la première commune doit être la ville principale (même id)');
  if (!config.prices?.[v.id]) errors.push(`prices.${v.id} manquant`);
  if (!config.prices?._defaut) errors.push('prices._defaut manquant');
  if (!/^https:\/\/[^/]+$/.test(config.siteUrl ?? '')) errors.push('siteUrl invalide (https://domaine, sans / final)');
  if (!config.lead?.token) errors.push('lead.token manquant');
  if (!config.publisher?.email) errors.push('publisher.email manquant');
  for (const c of config.communes ?? []) {
    if (!/^\d[\dAB]\d{3}$/.test(c.insee)) errors.push(`code INSEE invalide : ${c.id}`);
    if (!String(c.insee).startsWith(v.departement)) errors.push(`${c.id} hors du département ${v.departement}`);
  }
  return errors;
}

/** Liste « A, B et C ». */
const andJoin = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} et ${items.at(-1)}` : items[0] ?? '');

/** Valeurs des {{…}} des modèles. */
export function templateValues(config, { quartiers = false } = {}) {
  const v = config.ville;
  const P = villePaths(v);
  const ill = v.illustration;
  return {
    ville: esc(v.label),
    aVille: esc(aVille(v)),
    deVille: esc(deVille(v)),
    deVilleTypo: esc(deVille(v, '’')),
    siteUrl: config.siteUrl,
    brandName: esc(config.brand.name),
    zoneLabel: esc(config.zone.label),
    rueExemple: esc(v.rueExemple),
    communesListe: esc(andJoin(config.communes.map((c) => c.label))),
    illustration: ill
      ? `    <img class="hero-illu" src="${ill.src}" width="640" height="360" alt="${esc(ill.alt)}" fetchpriority="high">\n`
      : '',
    lienRues: quartiers ? `      <p><a href="/${P.rues}">Prix au m² par quartier et par rue ${esc(aVille(v))}</a></p>\n` : '',
  };
}

export function renderTemplate(text, values) {
  return text.replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (!(k in values)) throw new Error(`Valeur inconnue dans un modèle : ${m}`);
    return values[k];
  });
}

/** Remplace les constantes propres au site dans lead.php / stats.php. */
export function phpWithConfig(php, config) {
  const host = new URL(config.siteUrl).host;
  const consts = {
    RECIPIENT: config.publisher.email,
    SENDER: config.publisher.email,
    SITE: host,
    SITE_URL: config.siteUrl,
    TOKEN: config.lead.token,
    BRAND: config.brand.name,
    SITE_SALT: `${host.replace(/\.[a-z]+$/, '')}|`,
  };
  return php.replace(/^const (\w+) = '[^'\n]*';/gm, (line, name) => {
    if (!(name in consts)) return line;
    return `const ${name} = '${String(consts[name]).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}';`;
  });
}

const readJson = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);

// Articles du rédacteur (villes/<id>/articles/*.json), publiés ou non.
const readArticles = (dir) => (existsSync(path.join(dir, 'articles'))
  ? readdirSync(path.join(dir, 'articles')).filter((f) => f.endsWith('.json')).map((f) => readJson(path.join(dir, 'articles', f)))
  : []);

export async function buildVille(id, { sortie } = {}) {
  const dir = path.join(ROOT, 'villes', id);
  const configFile = path.join(dir, 'config.js');
  if (!existsSync(configFile)) throw new Error(`Ville inconnue : ${configFile} absent`);
  const { default: config } = await import(`${pathToFileURL(configFile).href}?t=${Date.now()}`);
  const errors = checkConfig(config);
  if (errors.length) throw new Error(`Configuration de ${id} incomplète :\n- ${errors.join('\n- ')}`);

  const out = path.resolve(ROOT, sortie ?? path.join('dist', id));
  const origine = out === path.join(ROOT, 'site');
  if (!origine) {
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    for (const f of COMMUNS) cpSync(path.join(ROOT, 'site', f), path.join(out, f), { recursive: true });
  }
  if (existsSync(path.join(dir, 'public'))) cpSync(path.join(dir, 'public'), out, { recursive: true });

  const written = [];
  const write = (rel, content) => {
    mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
    writeFileSync(path.join(out, rel), content);
    written.push(rel);
  };

  write('config.js', readFileSync(configFile, 'utf8'));
  for (const f of ['lead.php', 'stats.php']) write(f, phpWithConfig(readFileSync(path.join(ROOT, 'site', f), 'utf8'), config));

  const data = (name) => readJson(path.join(dir, 'data', name));
  const stats = data('seo-stats.json');
  if (!stats) throw new Error(`villes/${id}/data/seo-stats.json absent (python3 scripts/dvf-stats.py)`);
  const quartiers = data('seo-quartiers.json');
  const values = templateValues(config, { quartiers: Boolean(quartiers) });
  const rendered = Object.fromEntries(MODELES.map((f) => [f, renderTemplate(readFileSync(path.join(ROOT, 'modele', f), 'utf8'), values)]));
  for (const f of MODELES.filter((m) => m !== 'index.html')) write(f, rendered[f]);

  const files = buildSite({
    config, stats, quartiers, tendance: data('seo-tendance.json'), contexte: data('seo-contexte.json'), actualites: readArticles(dir), indexHtml: rendered['index.html'],
  });
  for (const [p, content] of Object.entries(files)) write(p, content);
  return { out, written };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [id, ...rest] = process.argv.slice(2);
  if (!id) {
    console.error('Usage : node scripts/build-ville.js <id> [--sortie <dossier>]');
    process.exit(1);
  }
  const i = rest.indexOf('--sortie');
  try {
    const { out, written } = await buildVille(id, { sortie: i >= 0 ? rest[i + 1] : undefined });
    console.log(`${written.length} fichiers écrits dans ${path.relative(ROOT, out) || '.'}/`);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
