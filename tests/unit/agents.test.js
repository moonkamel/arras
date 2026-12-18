// Tests des trois agents, sans réseau ni clé : Claude, Brevo et les API
// publiques sont remplacés par des doublures.

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { genererFaits, resumeVille } from '../../agents/analyste.js';
import { agencesSirene, enregistrerProspects, fusionner } from '../../agents/commercial/collecte.js';
import { choisirEmail, extraireEmails, trouverEmail } from '../../agents/commercial/emails.js';
import { facturer, factureEnPdf, moisAFacturer, relancerFactures, vendeurIncomplet } from '../../agents/commercial/facturation.js';
import { planifier, prospecter, redigerEmail } from '../../agents/commercial/prospection.js';
import { classerSimple, traiterReponses } from '../../agents/commercial/reponses.js';
import { envoyerBulletins } from '../../agents/commercial/relation.js';
import { coutEstime, creerClaude, ecartUsage } from '../../agents/lib/claude.js';
import { chiffresNonSources, nombres } from '../../agents/lib/chiffres.js';
import { creerMessagerie } from '../../agents/lib/email.js';
import { chargerEtat, chiffrer, dechiffrer, etatVide, sauverEtat } from '../../agents/lib/etat.js';
import { Page, pdf } from '../../agents/lib/pdf.js';
import { chargerVille, listeVilles } from '../../agents/lib/villes.js';
import { choisirFaits, lireVeille, pagesInternes, redigerArticle, slugifier, verifierArticle, veille } from '../../agents/redacteur.js';
import { buildSite } from '../../scripts/seo/build.js';
import { markdownEnHtml } from '../../scripts/seo/markdown.js';

const arras = await chargerVille('arras');
const faitsArras = genererFaits(arras, []);
const tmp = () => mkdtempSync(path.join(tmpdir(), 'agents-'));
const reponse = (json) => ({ ok: true, status: 200, headers: new Map([['content-type', 'application/json']]), json: async () => json, text: async () => JSON.stringify(json) });
const page = (html) => ({ ok: true, status: 200, headers: { get: () => 'text/html' }, text: async () => html });

const conf = {
  modele: 'test',
  commercial: {
    premiersContactsParJour: 2, relanceApresJours: 7, maxRelances: 1, reponseAutomatique: false,
    expediteur: { nom: 'Éditeur', email: 'contact@estimation-arras.fr' },
    offre: { nom: 'Partenariat agence', resume: 'une présentation de votre agence', prixMensuelHT: 49, essaiMois: 2 },
  },
  facturation: {
    active: true, prefixe: 'F', delaiPaiementJours: 30,
    vendeur: { nom: 'Jean Test', structure: 'Entrepreneur individuel', siret: '12345678900011', adresse: '1 rue de la Paix, 62000 Arras', email: 'factures@example.org', iban: 'FR76 0000 0000 0000', bic: 'TESTFRPP', mentionTva: 'TVA non applicable, art. 293 B du CGI' },
  },
};

// Faux client Anthropic : renvoie les réponses prévues, dans l'ordre.
function fauxClient(reponses) {
  const appels = [];
  return {
    appels,
    beta: { messages: { create: async (p) => { appels.push(p); const r = reponses.shift(); return typeof r === 'function' ? r(p) : r; } } },
  };
}
const texte = (t, extra = {}) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: t }], usage: { input_tokens: 100, output_tokens: 50 }, ...extra });

// --- Briques ---------------------------------------------------------------

test('nombres : formats français', () => {
  assert.deepEqual(nombres('1 960 €/m², 3,2 %, 2 410 et 15'), [1960, 3.2, 2410, 15]);
  assert.deepEqual(chiffresNonSources('Prix : 1 960 €/m² en 2025, 3 pièces, mais 2 999 €.', ['médiane 1 960 €/m²']), [2999]);
});

test('markdown : échappement et liens sûrs', () => {
  const h = markdownEnHtml('## Titre <b>\n\nTexte **gras** [ok](/prix.html) [ext](https://ex.fr/a) [mal](javascript:alert(1))\n\n- un\n- deux');
  assert.match(h, /<h2>Titre &lt;b&gt;<\/h2>/);
  assert.match(h, /<a href="\/prix.html">ok<\/a>/);
  assert.match(h, /rel="noopener nofollow">ext<\/a>/);
  assert.doesNotMatch(h, /javascript/);
  assert.match(h, /<ul>\n\s+<li>un<\/li>/);
});

