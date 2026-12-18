// Lecture et traitement des réponses des agences (boîte IMAP de l'expéditeur).
// Chaque réponse est classée (Claude, ou règles simples sans Claude) puis :
//   stop / pas intéressée → liste d'opposition, plus aucun message ;
//   intéressée            → envoi des conditions détaillées + alerte pour vous ;
//   accepte               → devient cliente (essai, puis facturation) + alerte ;
//   question              → réponse automatique si activée, sinon brouillon pour vous ;
//   absence / autre       → ignorée / transmise.

import { aVille } from '../../scripts/seo/ville.js';
import { EMAIL } from '../lib/email.js';

export const CATEGORIES = ['stop', 'pas_interesse', 'interesse', 'accepte', 'question', 'absence', 'autre'];

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['categorie', 'resume', 'reponse', 'raison_sociale', 'adresse_facturation', 'siret', 'email_facturation'],
  properties: {
    categorie: { type: 'string', enum: CATEGORIES },
    resume: { type: 'string' },
    reponse: { type: 'string', description: 'Réponse proposée (vide si aucune)' },
    raison_sociale: { type: 'string' },
    adresse_facturation: { type: 'string' },
    siret: { type: 'string' },
    email_facturation: { type: 'string' },
  },
};

const systeme = (offre) => `Tu tries les réponses d'agences immobilières à une proposition de partenariat d'un site d'estimation immobilière.
L'offre : ${offre.nom} — ${offre.resume}. Conditions : ${offre.prixMensuelHT > 0 ? `${offre.prixMensuelHT} € HT par mois après ${offre.essaiMois} mois d'essai gratuits` : `gratuit pendant ${offre.essaiMois} mois`}, sans engagement, résiliable par simple e-mail.
Catégories : stop (demande de ne plus être contacté), pas_interesse, interesse (veut en savoir plus ou en parler), accepte (accepte explicitement les conditions), question (pose une question précise), absence (réponse automatique), autre.
Pour « accepte », recopie la raison sociale, l'adresse de facturation, le SIRET et l'e-mail de facturation s'ils figurent dans le message (sinon chaîne vide). N'invente rien.
Pour « question », propose une réponse courte, polie et factuelle, fondée uniquement sur l'offre ci-dessus ; si la réponse n'y figure pas, laisse « reponse » vide.`;

/** Classement sans Claude : seule l'opposition est reconnue, le reste vous est transmis. */
export function classerSimple(texte) {
  const t = texte.toLowerCase();
  if (/\bstop\b|d[ée]sinscri|ne plus (me |nous )?(contacter|recevoir|écrire)|retirez/.test(t)) return { categorie: 'stop', resume: 'Demande d\'opposition', reponse: '' };
  if (/absent|out of office|r[ée]ponse automatique|cong[ée]s/.test(t)) return { categorie: 'absence', resume: 'Réponse automatique', reponse: '' };
  return { categorie: 'autre', resume: texte.slice(0, 200), reponse: '' };
}

/** Lit les messages récents d'une boîte IMAP (identifiants dans l'environnement). */
export async function lireImap({ hote, port = 993, utilisateur, motDePasse, depuisJours = 14 }) {
  const { ImapFlow } = await import('imapflow');
  const { simpleParser } = await import('mailparser');
  const client = new ImapFlow({ host: hote, port, secure: true, auth: { user: utilisateur, pass: motDePasse }, logger: false });
  await client.connect();
  const messages = [];
  const verrou = await client.getMailboxLock('INBOX');
  try {
    const depuis = new Date(Date.now() - depuisJours * 864e5);
    for await (const m of client.fetch({ since: depuis }, { source: true, envelope: true })) {
      const mail = await simpleParser(m.source);
      messages.push({
        id: mail.messageId || `${m.uid}`,
        de: (mail.from?.value?.[0]?.address ?? '').toLowerCase(),
        sujet: mail.subject ?? '',
        texte: (mail.text ?? '').split(/\n-- ?\n|\nLe .{5,80} a écrit ?:|\nOn .{5,80} wrote:|\n>/)[0].slice(0, 4000),
        date: (mail.date ?? new Date()).toISOString(),
      });
    }
  } finally {
    verrou.release();
    await client.logout();
  }
  return messages;
}

export function trouverProspect(etat, de) {
  const ps = Object.values(etat.prospects);
  const exact = ps.find((p) => p.email === de);
  if (exact) return exact;
  const dom = de.split('@')[1];
  const generiques = /^(gmail|orange|wanadoo|free|hotmail|outlook|yahoo|sfr|laposte|icloud|live)\./;
  return dom && !generiques.test(dom) ? ps.find((p) => p.email?.endsWith(`@${dom}`) && p.statut !== 'sans_email') ?? null : null;
}

const ajouterMois = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };

export function conditionsEmail({ p, config, offre }) {
  const prix = offre.prixMensuelHT > 0
    ? `- ${offre.essaiMois} mois d'essai gratuits, puis ${offre.prixMensuelHT} € HT par mois, facturés en fin de mois ;\n- montant fixe : il ne dépend ni du nombre de demandes reçues ni des ventes réalisées ;`
    : `- gratuit pendant ${offre.essaiMois} mois ;`;
  return {
    sujet: `Conditions du partenariat ${config.brand.name}`,
    texte: `Bonjour,\n\nMerci pour votre réponse. Voici les conditions du partenariat proposé à ${p.nom || 'votre agence'} :\n\n- ${offre.resume} ;\n${prix}\n- sans engagement : résiliable à tout moment par simple e-mail.\n\nPour démarrer, il suffit de répondre « J'accepte » en indiquant la raison sociale, l'adresse de facturation, le SIRET et l'e-mail de facturation de l'agence.\n\nJe reste disponible pour toute question.\n\nBien cordialement,`,
  };
}

