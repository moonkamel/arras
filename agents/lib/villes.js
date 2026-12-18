// Chargement des villes du réseau (villes/<id>/config.js et data/*.json).

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lire = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null);

export const listeVilles = (racine = RACINE) => readdirSync(path.join(racine, 'villes'))
  .filter((id) => existsSync(path.join(racine, 'villes', id, 'config.js')))
  .sort();

export async function chargerVille(id, racine = RACINE) {
  const dir = path.join(racine, 'villes', id);
  const { default: config } = await import(pathToFileURL(path.join(dir, 'config.js')).href);
  const d = (n) => lire(path.join(dir, 'data', n));
  return {
    id, dir, config,
    stats: d('seo-stats.json'),
    tendance: d('seo-tendance.json'),
    quartiers: d('seo-quartiers.json'),
    contexte: d('seo-contexte.json'),
    faits: d('faits.json'),
  };
}

/** Articles publiés ou en brouillon d'une ville (villes/<id>/articles/*.json), du plus récent au plus ancien. */
export function articlesVille(id, racine = RACINE) {
  const dir = path.join(racine, 'villes', id, 'articles');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')))
    .sort((a, b) => (b.publieLe ?? b.date).localeCompare(a.publieLe ?? a.date) || b.slug.localeCompare(a.slug));
}