test('état : chiffrement réversible, mauvaise clé refusée, jamais en clair si clé', () => {
  const c = chiffrer('{"a":1}', 'secret');
  assert.equal(dechiffrer(c, 'secret'), '{"a":1}');
  assert.throws(() => dechiffrer(c, 'autre'));
  const dossier = tmp();
  const e = etatVide();
  e.suppression.push('x@y.fr');
  sauverEtat(e, { dossier, cle: 'k' });
  assert.doesNotMatch(readFileSync(path.join(dossier, 'etat.json.enc'), 'utf8'), /x@y\.fr/);
  assert.deepEqual(chargerEtat({ dossier, cle: 'k' }).suppression, ['x@y.fr']);
  assert.throws(() => chargerEtat({ dossier, cle: '' }), /chiffré/);
});

test('PDF : structure et table des positions valides', () => {
  const b = pdf(new Page().texte(50, 800, 'Prix : 1 960 € — « été »'), { titre: 'T' });
  const s = b.toString('latin1');
  assert.ok(s.startsWith('%PDF-1.4'));
  assert.ok(s.endsWith('%%EOF\n'));
  const start = Number(s.match(/startxref\n(\d+)/)[1]);
  assert.ok(s.slice(start).startsWith('xref'));
  for (const [i, off] of [...s.slice(start).matchAll(/(\d{10}) 00000 n/g)].entries()) assert.ok(s.slice(Number(off[1])).startsWith(`${i + 1} 0 obj`));
  assert.ok(s.includes('\x80')); // « € » en WinAnsi
});

test('Claude : JSON, repli serveur selon le modèle, refus signalé', async () => {
  const fc = fauxClient([texte('{"a":1}'), { stop_reason: 'refusal', content: [], stop_details: { category: 'cyber' }, usage: {} }]);
  const c = creerClaude({ client: fc, modele: 'claude-opus-5-5' });
  assert.deepEqual(await c.json({ system: 's', prompt: 'p', schema: {} }), { a: 1 });
  assert.equal(fc.appels[0].fallbacks, 'default');
  assert.equal(fc.appels[0].output_config.format.type, 'json_schema');
  await assert.rejects(c.json({ system: 's', prompt: 'p', schema: {} }), /Refus/);
  const fh = fauxClient([texte('{}')]);
  await creerClaude({ client: fh, modele: 'claude-haiku-5-5' }).json({ system: 's', prompt: 'p', schema: {} });
  assert.equal(fh.appels[0].fallbacks, undefined);
});

test('Claude : recherche web, reprise après pause, pages consultées', async () => {
  const fc = fauxClient([
    { stop_reason: 'pause_turn', content: [{ type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: 'https://a.fr/1', title: 'A' }] }], usage: {} },
    texte('Résumé', { content: [{ type: 'web_fetch_tool_result', content: { type: 'web_fetch_result', url: 'https://b.fr/2', content: { title: 'B' } } }, { type: 'text', text: 'Résumé' }] }),
  ]);
  const r = await creerClaude({ client: fc, modele: 'claude-opus-5-5' }).recherche({ system: 's', prompt: 'p' });
  assert.equal(r.texte, 'Résumé');
  assert.deepEqual(r.pages.map((x) => x.url), ['https://a.fr/1', 'https://b.fr/2']);
  assert.equal(fc.appels[1].messages.at(-1).role, 'assistant');
  const fetchOutil = fc.appels[0].tools.find((t) => t.name === 'web_fetch');
  assert.equal(fetchOutil.max_content_tokens, 6000);
  const fs = fauxClient([texte('ok')]);
  await creerClaude({ client: fs, modele: 'claude-opus-5-5' }).recherche({ system: 's', prompt: 'p', maxPages: 0 });
  assert.equal(fs.appels[0].tools.length, 1);
});

test('Claude : coût estimé, cache compris, et écart par étape', () => {
  const u = { appels: 2, entree: 1e6, cacheLu: 1e6, cacheEcrit: 0, sortie: 0, recherches: 10 };
  assert.equal(coutEstime(u, 'claude-opus-5-5').toFixed(2), '4.50');
  assert.deepEqual(ecartUsage(u, { ...u, appels: 1, recherches: 4 }), { appels: 1, entree: 0, cacheLu: 0, cacheEcrit: 0, sortie: 0, recherches: 6 });
});