export function bienvenueEmail({ p, config, offre }) {
  const fin = p.client.finEssai;
  return {
    sujet: `Bienvenue parmi les partenaires ${config.brand.name}`,
    texte: `Bonjour,\n\nC'est noté : ${p.client.raisonSociale} est désormais partenaire ${config.brand.name} ${aVille(config.ville)}, à compter du ${p.client.debut}.\n\n${offre.prixMensuelHT > 0 ? `La période d'essai gratuite court jusqu'au ${fin} ; ensuite, ${offre.prixMensuelHT} € HT par mois, facturés en fin de mois. ` : ''}Vous pouvez arrêter à tout moment par simple réponse à ce message.\n\nBien cordialement,`,
  };
}

/**
 * @param {{etat, messages: object[], claude, messagerie, conf, villes: Record<string, object>, date: string}} o
 */
export async function traiterReponses({ etat, messages, claude, messagerie, conf, villes, date }) {
  const c = conf.commercial;
  const traites = new Set(etat.messagesTraites);
  const bilan = Object.fromEntries(CATEGORIES.map((k) => [k, 0]));
  const alertes = [];
  for (const m of messages) {
    if (traites.has(m.id) || !EMAIL.test(m.de)) continue;
    const p = trouverProspect(etat, m.de);
    etat.messagesTraites.push(m.id);
    if (!p) continue; // message sans rapport avec la prospection
    const ville = villes[p.ville];
    let r;
    try {
      r = claude ? await claude.json({ system: systeme(c.offre), prompt: `Sujet : ${m.sujet}\n\n${m.texte}`, schema: SCHEMA, effort: 'low', maxTokens: 2000 }) : classerSimple(m.texte);
    } catch (e) {
      r = classerSimple(m.texte);
    }
    bilan[r.categorie] += 1;
    p.historique.push({ date, type: `reponse:${r.categorie}`, resume: r.resume });
    const envoyer = async (mail) => messagerie.envoyer({ a: m.de, sujet: mail.sujet, texte: mail.texte, opposition: false });
    switch (r.categorie) {
      case 'stop':
      case 'pas_interesse':
        p.statut = r.categorie === 'stop' ? 'oppose' : 'refus';
        for (const e of new Set([m.de, p.email].filter(Boolean))) if (!etat.suppression.includes(e)) etat.suppression.push(e);
        break;
      case 'interesse':
        p.statut = 'interesse';
        await envoyer(conditionsEmail({ p, config: ville.config, offre: c.offre }));
        alertes.push(`${p.nom} (${m.de}) est intéressée : conditions envoyées. « ${r.resume} »`);
        break;
      case 'accepte':
        if (r.raison_sociale && r.adresse_facturation) {
          p.statut = 'client';
          p.client = {
            debut: date,
            finEssai: ajouterMois(date, c.offre.essaiMois),
            prixMensuelHT: c.offre.prixMensuelHT,
            raisonSociale: r.raison_sociale,
            adresse: r.adresse_facturation,
            siret: (r.siret || p.siret || '').replace(/\s/g, ''),
            email: EMAIL.test(r.email_facturation) ? r.email_facturation.toLowerCase() : m.de,
          };
          await envoyer(bienvenueEmail({ p, config: ville.config, offre: c.offre }));
          alertes.push(`NOUVEAU CLIENT : ${p.client.raisonSociale} (${m.de}). Essai jusqu'au ${p.client.finEssai}.`);
        } else {
          p.statut = 'interesse';
          await envoyer({ sujet: `Re : ${m.sujet}`, texte: 'Bonjour,\n\nMerci ! Pour finaliser, pourriez-vous m\'indiquer la raison sociale, l\'adresse de facturation, le SIRET et l\'e-mail de facturation de l\'agence ?\n\nBien cordialement,' });
          alertes.push(`${p.nom} (${m.de}) accepte : informations de facturation demandées.`);
        }
        break;
      case 'question':
        if (c.reponseAutomatique && r.reponse) {
          await envoyer({ sujet: `Re : ${m.sujet}`, texte: `${r.reponse}\n\nBien cordialement,` });
          alertes.push(`Question de ${p.nom} (${m.de}) : réponse automatique envoyée.`);
        } else {
          alertes.push(`Question de ${p.nom} (${m.de}) à traiter : « ${r.resume} »${r.reponse ? `\nRéponse proposée : ${r.reponse}` : ''}`);
        }
        break;
      case 'absence':
        break;
      default:
        alertes.push(`Message de ${p.nom} (${m.de}) à lire : « ${r.resume} »`);
    }
  }
  return { bilan, alertes };
}
