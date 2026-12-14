import { test, before, after, beforeEach } from 'node:test';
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

// Limites d'envoi remises à zéro avant chaque test (fichier d'état dans LEADS_DIR).
const LIMITS = () => path.join(dir, 'limits.json');
beforeEach(() => { if (hasPhp && dir) writeFileSync(LIMITS(), '{}'); });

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
  const res = await post(lead({ prenom: '=HYPERLINK("x")', creneau: 'Le matin' }));
  assert.equal(await res.text(), 'ok');
  const m = mails().slice(before);
  const last = m.find((x) => x.to === 'contact@estimation-arras.fr');
  assert.equal(last.to, 'contact@estimation-arras.fr');
  assert.match(last.subject, /^URGENT — Nouvelle demande — Arras — Vendre dans les 3 mois$/);
  assert.match(last.body, /Téléphone : 06 12 34 56 78/);
  assert.match(last.body, /149 000 € – 183 000 €/);
  assert.match(last.body, /État : Bon état — DPE : E/);
  assert.match(last.body, /Rue : Rue Saint-Aubert/);
  assert.match(last.body, /Rappel souhaité : Le matin/);
  assert.ok(last.headers.includes('Reply-To: marie@exemple.fr'));
  const rows = csvRows();
  assert.match(rows[0], /date;prenom;telephone;email;type;commune;rue;surface/);
  assert.match(rows[0], /;projet;creneau;estimation_basse;/);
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

test('e-mail de confirmation au visiteur : fourchette, rappel, sans nom de conseiller', opts, async () => {
  const before = mails().length;
  await post(lead());
  const m = mails().slice(before);
  assert.equal(m.length, 2);
  const mine = m.find((x) => x.to === 'marie@exemple.fr');
  assert.equal(mine.subject, 'Votre estimation immobilière — Estimation Arras');
  assert.match(mine.body, /^Bonjour Marie,/);
  assert.match(mine.body, /entre 149 000 € et 183 000 €/);
  assert.match(mine.body, /au 06 •• •• •• 78/);
  assert.match(mine.body, /indicative/);
  assert.match(mine.body, /estimation-arras\.fr/);
  assert.ok(mine.headers.includes('Reply-To: contact@estimation-arras.fr'));
  assert.doesNotMatch(mine.body, new RegExp(CONFIG.publisher.name));
});

test('e-mail de confirmation : estimation personnalisée quand il n\'y a pas de fourchette', opts, async () => {
  const before = mails().length;
  await post(lead({ estimation_basse: '', estimation_haute: '' }));
  const mine = mails().slice(before).find((x) => x.to === 'marie@exemple.fr');
  assert.match(mine.body, /estimation personnalisée/);
});

test('sans e-mail, ou e-mail invalide : seul l\'exploitant est prévenu', opts, async () => {
  for (const email of ['', 'pas-un-email', 'a@b.c\r\nBcc: x@y.z']) {
    const before = mails().length;
    assert.equal(await (await post(lead({ email }))).text(), 'ok');
    const m = mails().slice(before);
    assert.deepEqual(m.map((x) => x.to), ['contact@estimation-arras.fr']);
  }
});

// --- Sécurité ---------------------------------------------------------------------

test('sécurité : téléphone invalide refusé par le serveur (ni e-mail ni ligne)', opts, async () => {
  const before = mails().length; const rows = csvRows().length;
  for (const telephone of ['n importe quoi', '12345', '+1 202 555 0100']) {
    assert.equal(await (await post(lead({ telephone }))).text(), 'ok');
  }
  assert.equal(mails().length, before);
  assert.equal(csvRows().length, rows);
});

test('sécurité : prénom publicitaire non repris dans la confirmation', opts, async () => {
  const before = mails().length;
  await post(lead({ prenom: 'GAGNEZ 1000 EUR sur http://arnaque.example cliquez vite' }));
  const mine = mails().slice(before).find((x) => x.to === 'marie@exemple.fr');
  assert.match(mine.body, /^Bonjour,/);
  assert.doesNotMatch(mine.body, /arnaque/);
  for (const prenom of ['Jean-Pierre', "Anne-Sophie d'Hondt", 'Léa']) {
    writeFileSync(LIMITS(), '{}');
    const b = mails().length;
    await post(lead({ prenom }));
    const m = mails().slice(b).find((x) => x.to === 'marie@exemple.fr');
    assert.ok(m.body.startsWith(`Bonjour ${prenom},`), prenom);
  }
});

