import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../site');
const ENDPOINT = 'https://example.test/lead';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

let server; let base; let browser;

before(async () => {
  server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const file = path.join(SITE, url.pathname === '/' ? 'index.html' : url.pathname);
    try {
      let body = await readFile(file);
      if (url.pathname === '/config.js') {
        body = body.toString()
          .replace("endpoint: '/lead.php',", `endpoint: '${ENDPOINT}',`)
          .replace(/pixelId: '[^']*',/, "pixelId: '123',");
      }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404); res.end();
    }
  });
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
  browser = await chromium.launch();
});

after(async () => { await browser.close(); server.close(); });

async function openPage({ abortLead = false, keepBanner = false } = {}) {
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await context.newPage();
  const leads = []; const pixel = []; const steps = [];
  await page.route('**/stats.php', (route) => {
    steps.push(JSON.parse(route.request().postData()));
    return route.fulfill({ status: 200, body: 'ok' });
  });
  await page.route(ENDPOINT, (route) => {
    leads.push(JSON.parse(route.request().postData()));
    return abortLead ? route.abort() : route.fulfill({ status: 200, body: 'ok' });
  });
  await page.route('https://connect.facebook.net/**', (route) => {
    pixel.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'text/javascript', body: '' });
  });
  await page.route('https://data.geopf.fr/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ features: [{
      type: 'Feature', geometry: { type: 'Point', coordinates: [2.7737, 50.2918] },
      properties: { label: 'Rue Saint-Aubert 62000 Arras', name: 'Rue Saint-Aubert', city: 'Arras', citycode: '62041', postcode: '62000', type: 'street' },
    }] }),
  }));
  await page.goto(`${base}/?utm_source=facebook&utm_campaign=test`);
  // Le bandeau cookies recouvre le bas de l'écran : on le ferme, sauf pour les
  // tests qui portent sur le consentement.
  if (!keepBanner) await page.click('[data-consent=denied]');
  return { page, context, leads, pixel, steps };
}

async function chooseStreet(page) {
  await page.fill('[name=rue]', 'rue saint aubert');
  await page.click('[data-rue-list] li >> nth=0');
}

