// Facturation des agences partenaires : une facture par mois écoulé, après la
// période d'essai, numérotée sans trou (F2027-0001, F2027-0002…), envoyée en
// PDF, relancée si elle n'est pas payée à l'échéance. Le paiement (virement)
// se marque à la main : node agents/commercial.js payee F2027-0001
//
// Rien n'est facturé si la facturation n'est pas activée (AGENTS_FACTURATION=1)
// ou si les mentions obligatoires du vendeur sont incomplètes.

import { Page, pdf } from '../lib/pdf.js';

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const eur = (n) => `${n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} €`;
const dateFr = (iso) => iso.split('-').reverse().join('/');
const plusJours = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);

export function vendeurIncomplet(vendeur) {
  return ['nom', 'siret', 'adresse', 'email', 'iban'].filter((k) => !String(vendeur[k] ?? '').trim());
}

/** Mois (AAAA-MM) à facturer pour une cliente à la date donnée : le mois écoulé, s'il suit la fin de l'essai. */
export function moisAFacturer(client, date) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  const mois = d.toISOString().slice(0, 7);
  if (!client.prixMensuelHT || client.prixMensuelHT <= 0) return null;
  if (client.fin && client.fin < `${mois}-01`) return null; // résiliée avant ce mois
  if (client.finEssai > `${mois}-01`) return null; // essai pas terminé au début du mois
  return mois;
}

export function numeroSuivant(etat, prefixe, annee) {
  const n = (etat.compteurs[annee] ?? 0) + 1;
  etat.compteurs[annee] = n;
  return `${prefixe}${annee}-${String(n).padStart(4, '0')}`;
}

export function factureEnPdf(f, vendeur) {
  const pg = new Page();
  const g = 50;
  const d = 545;
  pg.texte(g, 790, 'FACTURE', { taille: 20, gras: true });
  pg.texte(d, 792, `N° ${f.numero}`, { taille: 11, gras: true, align: 'd' });
  pg.texte(d, 776, `Date : ${dateFr(f.date)}`, { align: 'd' });
  pg.texte(d, 762, `Échéance : ${dateFr(f.echeance)}`, { align: 'd' });

  let y = 720;
  pg.texte(g, y, 'Émetteur', { gras: true });
  for (const l of [vendeur.nom, vendeur.structure, ...vendeur.adresse.split(/\n|, (?=\d{5})/), `SIRET : ${vendeur.siret}`, vendeur.email].filter(Boolean)) pg.texte(g, (y -= 14), l);
  y = 720;
  pg.texte(320, y, 'Client', { gras: true });
  for (const l of [f.client.raisonSociale, ...f.client.adresse.split(/\n|, (?=\d{5})/), f.client.siret ? `SIRET : ${f.client.siret}` : ''].filter(Boolean)) pg.texte(320, (y -= 14), l);

  y = 560;
  pg.fond(g, y - 6, d - g, 20);
  pg.texte(g + 6, y, 'Désignation', { gras: true });
  pg.texte(390, y, 'Qté', { gras: true, align: 'd' });
  pg.texte(470, y, 'Prix unit. HT', { gras: true, align: 'd' });
  pg.texte(d - 6, y, 'Total HT', { gras: true, align: 'd' });
  for (const l of f.lignes) {
    y -= 24;
    pg.texte(g + 6, y, l.designation);
    pg.texte(390, y, String(l.quantite), { align: 'd' });
    pg.texte(470, y, eur(l.prixUnitaireHT), { align: 'd' });
    pg.texte(d - 6, y, eur(l.quantite * l.prixUnitaireHT), { align: 'd' });
  }
  pg.trait(g, y - 12, d, y - 12);
  y -= 32;
  pg.texte(470, y, 'Total HT', { gras: true, align: 'd' });
  pg.texte(d - 6, y, eur(f.totalHT), { gras: true, align: 'd' });
  y -= 16;
  pg.texte(470, y, 'Net à payer', { gras: true, align: 'd' });
  pg.texte(d - 6, y, eur(f.totalHT), { gras: true, align: 'd' });
  y -= 18;
  pg.texte(d - 6, y, vendeur.mentionTva, { taille: 9, align: 'd' });

  y = 300;
  const mentions = [
    'Nature de l\'opération : prestation de services.',
    `Paiement par virement avant le ${dateFr(f.echeance)} — IBAN : ${vendeur.iban}${vendeur.bic ? ` — BIC : ${vendeur.bic}` : ''}.`,
    `Référence à indiquer : ${f.numero}. Pas d'escompte pour paiement anticipé.`,
    'Pénalités de retard : trois fois le taux d\'intérêt légal, exigibles dès le lendemain de l\'échéance.',
    'Indemnité forfaitaire pour frais de recouvrement en cas de retard : 40 € (art. L441-10 du Code de commerce).',
  ];
  for (const m of mentions) pg.texte(g, (y -= 14), m, { taille: 8.5 });
  return pdf(pg, { titre: `Facture ${f.numero}` });
}

