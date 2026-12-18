// Commandes manuelles de l'agent commercial (la tournée quotidienne passe par
// agents/quotidien.js). L'état est lu et réécrit à chaque commande.
//
//   node agents/commercial.js apercu [n]              derniers e-mails simulés
//   node agents/commercial.js agences [statut]        fichier des agences
//   node agents/commercial.js collecter [ville]       collecte immédiate
//   node agents/commercial.js opposer <email>         ajoute à la liste d'opposition
//   node agents/commercial.js client <cle> <raison sociale> | <adresse> [| <email>]
//   node agents/commercial.js resilier <cle> [date]   fin du partenariat
//   node agents/commercial.js factures                liste des factures
//   node agents/commercial.js payee <numero> [date]   facture réglée
//   node agents/commercial.js pdf <numero>            réécrit le PDF dans .agents-etat/

import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { collecter } from './commercial/collecte.js';
import { factureEnPdf, marquerPayee } from './commercial/facturation.js';
import conf from './config.js';
import { EMAIL } from './lib/email.js';
import { DOSSIER, chargerEtat, sauverEtat } from './lib/etat.js';
import { chargerVille } from './lib/villes.js';

const [cmd, ...a] = process.argv.slice(2);
const aujourdhui = new Date().toISOString().slice(0, 10);
const etat = chargerEtat();
const ajouterMois = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };

switch (cmd) {
  case 'apercu':
    for (const m of etat.boiteEnvoi.slice(-(Number(a[0]) || 5))) console.log(`\n=== ${m.date} → ${m.a}\nSujet : ${m.sujet}${m.pieceJointe ? `\nPièce jointe : ${m.pieceJointe}` : ''}\n\n${m.texte}`);
    break;
  case 'agences':
    for (const p of Object.values(etat.prospects).filter((x) => !a[0] || x.statut === a[0])) console.log(`${p.statut.padEnd(12)} ${p.cle.padEnd(16)} ${p.nom} — ${p.email || '(pas d\'e-mail)'} — ${p.adresse || p.commune || ''}`);
    break;
  case 'collecter':
    for (const id of a.length ? a : conf.villesActives) console.log(id, await collecter({ etat, ville: await chargerVille(id), date: aujourdhui }));
    break;
  case 'opposer': {
    const e = (a[0] ?? '').toLowerCase();
    if (!EMAIL.test(e)) throw new Error('Adresse invalide');
    if (!etat.suppression.includes(e)) etat.suppression.push(e);
    for (const p of Object.values(etat.prospects)) if (p.email === e) p.statut = 'oppose';
    console.log(`${e} ne recevra plus aucun message.`);
    break;
  }
  case 'client': {
    const p = etat.prospects[a[0]];
    if (!p) throw new Error(`Agence ${a[0]} inconnue (voir : node agents/commercial.js agences)`);
    const [raisonSociale, adresse, email] = a.slice(1).join(' ').split('|').map((s) => s.trim());
    if (!raisonSociale || !adresse) throw new Error('Usage : client <cle> <raison sociale> | <adresse> [| <email>]');
    p.statut = 'client';
    p.client = { debut: aujourdhui, finEssai: ajouterMois(aujourdhui, conf.commercial.offre.essaiMois), prixMensuelHT: conf.commercial.offre.prixMensuelHT, raisonSociale, adresse, siret: p.siret ?? '', email: email || p.email };
    console.log(p.client);
    break;
  }
  case 'resilier': {
    const p = etat.prospects[a[0]];
    if (!p?.client) throw new Error('Cliente inconnue');
    p.client.fin = a[1] ?? aujourdhui;
    p.statut = 'ancien_client';
    console.log(`Partenariat de ${p.nom} terminé le ${p.client.fin}.`);
    break;
  }
  case 'factures':
    for (const f of etat.factures) console.log(`${f.numero}  ${f.date}  ${f.client.raisonSociale.padEnd(30)} ${String(f.totalHT).padStart(7)} € HT  ${f.statut}${f.payeeLe ? ` le ${f.payeeLe}` : ''}`);
    break;
  case 'payee':
    console.log(marquerPayee(etat, a[0], a[1] ?? aujourdhui));
    break;
  case 'pdf': {
    const f = etat.factures.find((x) => x.numero === a[0]);
    if (!f) throw new Error('Facture introuvable');
    const out = path.join(DOSSIER, `${f.numero}.pdf`);
    writeFileSync(out, factureEnPdf(f, conf.facturation.vendeur));
    console.log(out);
    break;
  }
  default:
    console.log('Commandes : apercu, agences, collecter, opposer, client, resilier, factures, payee, pdf (détail en tête de agents/commercial.js)');
    process.exit(cmd ? 1 : 0);
}
sauverEtat(etat);