async function fillUntilContact(page) {
  await page.click('[data-field=type][data-value=maison]');
  await chooseStreet(page);
  await page.click('[data-next]');
  await page.fill('[name=surface]', '95');
  await page.click('.chip[data-field=pieces][data-value="4"]');
  await page.click('[data-field=mitoyennete][data-value=deux_cotes]');
  await page.click('[data-field=terrain][data-value="150_400"]');
  await page.click('[data-next]');
  await page.click('text=Bon état');
  await page.click('[data-field=dpe][data-value=e]');
  await page.click('[data-next]');
  await page.click('text=Vendre dans les 3 mois');
  await page.waitForSelector('[data-ready]:not([hidden])');
  assert.match(await page.textContent('[data-ready]'), /Votre estimation est prête/);
  assert.match(await page.textContent('[data-ready]'), /Calculée à partir de \d+ ventes signées à moins de 500 m de votre rue/);
  // Textes de l'étape 6 : on dit clairement que l'estimation s'affiche tout de suite.
  assert.match(await page.textContent('fieldset[data-step="6"] legend'), /Dernière étape avant votre estimation/);
  assert.match(await page.textContent('[data-ready]'), /Elle s'affiche dès que vous validez\./);
  assert.match(await page.textContent('fieldset[data-step="6"]'), /Gratuit et sans engagement\. Vos coordonnées sont transmises uniquement à ce conseiller, jamais revendues\./);
  assert.doesNotMatch(await page.textContent('fieldset[data-step="6"]'), /\d[\d\s ]*€/);
  await page.fill('[name=prenom]', 'Marie');
  await page.fill('[name=telephone]', '+33 6 12 34 56 78');
  await page.fill('[name=email]', 'marie@exemple.fr');
  await page.click('[data-field=creneau][data-value=matin]');
  await page.check('[name=consent]');
}

test('parcours complet : une seule demande envoyée même en double-cliquant', async () => {
  const { page, context, leads } = await openPage();
  await fillUntilContact(page);
  await page.waitForTimeout(4100); // délai anti-robot réaliste
  await page.dblclick('[data-next]');
  await page.waitForSelector('[data-result]:not([hidden])');
  assert.match(await page.textContent('[data-result-range]'), /€/);
  // Accessibilité : le focus clavier est amené sur le résultat.
  assert.ok(await page.evaluate(() => document.querySelector('[data-result]').contains(document.activeElement)));
  assert.equal(leads.length, 1);
  assert.equal(leads[0].type, 'maison');
  assert.equal(leads[0].commune, 'Arras');
  assert.equal(leads[0].rue, 'Rue Saint-Aubert');
  assert.match(await page.textContent('[data-basis]'), /Basé sur \d+ ventes à moins de 500 m de votre rue/);
  assert.equal(leads[0].mitoyennete, 'Mitoyenne des deux côtés');
  assert.equal(leads[0].terrain, '150 à 400 m²');
  assert.equal(leads[0].dpe, 'E');
  assert.equal(leads[0].telephone, '+33612345678');
  assert.equal(leads[0].utm_source, 'facebook');
  assert.ok(leads[0].elapsed_ms >= 4000);
  assert.equal(await page.textContent('[data-masked-phone]'), '06 •• •• •• 78');
  assert.equal(leads[0].creneau, 'Le matin');
  assert.match(await page.textContent('.callback'), /de préférence le matin/);
  // Ventes récentes comparables près de la rue choisie (centre d'Arras).
  const recent = await page.$$eval('[data-recent-list] li', (lis) => lis.map((li) => li.textContent));
  assert.ok(recent.length >= 1 && recent.length <= 4, `ventes affichées : ${recent.length}`);
  assert.match(recent[0], /€.*m².*pièce/);
  assert.ok(!(await page.isHidden('[data-recent]')));
  await context.close();
});

test('compteur anonyme : chaque étape signalée une fois, avec la source', async () => {
  const { page, context, steps } = await openPage();
  await fillUntilContact(page);
  await page.click('[data-back]');
  await page.click('text=Vendre dans les 3 mois'); // retour à l'étape 6 : déjà comptée
  await page.waitForTimeout(4100);
  await page.click('[data-next]');
  await page.waitForSelector('[data-result]:not([hidden])');
  await page.waitForTimeout(200);
  assert.deepEqual(steps.map((x) => x.e), ['visite', 's2', 's3', 's4', 's5', 's6', 'envoi']);
  assert.ok(steps.every((x) => x.src === 'facebook'));
  await context.close();
});

test('e-mail facultatif : demande envoyée sans adresse ; adresse erronée signalée', async () => {
  const { page, context, leads } = await openPage();
  await fillUntilContact(page);
  await page.fill('[name=email]', 'marie@');
  await page.waitForTimeout(4100);
  await page.click('[data-next]');
  assert.match(await page.textContent('fieldset[data-step="6"] [data-error]'), /e-mail/);
  assert.equal(leads.length, 0);
  await page.fill('[name=email]', '');
  await page.click('[data-next]');
  await page.waitForSelector('[data-result]:not([hidden])');
  assert.equal(leads.length, 1);
  assert.equal(leads[0].email, '');
  await context.close();
});

test('pas de Pixel sans consentement, Pixel après « Accepter »', async () => {
  const { page, context, pixel } = await openPage({ keepBanner: true });
  assert.equal(await page.isVisible('[data-cookie-banner]'), true);
  await page.waitForTimeout(300);
  assert.equal(pixel.length, 0);
  await page.click('[data-consent=granted]');
  await page.waitForTimeout(300);
  assert.ok(pixel.length >= 1);
  const queue = await page.evaluate(() => window.fbq.queue.map((args) => [...args]));
  const autoConfig = queue.findIndex((a) => a[0] === 'set' && a[1] === 'autoConfig' && a[2] === false && a[3] === '123');
  const init = queue.findIndex((a) => a[0] === 'init');
  assert.ok(autoConfig !== -1 && autoConfig < init, 'autoConfig désactivé avant init (pas de correspondance avancée automatique)');
  await context.close();
});

test('« Refuser » ne charge jamais le Pixel, même après envoi', async () => {
  const { page, context, pixel } = await openPage({ keepBanner: true });
  await page.click('[data-consent=denied]');
  await fillUntilContact(page);
  await page.click('[data-next]');
  await page.waitForSelector('[data-result]:not([hidden])');
  assert.equal(pixel.length, 0);
  await context.close();
});

test('rafraîchir en cours de formulaire conserve l\'étape et les réponses', async () => {
  const { page, context } = await openPage();
  await page.click('[data-field=type][data-value=appartement]');
  await chooseStreet(page);
  await page.click('[data-next]');
  await page.fill('[name=surface]', '62,5');
  await page.click('.chip[data-field=pieces][data-value="3"]');
  assert.equal(await page.isVisible('[data-only=appartement]'), true);
  assert.equal(await page.isVisible('[data-only=maison]'), false);
  await page.click('[data-next]');
  assert.equal(await page.isVisible('[data-step="3"] [data-error]'), true, 'balcon et annexe obligatoires');
  await page.click('[data-field=exterieur][data-value=false]');
  await page.click('[data-field=annexe][data-value=oui]');
  await page.click('[data-next]');
  await page.reload();
  assert.equal(await page.textContent('[data-step-current]'), '4');
  await page.click('[data-back]');
  assert.equal(await page.getAttribute('[data-field=annexe][data-value=oui]', 'aria-pressed'), 'true');
  assert.equal(await page.inputValue('[name=surface]'), '62,5');
  await context.close();
});

test('rafraîchir l\'écran de résultat ne renvoie pas la demande', async () => {
  const { page, context, leads } = await openPage();
  await fillUntilContact(page);
  await page.click('[data-next]');
  await page.waitForSelector('[data-result]:not([hidden])');
  await page.reload();
  await page.waitForSelector('[data-result]:not([hidden])');
  assert.equal(leads.length, 1);
  await context.close();
});

test('envoi bloqué : le résultat s\'affiche avec un contact de secours', async () => {
  const { page, context } = await openPage({ abortLead: true });
  await fillUntilContact(page);
  await page.click('[data-next]');
  await page.waitForSelector('[data-result]:not([hidden])', { timeout: 10000 });
  assert.equal(await page.isVisible('[data-fallback]'), true);
  assert.match(await page.textContent('[data-fallback]'), /contact@estimation-arras\.fr/);
  await context.close();
});

test('téléphone invalide : message d\'erreur, aucun envoi', async () => {
  const { page, context, leads } = await openPage();
  await fillUntilContact(page);
  await page.fill('[name=telephone]', '12345');
  await page.click('[data-next]');
  assert.match(await page.textContent('fieldset[data-step="6"] [data-error]'), /téléphone/);
  // Accessibilité : champ signalé en erreur, relié au message, et focus dessus.
  assert.equal(await page.getAttribute('[name=telephone]', 'aria-invalid'), 'true');
  const errId = await page.getAttribute('fieldset[data-step="6"] [data-error]', 'id');
  assert.ok(errId && (await page.getAttribute('[name=telephone]', 'aria-describedby')).includes(errId));
  assert.equal(await page.evaluate(() => document.activeElement.name), 'telephone');
  assert.equal(leads.length, 0);
  await context.close();
});

test('surface hors limites : blocage à l\'étape 3', async () => {
  const { page, context } = await openPage();
  await page.click('[data-field=type][data-value=maison]');
  await chooseStreet(page);
  await page.click('[data-next]');
  await page.fill('[name=surface]', '5000');
  await page.click('.chip[data-field=pieces][data-value="4"]');
  await page.click('[data-next]');
  assert.equal(await page.textContent('[data-step-current]'), '3');
  assert.equal(await page.isVisible('fieldset[data-step="3"] [data-error]'), true);
  await context.close();
});

test('un lien depuis une page de prix pré-remplit la commune', async () => {
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await context.newPage();
  await page.goto(`${base}/?commune=achicourt`);
  await page.click('[data-field=type][data-value=maison]');
  assert.equal(await page.inputValue('[data-commune]'), 'achicourt');
  await context.close();
});

test('une page de prix mène à l\'estimation', async () => {
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await context.newPage();
  await page.goto(`${base}/prix-immobilier-dainville.html`);
  assert.match(await page.textContent('h1'), /Dainville/);
  await page.click('.cta >> nth=0 >> a.btn-primary');
  await page.click('[data-field=type][data-value=appartement]');
  assert.equal(await page.inputValue('[data-commune]'), 'dainville');
  await context.close();
});

test('étape 2 : texte tapé sans choix bloqué ; « Je ne trouve pas ma rue » mène à la commune', async () => {
  const { page, context, leads } = await openPage();
  await page.click('[data-field=type][data-value=appartement]');
  await page.fill('[name=rue]', 'rue inventée');
  await page.click('[data-next]');
  assert.equal(await page.textContent('[data-step-current]'), '2');
  assert.match(await page.textContent('fieldset[data-step="2"] [data-error]'), /rue dans la liste/);
  await page.click('[data-sans-rue=true]');
  await page.selectOption('[data-commune]', 'achicourt');
  await page.click('[data-next]');
  assert.equal(await page.textContent('[data-step-current]'), '3');
  assert.equal(leads.length, 0);
  await context.close();
});

test('étape 2 : « 24 rue » sans nom invite à continuer, puis les suggestions viennent', async () => {
  const { page, context } = await openPage();
  await page.click('[data-field=type][data-value=maison]');
  await page.fill('[name=rue]', '24 rue');
  assert.match(await page.textContent('[data-rue-status]'), /Continuez avec le nom de la rue/);
  await page.fill('[name=rue]', '24 rue saint aub');
  await page.waitForSelector('[data-rue-list] li');
  await context.close();
});