test('messagerie : simulation, opposition, appel Brevo', async () => {
  const etat = etatVide();
  const sim = creerMessagerie({ etat, expediteur: conf.commercial.expediteur, reel: false });
  assert.deepEqual(await sim.envoyer({ a: 'A@b.fr', sujet: 's', texte: 't' }), { envoye: true, simule: true });
  etat.suppression.push('stop@b.fr');
  assert.equal((await sim.envoyer({ a: 'stop@b.fr', sujet: 's', texte: 't' })).envoye, false);
  let corps;
  const reel = creerMessagerie({ etat, expediteur: conf.commercial.expediteur, reel: true, cle: 'k', fetch: async (u, o) => { corps = JSON.parse(o.body); return { ok: true, json: async () => ({ messageId: 'm1' }) }; } });
  await reel.envoyer({ a: 'c@d.fr', sujet: 's', texte: 't', pieceJointe: { nom: 'f.pdf', contenu: Buffer.from('x') } });
  assert.equal(corps.headers['List-Unsubscribe'], '<mailto:contact@estimation-arras.fr?subject=STOP>');
  assert.equal(corps.attachment[0].content, 'eA==');
  assert.throws(() => creerMessagerie({ etat, expediteur: conf.commercial.expediteur, reel: true, cle: '' }), /BREVO/);
});

// --- Analyste ----------------------------------------------------------------

test('analyste : faits complets et chiffres tirés des données', async () => {
  const p = faitsArras.find((f) => f.id === 'prix-maison');
  assert.match(p.texte, /1\s960\s€\/m²/);
  assert.match(faitsArras.find((f) => f.id === 'volume-maison').texte, /maisons ont été vendues/);
  for (const id of listeVilles()) {
    const v = await chargerVille(id);
    for (const f of genererFaits(v, [resumeVille(arras)])) {
      assert.doesNotMatch(f.texte, /undefined|NaN|null|Infinity/, `${id} ${f.id}`);
      assert.ok(f.source && f.poids >= 1);
    }
  }
});

// --- Rédacteur ---------------------------------------------------------------

const actus = { texte: 'Taux moyen des crédits immobiliers : 3,15 % en novembre (Observatoire).', pages: [{ url: 'https://obs.example/taux', titre: 'Taux de novembre' }] };
const corpsValide = (n = 80) => `La médiane des maisons atteint 1 960 €/m² à Arras. ${'Le marché reste actif dans le secteur. '.repeat(n)}\n\n## Les taux\n\nLes taux sont à 3,15 % selon [l'observatoire](https://obs.example/taux). Voir les [prix par commune](/prix-immobilier-arras.html).`;

test('rédacteur : choix des faits, rotation et exclusion des faits récents', () => {
  const choix = choisirFaits(faitsArras, [{ date: '2026-12-10', faits: ['prix-maison', 'evolution-maison'] }], '2026-12-18');
  assert.ok(!choix.some((f) => ['prix-maison', 'evolution-maison'].includes(f.id)));
  assert.notEqual(choisirFaits(faitsArras, [], '2026-12-18')[0].id, choisirFaits(faitsArras, [], '2026-12-19')[0].id);
  assert.equal(slugifier("Prix à Arras : l'été 2026 !"), 'prix-a-arras-l-ete-2026');
});

test('rédacteur : chiffre inventé ou lien inconnu → brouillon', () => {
  const internes = pagesInternes(arras.config);
  const base = { titre: 'Prix des maisons à Arras : où en est le marché ?', description: 'Prix médian des maisons à Arras, évolution sur un an et effet des taux de crédit : les chiffres des ventes réelles du secteur, décryptés.', corps: corpsValide(), sources_utilisees: ['https://obs.example/taux'] };
  assert.deepEqual(verifierArticle(base, { faits: faitsArras, actualites: actus, internes }), []);
  const p = verifierArticle({ ...base, corps: `${base.corps} Les prix vont grimper de 7,5 %. [x](https://inconnu.fr) [y](/nulle-part.html)` }, { faits: faitsArras, actualites: actus, internes });
  assert.ok(p.some((x) => /7\.5/.test(x)));
  assert.ok(p.some((x) => /inconnu\.fr/.test(x)));
  assert.ok(p.some((x) => /nulle-part/.test(x)));
});

