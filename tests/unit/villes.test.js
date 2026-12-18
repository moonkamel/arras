// Modèle multi-villes : villes/<id>/ + modele/ + fichiers communs de site/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ARRAS from '../../villes/arras/config.js';
import DOUAI from '../../villes/douai/config.js';
import { buildVille, checkConfig, phpWithConfig, renderTemplate } from '../../scripts/build-ville.js';
import { aVille, deVille } from '../../scripts/seo/ville.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = () => mkdtempSync(path.join(tmpdir(), 'ville-'));
const files = (dir, base = dir) => readdirSync(dir).flatMap((f) => {
  const p = path.join(dir, f);
  return statSync(p).isDirectory() ? files(p, base) : [path.relative(base, p)];
});

test('grammaire du nom de ville', () => {
  assert.equal(deVille({ label: 'Arras' }), "d'Arras");
  assert.equal(deVille({ label: 'Arras' }, '’'), 'd’Arras');
  assert.equal(deVille({ label: 'Douai' }), 'de Douai');
  assert.equal(deVille({ label: 'Évreux' }), "d'Évreux");
  assert.equal(deVille({ label: 'Le Touquet-Paris-Plage' }), 'du Touquet-Paris-Plage');
  assert.equal(deVille({ label: 'Les Mureaux' }), 'des Mureaux');
  assert.equal(aVille({ label: 'Le Havre' }), 'au Havre');
  assert.equal(aVille({ label: 'Les Mureaux' }), 'aux Mureaux');
  assert.equal(aVille({ label: 'Lens' }), 'à Lens');
  assert.equal(deVille({ label: 'Hautmont', de: 'de Hautmont' }), 'de Hautmont', 'h aspiré : réglage manuel');
});

test('les configurations des villes sont complètes', () => {
  assert.deepEqual(checkConfig(ARRAS), []);
  assert.deepEqual(checkConfig(DOUAI), []);
});

test('une configuration incohérente est refusée', () => {
  const bad = { ...ARRAS, communes: [ARRAS.communes[1], ...ARRAS.communes], siteUrl: 'https://x.fr/' };
  const errors = checkConfig(bad);
  assert.ok(errors.some((e) => e.includes('première commune')));
  assert.ok(errors.some((e) => e.includes('siteUrl')));
  assert.ok(checkConfig({ ...ARRAS, ville: { ...ARRAS.ville, departement: '59' } }).some((e) => e.includes('hors du département')));
});

test('un modèle refuse une valeur inconnue', () => {
  assert.equal(renderTemplate('à {{ville}}', { ville: 'Lens' }), 'à Lens');
  assert.throws(() => renderTemplate('{{inconnu}}', {}), /inconnu/);
});

test('PHP : les constantes du site viennent de la configuration', () => {
  for (const f of ['lead.php', 'stats.php']) {
    const php = readFileSync(path.join(ROOT, 'site', f), 'utf8');
    assert.equal(phpWithConfig(php, ARRAS), php, `${f} d'Arras inchangé`);
    const douai = phpWithConfig(php, DOUAI);
    assert.doesNotMatch(douai, /arras/i, f);
    assert.match(douai, /const BRAND = 'Estimation Douai';/);
  }
  const lead = phpWithConfig(readFileSync(path.join(ROOT, 'site', 'lead.php'), 'utf8'), DOUAI);
  assert.match(lead, /const TOKEN = 'douai-[^']+';/);
  assert.ok(lead.includes(`const TOKEN = '${DOUAI.lead.token}';`), 'même jeton que config.js');
  assert.match(lead, /const SITE = 'estimation-douai\.fr';/);
});

test('Arras reconstruit à l\'identique (site/ est à jour)', async () => {
  const out = tmp();
  const { written } = await buildVille('arras', { sortie: out });
  for (const f of written) {
    assert.equal(readFileSync(path.join(out, f), 'utf8'), readFileSync(path.join(ROOT, 'site', f), 'utf8'), f);
  }
});

// Toutes les villes créées par scripts/nouvelle-ville.py.
const VILLES = readdirSync(path.join(ROOT, 'villes')).filter((id) => id !== 'arras').sort();
// Traces d'Arras qui trahiraient un texte resté en dur (les noms de lieux comme
// « rue d'Arras » sont légitimes ailleurs).
const FUITE = /estimation-arras|Estimation Arras|62041|arras-grand-place|Saint-Aubert/i;

for (const id of VILLES) {
  test(`${id} : configuration complète, site sans lien cassé ni trace d'Arras`, async () => {
    const { default: config } = await import(`../../villes/${id}/config.js`);
    assert.deepEqual(checkConfig(config), []);
    const out = tmp();
    await buildVille(id, { sortie: out });
    const all = files(out);
    const P = `prix-immobilier-${id}.html`;
    for (const f of ['index.html', 'config.js', 'lead.php', 'stats.php', 'retention.php', '.htaccess', 'sitemap.xml',
      'js/main.js', 'css/style.css', 'data/voisinage.json', 'data/ventes.json', P]) {
      assert.ok(all.includes(f), f);
    }
    for (const c of config.communes) assert.ok(all.includes(`prix-immobilier-${c.id}.html`), c.id);
    // Pages propres au site d'Arras (un quartier « Faubourg d'Arras » ailleurs est légitime).
    assert.ok(!all.some((f) => /^(prix-immobilier|prix-m2-rues|evolution-prix-immobilier|quel-quartier-choisir|vendre-maison|vendre-maison-dpe-f-g)-arras\b/.test(f)), 'aucune page d\'Arras');
    for (const f of all.filter((x) => /\.(html|php|xml|txt|js)$/.test(x) || x === '.htaccess')) {
      if (f.startsWith('js/') || f === 'config.js') continue;
      const text = readFileSync(path.join(out, f), 'utf8');
      assert.doesNotMatch(text, FUITE, f);
      for (const m of text.matchAll(/(?:href|src)="\/([^"?#]*)/g)) {
        const target = m[1] || 'index.html';
        assert.ok(existsSync(path.join(out, target)), `${f} → /${target}`);
      }
    }
    const index = readFileSync(path.join(out, 'index.html'), 'utf8');
    assert.ok(index.includes(`<link rel="canonical" href="${config.siteUrl}/">`));
    assert.ok(index.includes(config.ville.label));
    assert.match(readFileSync(path.join(out, 'lead.php'), 'utf8'), new RegExp(`const TOKEN = '${config.lead.token}';`));
  });
}

test('Douai : formulations propres à la ville', async () => {
  const out = tmp();
  await buildVille('douai', { sortie: out });
  const index = readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.match(index, /<span class="h1-accent">à Douai<\/span>/);
  assert.match(index, /du secteur de Douai, me rappelle/);
  assert.doesNotMatch(index, /hero-illu/, 'pas d\'illustration sans image propre à la ville');
  assert.match(readFileSync(path.join(out, '.htaccess'), 'utf8'), /RewriteRule \^ https:\/\/estimation-douai\.fr%\{REQUEST_URI\}/);
});
