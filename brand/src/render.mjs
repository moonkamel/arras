// Génère les images de marque à partir de symbole.svg.
// Usage : node brand/src/render.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const SRC = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(SRC, '..');
const NAVY = '#1E3A5F';
const GOLD = '#C9A227';

const font = (f) => `url(data:font/woff2;base64,${readFileSync(path.join(SRC, 'fonts', f)).toString('base64')})`;
const symbol = (color = NAVY) => readFileSync(path.join(SRC, 'symbole.svg'), 'utf8')
  .replace('<?xml version="1.0"?>', '')
  .replaceAll('#1E3A5F', color);

const CSS = `
@font-face { font-family: Caslon; font-weight: 400; src: ${font('libre-caslon-text-latin-400-normal.woff2')}; }
@font-face { font-family: Caslon; font-weight: 700; src: ${font('libre-caslon-text-latin-700-normal.woff2')}; }
@font-face { font-family: Inter; font-weight: 400; src: ${font('inter-latin-400-normal.woff2')}; }
@font-face { font-family: Inter; font-weight: 600; src: ${font('inter-latin-600-normal.woff2')}; }
* { margin: 0; box-sizing: border-box; }
html, body { width: 100%; height: 100%; }
.wordmark { font-family: Caslon; color: ${NAVY}; white-space: nowrap; letter-spacing: -0.01em; }
.wordmark b { font-weight: 700; }
`;

const LOCKUP = (h, color = NAVY) => `
  <div style="display:flex;align-items:center;gap:${h * 0.32}px">
    <div style="height:${h}px;width:${h * 0.77}px">${symbol(color).replace('<svg ', '<svg style="height:100%;width:100%" ')}</div>
    <div class="wordmark" style="font-size:${h * 0.42}px;color:${color}">Estimation <b>Arras</b></div>
  </div>`;

const jobs = [
  {
    // Photo de profil Facebook / Instagram : affichée en rond, symbole centré.
    file: 'facebook/profil.png', width: 1080, height: 1080, scale: 1,
    html: `<body style="background:${NAVY};display:grid;place-items:center">
      <div style="height:560px;width:431px;transform:translateY(-6px)">${symbol('#ffffff').replace('<svg ', '<svg style="height:100%;width:100%" ')}</div></body>`,
  },
  {
    // Couverture Facebook : 820×312 affichés (×2 pour la netteté). Le mobile
    // rogne les côtés : tout le contenu reste dans la zone centrale.
    file: 'facebook/couverture.png', width: 820, height: 312, scale: 2,
    html: `<body style="background:${NAVY};position:relative;overflow:hidden">
      <svg viewBox="0 0 820 312" style="position:absolute;inset:0;width:100%;height:100%" preserveAspectRatio="none">
        <g fill="none" stroke="#ffffff" stroke-opacity="0.06" stroke-width="10">
          <path d="M-90 312V230H-50V190H-10V150H30V110H70V150H110V190H150V230H190V312"/>
          <path d="M630 312V250H670V210H710V170H750V130H790V170H830V210H870V250H910V312"/>
        </g>
      </svg>
      <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding-bottom:20px">
        ${LOCKUP(96, '#ffffff').replace('#C9A227', GOLD)}
        <div style="height:2px;width:64px;background:${GOLD}"></div>
        <div style="font-family:Inter;font-weight:400;font-size:17px;color:#fff;opacity:.92;letter-spacing:.01em">
          Estimation immobilière gratuite à Arras et alentours</div>
      </div></body>`,
  },
  {
    // Logo horizontal sur fond transparent (site, documents).
    file: 'logo.png', width: 760, height: 200, scale: 2, transparent: true,
    html: `<body style="display:grid;place-items:center">${LOCKUP(150)}</body>`,
  },
  {
    // Logo blanc pour fond foncé.
    file: 'logo-blanc.png', width: 760, height: 200, scale: 2, transparent: true,
    html: `<body style="display:grid;place-items:center">${LOCKUP(150, '#ffffff')}</body>`,
  },
  {
    // Image de partage du site (Facebook, WhatsApp, SMS…).
    file: '../site/og.png', width: 1200, height: 630, scale: 1,
    html: `<body style="background:${NAVY};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:30px">
        ${LOCKUP(150, '#ffffff')}
        <div style="height:3px;width:96px;background:${GOLD}"></div>
        <div style="font-family:Inter;font-size:34px;color:#fff;opacity:.95">Estimation immobilière gratuite à Arras et alentours</div>
      </body>`,
  },
  {
    // Icône d'écran d'accueil (iPhone, Android).
    file: '../site/apple-touch-icon.png', width: 180, height: 180, scale: 1,
    html: `<body style="background:${NAVY};display:grid;place-items:center">
      <div style="height:118px;width:91px">${symbol('#ffffff').replace('<svg ', '<svg style="height:100%;width:100%" ')}</div></body>`,
  },
];

const browser = await chromium.launch();
for (const job of jobs) {
  const page = await browser.newPage({ viewport: { width: job.width, height: job.height }, deviceScaleFactor: job.scale });
  await page.setContent(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>${CSS}</style></head>${job.html}</html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(OUT, job.file), omitBackground: !!job.transparent });
  await page.close();
  console.log('écrit', job.file);
}
await browser.close();