test('rédacteur : article publié puis rendu dans le site', async () => {
  const fc = fauxClient([texte(JSON.stringify({ titre: 'Prix des maisons à Arras : où en est le marché ?', description: 'Prix médian des maisons à Arras, évolution sur un an et effet des taux de crédit : les chiffres des ventes réelles du secteur, décryptés.', slug: 'Prix maisons Arras décembre', corps: corpsValide(), faits_utilises: ['prix-maison', 'inexistant'], sources_utilisees: ['https://obs.example/taux'] }))]);
  const claude = creerClaude({ client: fc, modele: 'claude-opus-5-5' });
  const a = await redigerArticle({ ville: arras, faits: faitsArras, actualites: actus, articles: [], claude, date: '2026-12-18' });
  assert.equal(a.statut, 'publie', a.problemes.join(' ; '));
  assert.equal(a.slug, 'prix-maisons-arras-decembre');
  assert.deepEqual(a.faits, ['prix-maison']);
  assert.match(fc.appels[0].messages[0].content, /\[prix-maison\]/);

  const index = '<!-- seo:prix -->\n<!-- /seo:prix --><!-- seo:preuve --><!-- /seo:preuve -->';
  const files = buildSite({ config: arras.config, stats: arras.stats, tendance: arras.tendance, actualites: [a, { ...a, slug: 'brouillon', statut: 'brouillon' }], indexHtml: index });
  const html = files['actualites/prix-maisons-arras-decembre.html'];
  assert.match(html, /"@type":"NewsArticle"/);
  assert.match(html, /<h2 id="les-taux">Les taux<\/h2>/);
  assert.match(html, /rel="noopener nofollow">Taux de novembre<\/a>/);
  assert.match(files['actualites.html'], /Prix des maisons à Arras/);
  assert.equal(files['actualites/brouillon.html'], undefined);
  assert.match(files['sitemap.xml'], /actualites\/prix-maisons-arras-decembre\.html/);
  assert.match(files['prix-immobilier-arras.html'], /href="\/actualites.html">Actualités/);
  const sans = buildSite({ config: arras.config, stats: arras.stats, tendance: arras.tendance, indexHtml: index });
  assert.doesNotMatch(sans['prix-immobilier-arras.html'], /actualites/);
});

// --- Commercial --------------------------------------------------------------

test('collecte : annuaire officiel, OSM, fusion, enregistrement', async () => {
  const etab = { siret: '11100000000011', adresse: '1 PLACE DES HEROS 62000 ARRAS', code_postal: '62000', commune: '62041', etat_administratif: 'A', activite_principale: '68.31Z', liste_enseignes: ['AGENCE DU BEFFROI'] };
  const api = { total_pages: 1, results: [
    { siren: '111', nature_juridique: '5499', nom_complet: 'SARL IMMO DU BEFFROI', nom_raison_sociale: 'IMMO DU BEFFROI', matching_etablissements: [etab, { ...etab, siret: '11100000000029' }, { ...etab, siret: '11100000000037', adresse: '2 RUE X', activite_principale: '68.32A' }] },
    { siren: '222', nature_juridique: '1000', complements: { est_entrepreneur_individuel: true }, nom_complet: 'JEANNE MARTIN', matching_etablissements: [{ ...etab, siret: '22200000000011', adresse: '3 RUE Y' }] },
    { siren: '333', nature_juridique: '9220', nom_complet: 'HABITAT SOCIAL', matching_etablissements: [{ ...etab, siret: '33300000000011', adresse: '4 RUE Z' }] },
  ] };
  let url;
  const ag = await agencesSirene('62041', { fetch: async (u) => { url = u; return reponse(api); } });
  assert.match(url, /activite_principale=68\.31Z&code_commune=62041&etat_administratif=A/);
  assert.equal(ag[0].nom, 'Agence Du Beffroi');
  assert.equal(ag.length, 1); // doublon, syndic, entrepreneur individuel et association écartés
  const f = fusionner(ag, [{ cle: 'osm:node/1', nom: 'Agence du Beffroi', email: 'contact@beffroi.fr', site: 'https://beffroi.fr', codePostal: '62000' }, { cle: 'osm:node/2', nom: 'Autre Immo', email: '', site: '' }]);
  assert.equal(f.length, 1);
  assert.equal(f[0].email, 'contact@beffroi.fr');
  const etat = etatVide();
  assert.equal(enregistrerProspects(etat, f, { ville: 'arras', date: '2026-12-18' }), 1);
  assert.equal(enregistrerProspects(etat, f, { ville: 'arras', date: '2026-12-19' }), 0);
  assert.equal(etat.prospects['11100000000011'].statut, 'a_contacter');
});

