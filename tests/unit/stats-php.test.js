import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../site');
const hasPhp = spawnSync('php', ['-v']).status === 0;
const opts = { skip: hasPhp ? false : 'php absent' };
let server; let base; let dir;

before(async () => {
  if (!hasPhp) return;
  dir = mkdtempSync(path.join(tmpdir(), 'stats-'));
  const port = 19000 + Math.floor(Math.random() * 1000);
  server = spawn('php', ['-d', 'display_errors=1', '-S', `127.0.0.1:${port}`, '-t', SITE], {
    env: { ...process.env, LEADS_DIR: dir, LEAD_MAIL_LOG: path.join(dir, 'mail.log') }, stdio: 'ignore',
  });
  base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) {
    try { await fetch(`${base}/stats.php`); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
});
after(() => server?.kill());

const hit = (body) => fetch(`${base}/stats.php`, { method: 'POST', body: JSON.stringify(body) });
const mails = () => (existsSync(path.join(dir, 'mail.log'))
  ? readFileSync(path.join(dir, 'mail.log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

test('compte les étapes par jour et par source, sans adresse IP', opts, async () => {
  await hit({ e: 'visite', src: 'facebook' });
  await hit({ e: 'visite', src: 'facebook' });
  await hit({ e: 's2', src: 'autre' });
  const data = JSON.parse(readFileSync(path.join(dir, 'etapes.json'), 'utf8'));
  assert.deepEqual(data[today()], { facebook: { visite: 2 }, autre: { s2: 1 } });
  assert.doesNotMatch(readFileSync(path.join(dir, 'etapes.json'), 'utf8'), /127\.0\.0\.1/);
});

test('étape ou source inconnue : rien n\'est compté', opts, async () => {
  const before = readFileSync(path.join(dir, 'etapes.json'), 'utf8');
  await hit({ e: 'pirate', src: 'facebook' });
  await hit({ e: 'visite', src: 'x'.repeat(50) });
  await fetch(`${base}/stats.php`, { method: 'POST', body: 'pas du json' });
  assert.equal(readFileSync(path.join(dir, 'etapes.json'), 'utf8'), before);
});

test('tableau protégé : la clé est créée et envoyée par e-mail à la première consultation', opts, async () => {
  const first = await fetch(`${base}/stats.php`);
  assert.equal(first.status, 403);
  assert.doesNotMatch(await first.text(), /<table/);
  const key = readFileSync(path.join(dir, 'stats-cle.txt'), 'utf8').trim();
  assert.match(key, /^[a-f0-9]{32}$/);
  const mail = mails().at(-1);
  assert.equal(mail.to, 'contact@estimation-arras.fr');
  assert.ok(mail.body.includes(`stats.php?cle=${key}`));
  // Pas de renvoi en boucle : un e-mail par heure au plus.
  await fetch(`${base}/stats.php`);
  assert.equal(mails().length, 1);

  assert.equal((await fetch(`${base}/stats.php?cle=mauvaise`)).status, 403);
  const page = await fetch(`${base}/stats.php?cle=${key}`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<table/);
  assert.match(html, /Facebook/);
});

test('tableau : taux de conversion visite → demande', opts, async () => {
  const day = today();
  writeFileSync(path.join(dir, 'etapes.json'), JSON.stringify({ [day]: { facebook: { visite: 40, s2: 20, envoi: 2 } } }));
  const key = readFileSync(path.join(dir, 'stats-cle.txt'), 'utf8').trim();
  const html = await (await fetch(`${base}/stats.php?cle=${key}`)).text();
  assert.match(html, /5,0 %/);
});

test('sécurité : clé passée sous forme de tableau → accès refusé, sans message d\'erreur PHP', opts, async () => {
  const res = await fetch(`${base}/stats.php?cle[]=x`);
  assert.equal(res.status, 403);
  const html = await res.text();
  assert.doesNotMatch(html, /Warning|Notice|stats\.php on line/);
});

test('RGPD : une visite comptée déclenche aussi la purge des demandes de plus de 3 ans', opts, async () => {
  const d = new Date(); d.setFullYear(d.getFullYear() - 4);
  const old = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} 10:00`;
  writeFileSync(path.join(dir, 'leads.csv'), `﻿date;prenom\n"${old}";Ancien\n"01/01/2099 10:00";Futur\n`);
  writeFileSync(path.join(dir, 'purge-jour.txt'), '');
  await hit({ e: 'visite', src: 'autre' });
  const csv = readFileSync(path.join(dir, 'leads.csv'), 'utf8');
  assert.doesNotMatch(csv, /Ancien/);
  assert.match(csv, /Futur/);
});
