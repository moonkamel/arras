#!/usr/bin/env node
// Régénère le site d'Arras (ville d'origine) dans site/ : pages de prix, guides,
// accueil, pages légales, sitemap et robots.txt, à partir de villes/arras/.
// Usage : node scripts/build-seo.js   (après scripts/dvf-*.py)
// Autre ville : node scripts/build-ville.js <id>
import { buildVille } from './build-ville.js';

const { written } = await buildVille('arras', { sortie: 'site' });
for (const p of written) console.log(`site/${p}`);