test('e-mails : extraction, choix, vérification de la recherche', async () => {
  assert.deepEqual(extraireEmails('contact&#64;agence.fr logo@2x.png info [at] agence.fr noreply@agence.fr'), ['contact@agence.fr', 'info@agence.fr']);
  assert.equal(choisirEmail(['jean@gmail.com', 'contact@agence.fr'], 'https://www.agence.fr'), 'contact@agence.fr');
  const site = async (u) => page(u.includes('contact') ? '<a href="mailto:bonjour@beffroi.fr">écrire</a>' : '<p>Accueil</p>');
  assert.equal((await trouverEmail({ nom: 'B', site: 'https://beffroi.fr' }, { fetch: site })).email, 'bonjour@beffroi.fr');
  // Adresse « trouvée » par Claude mais absente de la page citée : rejetée.
  const claude = { recherche: async () => ({ texte: 'SITE: AUCUN\nEMAIL: fausse@x.fr\nPAGE: https://annuaire.fr/x', pages: [] }) };
  assert.equal(await trouverEmail({ nom: 'X' }, { fetch: async () => page('rien'), claude }), null);
  const claude2 = { recherche: async () => ({ texte: 'SITE: AUCUN\nEMAIL: vraie@x.fr\nPAGE: https://annuaire.fr/x', pages: [] }) };
  assert.equal((await trouverEmail({ nom: 'X' }, { fetch: async () => page('écrire à vraie@x.fr'), claude: claude2 })).email, 'vraie@x.fr');
});

function etatProspects() {
  const etat = etatVide();
  const p = (cle, email, statut, extra = {}) => ({ cle, nom: `Agence ${cle}`, email, statut, ville: 'arras', insee: '62041', creeLe: '2026-12-01', relances: 0, historique: [], ...extra });
  Object.assign(etat.prospects, {
    a: p('a', 'a@ag.fr', 'a_contacter'), b: p('b', 'b@ag.fr', 'a_contacter'), c: p('c', 'c@ag.fr', 'a_contacter'),
    d: p('d', 'a@ag.fr', 'a_contacter'), // même boîte que « a »
    r: p('r', 'r@ag.fr', 'contacte', { dernierContact: '2026-12-10' }),
    s: p('s', 'stop@ag.fr', 'a_contacter'),
  });
  etat.suppression.push('stop@ag.fr');
  return etat;
}

test('prospection : planning, limite, doublons, opposition, relance', () => {
  const plan = planifier(etatProspects(), { date: '2026-12-18', limite: 2, relanceApresJours: 7, maxRelances: 1 });
  assert.deepEqual(plan.map((x) => `${x.type}:${x.p.cle}`), ['relance:r', 'premier:a', 'premier:b']);
  const plan2 = planifier(etatProspects(), { date: '2026-12-18', limite: 10, relanceApresJours: 7, maxRelances: 1 });
  assert.ok(!plan2.some((x) => ['d', 's'].includes(x.p.cle)));
  assert.ok(!planifier(etatProspects(), { date: '2026-12-15', limite: 0, relanceApresJours: 7, maxRelances: 1 }).length);
});

