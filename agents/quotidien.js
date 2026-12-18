// Tournée quotidienne des trois agents (lancée chaque matin par GitHub Actions,
// .github/workflows/agents.yml) :
//   1. analyste    : faits DVF de chaque ville (gratuit, sans IA) ;
//   2. rédacteur   : un article par ville active, puis régénération du site ;
//   3. commercial  : collecte des agences (le lundi), recherche d'e-mails,
//                    lecture des réponses, prospection, bulletins, factures ;
//   4. rapport     : résumé envoyé au propriétaire.
// Chaque étape est indépendante : une panne n'arrête pas les suivantes.
//
//   node agents/quotidien.js [--seulement analyste,redacteur,commercial]

import { appendFileSync } from 'node:fs';
import { buildVille } from '../scripts/build-ville.js';
import { analyser } from './analyste.js';
import { collecter } from './commercial/collecte.js';
import { completerEmails } from './commercial/emails.js';
import { facturer, relancerFactures } from './commercial/facturation.js';
import { prospecter } from './commercial/prospection.js';
import { envoyerBulletins } from './commercial/relation.js';
import { lireImap, traiterReponses } from './commercial/reponses.js';
import conf from './config.js';
import { coutEstime, creerClaude, ecartUsage } from './lib/claude.js';
import { creerMessagerie } from './lib/email.js';
import { chargerEtat, sauverEtat } from './lib/etat.js';
import { chargerVille } from './lib/villes.js';
import { redigerDuJour } from './redacteur.js';

const args = process.argv.slice(2);
const i = args.indexOf('--seulement');
const etapes = new Set(i >= 0 ? args[i + 1].split(',') : ['analyste', 'redacteur']);
const date = process.env.AGENTS_DATE || new Date().toISOString().slice(0, 10);
const rapport = [];
const alertes = [];
let publie = false;
const coutsEtapes = [];

async function etape(nom, f) {
  const avant = claude ? { ...claude.usage } : null;
  try {
    await f();
  } catch (e) {
    alertes.push(`Étape « ${nom} » en échec : ${e.message}`);
    console.error(`[${nom}]`, e);
  }
  if (avant) {
    const u = ecartUsage(claude.usage, avant);
    if (u.appels) coutsEtapes.push(`${nom} ${coutEstime(u, claude.modele).toFixed(2)} $ (${u.appels} appels, ${u.recherches} rech., ${Math.round((u.entree + u.cacheLu + u.cacheEcrit) / 1000)}k tokens lus)`);
  }
}

const etat = chargerEtat();
const claude = creerClaude({ modele: conf.modele });
if (!claude) rapport.push('Claude : pas de clé API (ANTHROPIC_API_KEY) — rédaction désactivée, e-mails en modèle de texte.');
const messagerie = creerMessagerie({ etat, expediteur: conf.commercial.expediteur, reel: conf.commercial.envoiReel });
rapport.push(`Envoi d'e-mails : ${messagerie.reel ? 'RÉEL' : 'simulé (relisez la boîte d\'envoi : node agents/commercial.js apercu)'}`);

if (etapes.has('analyste')) {
  await etape('analyste', async () => {
    const b = await analyser([], { aujourdhui: date });
    rapport.push(`Analyste : ${b.reduce((s, x) => s + x.faits, 0)} faits sur ${b.length} villes.`);
  });
}

if (etapes.has('redacteur') && claude) {
  await etape('rédacteur', async () => {
    const b = await redigerDuJour({ claude, etat, villes: conf.villesActives, date, actualites: conf.redacteur.actualites, maxRecherches: conf.redacteur.maxRecherches, parJour: conf.redacteur.articlesParVilleParJour });
    for (const x of b) {
      if (x.statut === 'publie') publie = true;
      rapport.push(`Rédacteur ${x.ville} : ${x.statut}${x.rubrique ? ` [${x.rubrique}]` : ''}${x.titre ? ` — « ${x.titre} »` : ''}${x.problemes?.length ? ` (${x.problemes.join(' ; ')})` : ''}`);
    }
    if (publie) {
      for (const id of conf.villesActives) await buildVille(id, id === 'arras' ? { sortie: 'site' } : {});
    }
  });
}