test('sécurité : toute formule de tableur est neutralisée, y compris +chiffre', opts, async () => {
  await post(lead({ commune: '+1+HYPERLINK("http://arnaque.example","Ouvrir")', rue: '-2+3', utm_campaign: '@SUM(1)' }));
  const last = csvRows().at(-1);
  assert.match(last, /"'\+1\+HYPERLINK/);
  assert.match(last, /'-2\+3/);
  assert.match(last, /'@SUM\(1\)/);
  assert.match(last, /"06 12 34 56 78"/);
});

test('sécurité : montants invraisemblables → estimation personnalisée', opts, async () => {
  for (const [estimation_basse, estimation_haute] of [[1, 999999999], [200000, 150000], ['abc', 180000]]) {
    writeFileSync(LIMITS(), '{}');
    const before = mails().length;
    await post(lead({ estimation_basse, estimation_haute }));
    const m = mails().slice(before);
    assert.match(m.find((x) => x.to === 'marie@exemple.fr').body, /estimation personnalisée/);
    assert.doesNotMatch(m.find((x) => x.to === 'contact@estimation-arras.fr').body, /999 999 999|1 €/);
  }
});

test('sécurité : au plus 3 demandes par heure depuis une même adresse IP', opts, async () => {
  const before = mails().length; const rows = csvRows().length;
  for (let i = 0; i < 5; i++) await post(lead({ email: `p${i}@exemple.fr` }));
  const owner = mails().slice(before).filter((x) => x.to === 'contact@estimation-arras.fr');
  assert.equal(owner.length, 3);
  assert.equal(csvRows().length, rows + 3);
});

test('sécurité : une seule confirmation par adresse e-mail en 24 h', opts, async () => {
  const before = mails().length;
  await post(lead()); await post(lead());
  const m = mails().slice(before);
  assert.equal(m.filter((x) => x.to === 'contact@estimation-arras.fr').length, 2, 'les deux demandes arrivent à l\'exploitant');
  assert.equal(m.filter((x) => x.to === 'marie@exemple.fr').length, 1);
});

test('sécurité : au plus 30 confirmations par jour au total', opts, async () => {
  const now = Math.floor(Date.now() / 1000);
  writeFileSync(LIMITS(), JSON.stringify({ confirm: Array(30).fill(now - 60) }));
  const before = mails().length;
  await post(lead({ email: 'nouveau@exemple.fr' }));
  const m = mails().slice(before);
  assert.deepEqual(m.map((x) => x.to), ['contact@estimation-arras.fr']);
});

test('sécurité : le fichier d\'état ne contient ni IP ni e-mail en clair', opts, async () => {
  await post(lead());
  const state = readFileSync(LIMITS(), 'utf8');
  assert.doesNotMatch(state, /127\.0\.0\.1|marie@exemple\.fr/);
});

test('sécurité : derrière un CDN, deux visiteurs distincts ne partagent pas la limite', opts, async () => {
  const before = mails().length;
  for (let i = 0; i < 3; i++) await post(lead({ email: `a${i}@exemple.fr` }));
  const res = await fetch(`${base}/lead.php`, {
    method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8', 'X-Forwarded-For': '203.0.113.7' },
    body: JSON.stringify(lead({ email: 'autre@exemple.fr' })),
  });
  assert.equal(await res.text(), 'ok');
  assert.equal(mails().slice(before).filter((x) => x.to === 'contact@estimation-arras.fr').length, 4);
});

// --- Durée de conservation (3 ans) ------------------------------------------------

const HEADER = '﻿date;prenom;telephone;email;type;commune;rue;surface;pieces;etat;mitoyennete;terrain;exterieur;annexe;dpe;projet;creneau;estimation_basse;estimation_haute;utm_source;utm_campaign;utm_content;fbclid;statut\n';
const frDate = (yearsAgo, extraDays = 0) => {
  const d = new Date(); d.setFullYear(d.getFullYear() - yearsAgo); d.setDate(d.getDate() - extraDays);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} 10:00`;
};
const row = (date, prenom) => `"${date}";${prenom};"06 12 34 56 78";;maison;Arras;;95;4;;;;;;;;;;;;;;;\n`;

test('RGPD : les demandes de plus de 3 ans sont supprimées, les récentes gardées', opts, async () => {
  writeFileSync(path.join(dir, 'leads.csv'), HEADER + row(frDate(3, 2), 'Ancien') + row(frDate(2), 'Recent') + row('date illisible', 'Douteux'));
  writeFileSync(path.join(dir, 'leads-ancien-20240101-000000.csv'), '﻿date;prenom\n' + row(frDate(4), 'TresAncien') + row(frDate(1), 'Garde'));
  writeFileSync(path.join(dir, 'purge-jour.txt'), '');
  await post(lead({ prenom: 'Nouveau' }));
  const rows = csvRows();
  assert.match(rows[0], /date;prenom;telephone/, 'en-tête conservé');
  assert.deepEqual([...readFileSync(path.join(dir, 'leads.csv')).subarray(0, 3)], [0xEF, 0xBB, 0xBF], 'BOM UTF-8 conservé');
  const all = rows.join('\n');
  assert.doesNotMatch(all, /Ancien/);
  assert.match(all, /Recent/);
  assert.match(all, /Douteux/, 'date illisible : on ne supprime pas');
  assert.match(all, /Nouveau/);
  const old = readFileSync(path.join(dir, 'leads-ancien-20240101-000000.csv'), 'utf8');
  assert.doesNotMatch(old, /TresAncien/);
  assert.match(old, /Garde/);
});

test('RGPD : la purge ne tourne qu\'une fois par jour', opts, async () => {
  await post(lead());
  writeFileSync(path.join(LIMITS()), '{}');
  const content = readFileSync(path.join(dir, 'leads.csv'), 'utf8');
  writeFileSync(path.join(dir, 'leads.csv'), content + row(frDate(5), 'AncienMemeJour'));
  await post(lead());
  assert.match(csvRows().join('\n'), /AncienMemeJour/, 'déjà purgé aujourd\'hui : rien ne bouge');
});
