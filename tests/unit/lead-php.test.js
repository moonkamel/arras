import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import CONFIG from '../../site/config.js';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../site');
const hasPhp = spawnSync('php', ['-v']).status === 0;
const opts = { skip: hasPhp ? false : 'php absent' };

let server; let base; let dir;

before(async () => {
  if (!hasPhp) return;
  dir = mkdtempSync(path.join(tmpdir(), 'leads-'));
  const port = 18000 + Math.floor(Math.random() * 1000);
  server = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', SITE], {
    env: { ...process.env, LEADS_DIR: dir, LEAD_MAIL_LOG: path.join(dir, 'mail.log') },
    stdio: 'ignore',
  });
  base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) {
    try { await fetch(`${base}/lead.php`); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
});

after(() => server?.kill());

const lead = (extra = {}) => ({
  prenom: 'Marie', telephone: '+33612345678', email: 'marie@exemple.fr', type: 'maison',
  commune: 'Arras', rue: 'Rue Saint-Aubert', surface: 95, pieces: 4, etat: 'bon_etat', mitoyennete: 'Mitoyenne des deux côtés',
  terrain: '150 à 400 m²', dpe: 'E', projet: 'vendre_3_mois', estimation_basse: 149000,
  estimation_haute: 183000, utm_source: 'facebook', token: CONFIG.lead.token, hp: '', elapsed_ms: 6000,
  ...extra,
});
const post = (body) => fetch(`${base}/lead.php`, {
  method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body),
});
const mails = () => (existsSync(path.join(dir, 'mail.log'))
  ? readFileSync(path.join(dir, 'mail.log'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
  : []);
const csvRows = () => (existsSync(path.join(dir, 'leads.csv'))
  ? readFileSync(path.join(dir, 'leads.csv'), 'utf8').trim().split('\n') : []);

test('le site envoie les demandes à lead.php, avec le même jeton', () => {
  assert.equal(CONFIG.lead.endpoint, '/lead.php');
  const php = readFileSync(path.join(SITE, 'lead.php'), 'utf8');
  assert.ok(php.includes(`const TOKEN = '${CONFIG.lead.token}'`));
  assert.ok(php.includes(`const RECIPIENT = '${CONFIG.publisher.email}'`));
});

test('une demande valide : un e-mail et une ligne dans le fichier', opts, async () => {
  const before = mails().length;
  const res = await post(lead({ prenom: '=HYPERLINK("x")' }));
  assert.equal(await res.text(), 'ok');
  const m = mails();
  assert.equal(m.length, before + 1);
  const last = m.at(-1);
  assert.equal(last.to, 'contact@estimation-arras.fr');
  assert.match(last.subject, /^URGENT — Nouvelle demande — Arras — Vendre dans les 3 mois$/);
  assert.match(last.body, /Téléphone : 06 12 34 56 78/);
  assert.match(last.body, /149 000 € – 183 000 €/);
  assert.match(last.body, /État : Bon état — DPE : E/);
  assert.match(last.body, /Rue : Rue Saint-Aubert/);
  assert.ok(last.headers.includes('Reply-To: marie@exemple.fr'));
  const rows = csvRows();
  assert.match(rows[0], /date;prenom;telephone;email;type;commune;rue;surface/);
  assert.match(rows.at(-1), /"'=HYPERLINK\(""x""\)";"06 12 34 56 78"/, 'formule neutralisée, téléphone lisible');
});

test('robots et envois invalides : ni e-mail ni ligne', opts, async () => {
  const before = mails().length; const rows = csvRows().length;
  for (const bad of [lead({ hp: 'spam' }), lead({ elapsed_ms: 500 }), lead({ token: 'faux' }), lead({ telephone: '' })]) {
    assert.equal(await (await post(bad)).text(), 'ok');
  }
  const res = await fetch(`${base}/lead.php`, { method: 'POST', body: 'pas du json' });
  assert.equal(await res.text(), 'ok');
  assert.equal(mails().length, before);
  assert.equal(csvRows().length, rows);
});

test('GET refusé', opts, async () => {
  assert.equal((await fetch(`${base}/lead.php`)).status, 405);
});

test('ancien fichier sans la colonne rue : mis de côté, nouveau fichier', opts, async () => {
  writeFileSync(path.join(dir, 'leads.csv'), '\uFEFFdate;prenom;telephone;email;type;commune;surface\n"x";"y"\n');
  assert.equal(await (await post(lead())).text(), 'ok');
  assert.ok(readdirSync(dir).some((f) => f.startsWith('leads-ancien-')));
  const rows = csvRows();
  assert.equal(rows.length, 2);
  assert.match(rows[0], /;rue;/);
});