export function creerFacture({ etat, p, mois, conf, date }) {
  const [annee, m] = mois.split('-');
  const designation = `${conf.commercial.offre.nom} — ${MOIS[Number(m) - 1]} ${annee}`;
  const f = {
    numero: numeroSuivant(etat, conf.facturation.prefixe, date.slice(0, 4)),
    date,
    echeance: plusJours(date, conf.facturation.delaiPaiementJours),
    mois,
    cle: p.cle,
    client: { raisonSociale: p.client.raisonSociale, adresse: p.client.adresse, siret: p.client.siret, email: p.client.email },
    lignes: [{ designation, quantite: 1, prixUnitaireHT: p.client.prixMensuelHT }],
    totalHT: p.client.prixMensuelHT,
    statut: 'a_envoyer',
    relances: [],
  };
  etat.factures.push(f);
  return f;
}

const mailFacture = (f, conf) => ({
  sujet: `Facture ${f.numero} — ${conf.commercial.offre.nom}`,
  texte: `Bonjour,\n\nVeuillez trouver ci-jointe la facture ${f.numero} (${eur(f.totalHT)}, ${conf.facturation.vendeur.mentionTva}), payable par virement avant le ${dateFr(f.echeance)}.\n\nMerci pour votre confiance,\n${conf.facturation.vendeur.nom}`,
});

export async function facturer({ etat, messagerie, conf, date }) {
  if (!conf.facturation.active) return { statut: 'inactive', emises: 0 };
  const manque = vendeurIncomplet(conf.facturation.vendeur);
  if (manque.length) return { statut: `vendeur incomplet : ${manque.join(', ')}`, emises: 0 };
  let emises = 0;
  for (const p of Object.values(etat.prospects)) {
    if (p.statut !== 'client' || !p.client) continue;
    const mois = moisAFacturer(p.client, date);
    if (!mois || etat.factures.some((f) => f.cle === p.cle && f.mois === mois)) continue;
    // En simulation, aucun numéro n'est consommé : la numérotation reste continue.
    if (!messagerie.reel) { emises += 1; continue; }
    creerFacture({ etat, p, mois, conf, date });
    emises += 1;
  }
  if (!messagerie.reel) return { statut: 'simulation', emises };
  // Envoi (y compris des factures restées « à envoyer » après une erreur).
  for (const f of etat.factures.filter((x) => x.statut === 'a_envoyer')) {
    const mail = mailFacture(f, conf);
    const r = await messagerie.envoyer({ a: f.client.email, sujet: mail.sujet, texte: mail.texte, pieceJointe: { nom: `${f.numero}.pdf`, contenu: factureEnPdf(f, conf.facturation.vendeur) }, opposition: false });
    if (r.envoye && !r.simule) f.statut = 'envoyee';
  }
  return { statut: 'ok', emises };
}

/** Relances : le lendemain de l'échéance puis 15 jours après ; ensuite, alerte pour vous. */
export async function relancerFactures({ etat, messagerie, conf, date }) {
  const alertes = [];
  for (const f of etat.factures.filter((x) => x.statut === 'envoyee' && date > x.echeance)) {
    const n = f.relances.length;
    const due = n === 0 || (n === 1 && date >= plusJours(f.relances[0], 15));
    if (n >= 2) { if (!f.alerte) { alertes.push(`Facture ${f.numero} (${f.client.raisonSociale}, ${eur(f.totalHT)}) impayée malgré deux relances.`); f.alerte = date; } continue; }
    if (!due) continue;
    const r = await messagerie.envoyer({
      a: f.client.email,
      sujet: `Rappel : facture ${f.numero} échue le ${dateFr(f.echeance)}`,
      texte: `Bonjour,\n\nSauf erreur de notre part, la facture ${f.numero} de ${eur(f.totalHT)}, échue le ${dateFr(f.echeance)}, reste à régler (IBAN : ${conf.facturation.vendeur.iban}). Si le virement est déjà parti, merci de ne pas tenir compte de ce message.\n\nBien cordialement,\n${conf.facturation.vendeur.nom}`,
      pieceJointe: { nom: `${f.numero}.pdf`, contenu: factureEnPdf(f, conf.facturation.vendeur) },
      opposition: false,
    });
    if (r.envoye && !r.simule) f.relances.push(date);
  }
  return { alertes };
}

export function marquerPayee(etat, numero, date) {
  const f = etat.factures.find((x) => x.numero === numero);
  if (!f) throw new Error(`Facture ${numero} introuvable`);
  f.statut = 'payee';
  f.payeeLe = date;
  return f;
}
