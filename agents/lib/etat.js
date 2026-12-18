// État des agents : prospects, échanges, liste d'opposition, factures, boîte
// d'envoi simulée. Le dépôt étant public, cet état n'est jamais versionné en
// clair : en local il vit dans .agents-etat/ (ignoré par git) ; sur GitHub il
// est chiffré (AES-256-GCM, clé = secret AGENTS_ETAT_CLE) et poussé sur la
// branche « agents-etat ».

import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const DOSSIER = process.env.AGENTS_ETAT_DIR || '.agents-etat';

export const etatVide = () => ({
  version: 1,
  prospects: {}, // clé : siret (ou id osm)
  suppression: [], // e-mails qui ne doivent plus jamais recevoir de message
  envois: [], // journal : {date, a, siret, type, sujet, simule}
  boiteEnvoi: [], // derniers messages simulés (relecture avant envoi réel)
  messagesTraites: [], // identifiants des réponses déjà lues
  factures: [],
  compteurs: {}, // numérotation des factures par année
  actualites: {}, // date → {texte, pages}
  journal: [], // résumé de chaque exécution
});

export function chiffrer(texte, cle) {
  const sel = randomBytes(16);
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', scryptSync(cle, sel, 32), iv);
  const data = Buffer.concat([c.update(texte, 'utf8'), c.final()]);
  return JSON.stringify({ v: 1, sel: sel.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') });
}

export function dechiffrer(contenu, cle) {
  const o = JSON.parse(contenu);
  const d = createDecipheriv('aes-256-gcm', scryptSync(cle, Buffer.from(o.sel, 'base64'), 32), Buffer.from(o.iv, 'base64'));
  d.setAuthTag(Buffer.from(o.tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(o.data, 'base64')), d.final()]).toString('utf8');
}

const fichiers = (dossier) => ({ clair: path.join(dossier, 'etat.json'), chiffre: path.join(dossier, 'etat.json.enc') });

export function chargerEtat({ dossier = DOSSIER, cle = process.env.AGENTS_ETAT_CLE } = {}) {
  const f = fichiers(dossier);
  let brut = null;
  if (cle && existsSync(f.chiffre)) brut = dechiffrer(readFileSync(f.chiffre, 'utf8'), cle);
  else if (existsSync(f.clair)) brut = readFileSync(f.clair, 'utf8');
  else if (existsSync(f.chiffre)) throw new Error(`${f.chiffre} est chiffré : définir AGENTS_ETAT_CLE`);
  return { ...etatVide(), ...(brut ? JSON.parse(brut) : {}) };
}

export function sauverEtat(etat, { dossier = DOSSIER, cle = process.env.AGENTS_ETAT_CLE } = {}) {
  mkdirSync(dossier, { recursive: true });
  // On ne garde que l'historique utile (taille du fichier maîtrisée).
  etat.boiteEnvoi = etat.boiteEnvoi.slice(-60);
  etat.journal = etat.journal.slice(-120);
  etat.messagesTraites = etat.messagesTraites.slice(-2000);
  const dates = Object.keys(etat.actualites).sort();
  for (const d of dates.slice(0, -14)) delete etat.actualites[d];
  const texte = JSON.stringify(etat, null, 1);
  const f = fichiers(dossier);
  if (cle) writeFileSync(f.chiffre, chiffrer(texte, cle));
  else writeFileSync(f.clair, texte);
}

// Lecture en clair pour vous : node agents/lib/etat.js [resume|complet]
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const etat = chargerEtat();
  if (process.argv[2] === 'complet') console.log(JSON.stringify(etat, null, 2));
  else {
    const p = Object.values(etat.prospects);
    const parStatut = p.reduce((o, x) => ({ ...o, [x.statut]: (o[x.statut] ?? 0) + 1 }), {});
    console.log({ prospects: p.length, parStatut, opposition: etat.suppression.length, envois: etat.envois.length, factures: etat.factures.length, dernieresExecutions: etat.journal.slice(-3) });
  }
}