if (etapes.has('commercial')) {
  const villes = {};
  for (const id of conf.villesActives) villes[id] = await chargerVille(id);
  const lundi = new Date(`${date}T00:00:00Z`).getUTCDay() === 1;

  await etape('collecte', async () => {
    for (const id of conf.villesActives) {
      etat.collecteIncomplete ??= {};
      const connus = Object.values(etat.prospects).some((p) => p.ville === id);
      if (connus && !lundi && !etat.collecteIncomplete[id]) continue;
      const r = await collecter({ etat, ville: villes[id], date });
      etat.collecteIncomplete[id] = r.echecs.length > 0; // reprise le lendemain
      rapport.push(`Collecte ${id} : ${r.trouvees} agences, dont ${r.nouvelles} nouvelles${r.echecs.length ? ` (communes à reprendre : ${r.echecs.join(', ')})` : ''}.`);
    }
  });
  await etape('e-mails', async () => {
    const r = await completerEmails({ etat, claude, limite: conf.commercial.recherchesEmailParJour, date });
    if (r.cherches) rapport.push(`Recherche d'e-mails : ${r.trouves} trouvés sur ${r.cherches} agences.`);
  });
  await etape('réponses', async () => {
    const e = process.env;
    if (!e.IMAP_HOTE || !e.IMAP_UTILISATEUR || !e.IMAP_MOT_DE_PASSE) return;
    const messages = await lireImap({ hote: e.IMAP_HOTE, port: Number(e.IMAP_PORT || 993), utilisateur: e.IMAP_UTILISATEUR, motDePasse: e.IMAP_MOT_DE_PASSE });
    const r = await traiterReponses({ etat, messages, claude, messagerie, conf, villes, date });
    const n = Object.entries(r.bilan).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`).join(', ');
    if (n) rapport.push(`Réponses : ${n}.`);
    alertes.push(...r.alertes);
  });
  await etape('prospection', async () => {
    const r = await prospecter({ etat, villes, messagerie, claude, conf, date });
    rapport.push(`Prospection : ${r.premiers} premiers contacts, ${r.relances} relances${r.erreurs ? `, ${r.erreurs} erreurs` : ''}${messagerie.reel ? '' : ' (simulés)'}.`);
  });
  await etape('bulletins', async () => {
    const r = await envoyerBulletins({ etat, villes, messagerie, date });
    if (r.envoyes) rapport.push(`Bulletins mensuels : ${r.envoyes}.`);
  });
  await etape('facturation', async () => {
    const r = await facturer({ etat, messagerie, conf, date });
    if (r.statut !== 'inactive') rapport.push(`Facturation : ${r.statut}, ${r.emises} facture(s).`);
    const rel = await relancerFactures({ etat, messagerie, conf, date });
    alertes.push(...rel.alertes);
  });
  const ps = Object.values(etat.prospects);
  const parStatut = ps.reduce((o, p) => ({ ...o, [p.statut]: (o[p.statut] ?? 0) + 1 }), {});
  rapport.push(`Fichier agences : ${ps.length} (${Object.entries(parStatut).map(([k, v]) => `${v} ${k}`).join(', ') || 'vide'}).`);
}

if (claude) rapport.push(`Coût Claude du jour : ~${coutEstime(claude.usage, claude.modele).toFixed(2)} $ (${claude.usage.appels} appels, ${claude.usage.recherches} recherches web)${coutsEtapes.length ? ` — ${coutsEtapes.join(' ; ')}` : ''}.`);
const texte = `Rapport des agents — ${date}\n\n${rapport.map((l) => `- ${l}`).join('\n')}${alertes.length ? `\n\nÀ TRAITER :\n${alertes.map((l) => `- ${l}`).join('\n')}` : ''}\n`;
console.log(texte);
etat.journal.push({ date, rapport, alertes });

if (conf.commercial.proprietaire && process.env.BREVO_API_KEY) {
  // Le rapport part toujours pour de vrai (il n'est adressé qu'à vous).
  const interne = creerMessagerie({ etat, expediteur: conf.commercial.expediteur, reel: true });
  await etape('rapport', () => interne.envoyer({ a: conf.commercial.proprietaire, sujet: `Agents ${date}${alertes.length ? ` — ${alertes.length} point(s) à traiter` : ''}`, texte, interne: true }));
}
sauverEtat(etat);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`\n${texte}\`\`\`\n`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `publie=${publie}\n`);
