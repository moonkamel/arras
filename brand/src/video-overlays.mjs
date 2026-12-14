// Badge logo et écran de fin pour la vidéo publicitaire (720×1280).
// Usage : node brand/src/video-overlays.mjs <dossier de sortie>
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const SRC = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2];
const NAVY = '#1E3A5F'; const GOLD = '#C9A227';
const font = (f) => `url(data:font/woff2;base64,${readFileSync(path.join(SRC, 'fonts', f)).toString('base64')})`;
const svg = (color) => readFileSync(path.join(SRC, 'symbole.svg'), 'utf8').replaceAll('#1E3A5F', color).replace('<svg ', '<svg style="height:100%;width:100%" ');
const CSS = `
@font-face { font-family: Caslon; font-weight: 400; src: ${font('libre-caslon-text-latin-400-normal.woff2')}; }
@font-face { font-family: Caslon; font-weight: 700; src: ${font('libre-caslon-text-latin-700-normal.woff2')}; }
@font-face { font-family: Inter; font-weight: 400; src: ${font('inter-latin-400-normal.woff2')}; }
@font-face { font-family: Inter; font-weight: 600; src: ${font('inter-latin-600-normal.woff2')}; }
* { margin: 0; box-sizing: border-box; } html, body { width: 100%; height: 100%; }
.wm { font-family: Caslon; white-space: nowrap; } .wm b { font-weight: 700; }`;

const jobs = [
  { file: 'badge.png', w: 230, h: 64, scale: 1.5, transparent: true, html: `
    <body style="display:flex;align-items:center;justify-content:center">
      <div style="display:flex;align-items:center;gap:9px;background:rgba(255,255,255,.94);border-radius:32px;padding:9px 18px 9px 14px;box-shadow:0 2px 10px rgba(0,0,0,.18)">
        <div style="height:34px;width:26px">${svg(NAVY)}</div>
        <div class="wm" style="font-size:19px;color:${NAVY}">Estimation <b>Arras</b></div>
      </div></body>` },
  { file: 'fin.png', w: 720, h: 1280, html: `
    <body style="background:${NAVY};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:34px;color:#fff;text-align:center">
      <div style="height:250px;width:192px">${svg('#ffffff')}</div>
      <div class="wm" style="font-size:62px">Estimation <b>Arras</b></div>
      <div style="height:3px;width:90px;background:${GOLD}"></div>
      <div style="font-family:Inter;font-size:34px;line-height:1.35;opacity:.95">Estimation gratuite<br>en 2 minutes</div>
      <div style="font-family:Inter;font-weight:600;font-size:30px;color:${NAVY};background:${GOLD};border-radius:40px;padding:16px 34px;margin-top:10px">estimation-arras.fr</div>
    </body>` },
];
const browser = await chromium.launch();
for (const j of jobs) {
  const page = await browser.newPage({ viewport: { width: j.w, height: j.h }, deviceScaleFactor: j.scale ?? 1 });
  await page.setContent(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>${CSS}</style></head>${j.html}</html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(OUT, j.file), omitBackground: !!j.transparent });
  await page.close();
}
await browser.close();
