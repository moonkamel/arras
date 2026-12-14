#!/usr/bin/env node
// Régénère les pages de prix, les guides, le sitemap et robots.txt.
// Usage : node scripts/build-seo.js   (après scripts/dvf-stats.py et scripts/dvf-quartiers.py
// et scripts/dvf-tendance.py)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import CONFIG from '../site/config.js';
import { buildSite } from './seo/build.js';

const root = new URL('../', import.meta.url);
const stats = JSON.parse(readFileSync(new URL('data/seo-stats.json', root), 'utf8'));
const quartiers = JSON.parse(readFileSync(new URL('data/seo-quartiers.json', root), 'utf8'));
const tendance = JSON.parse(readFileSync(new URL('data/seo-tendance.json', root), 'utf8'));
const ctxFile = new URL('data/seo-contexte.json', root);
const contexte = existsSync(ctxFile) ? JSON.parse(readFileSync(ctxFile, 'utf8')) : null;
const indexHtml = readFileSync(new URL('site/index.html', root), 'utf8');
const files = buildSite({ config: CONFIG, stats, quartiers, tendance, contexte, indexHtml });
for (const [path, content] of Object.entries(files)) {
  writeFileSync(new URL(`site/${path}`, root), content);
  console.log(`site/${path}`);
}