test('prospection : e-mail Claude contrôlé, simulation sans effet, envoi réel', async () => {
  const faits = faitsArras.filter((f) => f.id === 'prix-maison');
  const p = { nom: 'Agence A', adresse: 'Arras' };
  const invente = { json: async () => ({ sujet: 'Partenariat', texte: 'Le marché a progressé de 37 % !' }), modele: 'x' };
  assert.equal((await redigerEmail({ p, config: arras.config, faits, offre: conf.commercial.offre, type: 'premier', claude: invente })).auteur, 'modele');
  const bon = { json: async () => ({ sujet: 'Demandes d\'estimation à Arras', texte: 'Bonjour, prix médian 1 960 €/m². Intéressé ?' }), modele: 'x' };
  assert.equal((await redigerEmail({ p, config: arras.config, faits, offre: conf.commercial.offre, type: 'premier', claude: bon })).auteur, 'x');

  const villes = { arras: { ...arras, faits: { faits: faitsArras } } };
  const etat = etatProspects();
  const sim = creerMessagerie({ etat, expediteur: conf.commercial.expediteur, reel: false });
  const r1 = await prospecter({ etat, villes, messagerie: sim, claude: null, conf, date: '2026-12-18' });
  assert.equal(r1.premiers, 2);
  assert.equal(etat.prospects.a.statut, 'a_contacter');
  assert.match(etat.boiteEnvoi[0].texte, /répondez simplement « STOP »/);
  assert.match(etat.boiteEnvoi.find((m) => m.a === 'a@ag.fr').texte, /Arras/);
  const r2 = await prospecter({ etat, villes, messagerie: sim, claude: null, conf, date: '2026-12-19' });
  assert.equal(r2.premiers, 1); // a et b déjà prévisualisés : reste c

  const etat2 = etatProspects();
  const reel = creerMessagerie({ etat: etat2, expediteur: conf.commercial.expediteur, reel: true, cle: 'k', fetch: async () => ({ ok: true, json: async () => ({}) }) });
  await prospecter({ etat: etat2, villes, messagerie: reel, claude: null, conf, date: '2026-12-18' });
  assert.equal(etat2.prospects.a.statut, 'contacte');
  assert.equal(etat2.prospects.r.relances, 1);
});

test('réponses : opposition, intérêt, acceptation', async () => {
  assert.equal(classerSimple('Merci de ne plus nous contacter').categorie, 'stop');
  const etat = etatProspects();
  for (const k of ['a', 'b', 'c']) etat.prospects[k].statut = 'contacte';
  const sim = creerMessagerie({ etat, expediteur: conf.commercial.expediteur, reel: false });
  const classement = { 'a@ag.fr': { categorie: 'stop' }, 'b@ag.fr': { categorie: 'interesse' }, 'c@ag.fr': { categorie: 'accepte', raison_sociale: 'SARL C', adresse_facturation: '2 rue X, 62000 Arras', siret: '222', email_facturation: 'compta@ag.fr' } };
  const claude = { json: async ({ prompt }) => ({ resume: 'r', reponse: '', raison_sociale: '', adresse_facturation: '', siret: '', email_facturation: '', ...classement[prompt.match(/de:(\S+)/)[1]] }) };
  const messages = Object.keys(classement).map((de, i) => ({ id: `m${i}`, de, sujet: 'Re', texte: `de:${de}` }));
  messages.push({ id: 'inconnu', de: 'x@ailleurs.fr', sujet: 's', texte: 'de:x@ailleurs.fr' });
  const r = await traiterReponses({ etat, messages, claude, messagerie: sim, conf, villes: { arras }, date: '2026-12-18' });
  assert.ok(etat.suppression.includes('a@ag.fr'));
  assert.equal(etat.prospects.b.statut, 'interesse');
  assert.match(etat.boiteEnvoi.find((m) => m.a === 'b@ag.fr').texte, /49 € HT par mois/);
  assert.equal(etat.prospects.c.statut, 'client');
  assert.equal(etat.prospects.c.client.finEssai, '2027-02-18');
  assert.equal(etat.prospects.c.client.email, 'compta@ag.fr');
  assert.equal(r.alertes.length, 2);
  // Déjà traités : rien ne se repasse.
  const r2 = await traiterReponses({ etat, messages, claude, messagerie: sim, conf, villes: { arras }, date: '2026-12-19' });
  assert.equal(Object.values(r2.bilan).reduce((s, x) => s + x, 0), 0);
});

test('facturation : mois facturé, numérotation, PDF, simulation, relances', async () => {
  const client = { prixMensuelHT: 49, finEssai: '2027-02-18' };
  assert.equal(moisAFacturer(client, '2027-03-01'), null); // essai en cours au 1er février
  assert.equal(moisAFacturer(client, '2027-04-01'), '2027-03');
  assert.deepEqual(vendeurIncomplet({ nom: 'x' }), ['siret', 'adresse', 'email', 'iban']);

  const etat = etatProspects();
  etat.prospects.c.statut = 'client';
  etat.prospects.c.client = { ...client, raisonSociale: 'SARL C', adresse: '2 rue X, 62000 Arras', siret: '222', email: 'compta@ag.fr' };
  const sim = creerMessagerie({ etat, expediteur: conf.commercial.expediteur, reel: false });
  assert.equal((await facturer({ etat, messagerie: sim, conf, date: '2027-04-01' })).statut, 'simulation');
  assert.equal(etat.factures.length, 0);
  assert.equal((await facturer({ etat, messagerie: sim, conf: { ...conf, facturation: { ...conf.facturation, active: false } }, date: '2027-04-01' })).statut, 'inactive');

  const envois = [];
  const reel = creerMessagerie({ etat, expediteur: conf.commercial.expediteur, reel: true, cle: 'k', fetch: async (u, o) => { envois.push(JSON.parse(o.body)); return { ok: true, json: async () => ({}) }; } });
  await facturer({ etat, messagerie: reel, conf, date: '2027-04-01' });
  await facturer({ etat, messagerie: reel, conf, date: '2027-04-02' }); // pas de doublon
  await facturer({ etat, messagerie: reel, conf, date: '2027-05-01' });
  assert.deepEqual(etat.factures.map((f) => f.numero), ['F2027-0001', 'F2027-0002']);
  assert.equal(etat.factures[0].statut, 'envoyee');
  const pdfTexte = Buffer.from(envois[0].attachment[0].content, 'base64').toString('latin1');
  for (const m of ['F2027-0001', 'SARL C', '12345678900011', '293 B', '40 \x80', 'IBAN']) assert.ok(pdfTexte.includes(m), m);
  assert.ok(factureEnPdf(etat.factures[0], conf.facturation.vendeur).length > 1000);

  await relancerFactures({ etat, messagerie: reel, conf, date: '2027-05-02' });
  assert.equal(etat.factures[0].relances.length, 1);
  await relancerFactures({ etat, messagerie: reel, conf, date: '2027-05-10' });
  assert.equal(etat.factures[0].relances.length, 1);
  await relancerFactures({ etat, messagerie: reel, conf, date: '2027-05-17' });
  const { alertes } = await relancerFactures({ etat, messagerie: reel, conf, date: '2027-06-20' });
  assert.equal(alertes.length, 1);
});

test('relation : bulletin mensuel une fois par mois, clientes seulement', async () => {
  const etat = etatProspects();
  etat.prospects.c.statut = 'client';
  etat.prospects.c.client = { email: 'compta@ag.fr' };
  const reel = creerMessagerie({ etat, expediteur: conf.commercial.expediteur, reel: true, cle: 'k', fetch: async () => ({ ok: true, json: async () => ({}) }) });
  const villes = { arras: { ...arras, faits: { faits: faitsArras } } };
  assert.equal((await envoyerBulletins({ etat, villes, messagerie: reel, date: '2027-01-02' })).envoyes, 1);
  assert.equal((await envoyerBulletins({ etat, villes, messagerie: reel, date: '2027-01-03' })).envoyes, 0);
  assert.equal((await envoyerBulletins({ etat, villes, messagerie: reel, date: '2027-01-15' })).envoyes, 0);
});

test('rédacteur : veille récente, sources consultées et actualités déjà traitées écartées', async () => {
  const bloc = (t, d, u) => `TITRE: ${t}\nDATE: ${d}\nURL: ${u}\nRESUME: Résumé.\nCHIFFRES: AUCUN`;
  const reponse = [bloc('Taux en baisse', '2026-12-17', 'https://a.fr/taux'), bloc('Vieille info', '2026-10-01', 'https://a.fr/vieux'), bloc('Non lue', '2026-12-17', 'https://b.fr/x'), bloc('Déjà vue', '2026-12-18', 'https://a.fr/deja')].join('\n\n');
  assert.equal(lireVeille(reponse).length, 4);
  const fc = fauxClient([texte(reponse, { content: [{ type: 'web_search_tool_result', content: ['https://a.fr/taux', 'https://a.fr/vieux', 'https://a.fr/deja'].map((url) => ({ type: 'web_search_result', url, title: url })) }, { type: 'text', text: reponse }] })]);
  const claude = creerClaude({ client: fc, modele: 'claude-opus-5-5' });
  const v = await veille({ claude, date: '2026-12-18', ville: arras, theme: { rubrique: 'credit', consigne: () => 'les taux', recul: 4 }, dejaTraitees: ['https://a.fr/deja'] });
  assert.deepEqual(v.items.map((x) => x.url), ['https://a.fr/taux']);
});
