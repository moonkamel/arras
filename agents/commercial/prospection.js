// Premier contact et relance des agences.
// Règles (prospection B2B, CNIL) : message lié au métier de l'agence, expéditeur
// identifié, opposition possible à chaque message (« STOP »), liste d'opposition
// respectée pour toujours, une seule relance, volume quotidien limité.

import { aVille } from '../../scripts/seo/ville.js';
import { chiffresNonSources } from '../lib/chiffres.js';

const jours = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** Qui contacter aujourd'hui : relances dues d'abord, puis nouveaux contacts. */
// En simulation, l'état des prospects ne change pas (ils seront contactés pour de
// bon une fois l'envoi réel activé) ; on note seulement l'aperçu pour ne pas le refaire.
export function planifier(etat, { date, limite, relanceApresJours, maxRelances, villes, simulation = false }) {
  const opposes = new Set(etat.suppression);
  const deja = new Set();
  const ok = (p) => p.email && !opposes.has(p.email) && !deja.has(p.email) && (!villes || villes.includes(p.ville));
  const plan = [];
  const ps = Object.values(etat.prospects).sort((a, b) => (a.creeLe ?? '').localeCompare(b.creeLe ?? '') || a.cle.localeCompare(b.cle));
  for (const p of ps) {
    if (p.statut === 'contacte' && p.relances < maxRelances && jours(p.dernierContact, date) >= relanceApresJours && ok(p)) {
      plan.push({ p, type: 'relance' });
      deja.add(p.email);
    }
  }
  // Un seul établissement par adresse e-mail (réseaux qui partagent une boîte).
  for (const x of Object.values(etat.prospects)) {
    if (x.email && (['contacte', 'interesse', 'client', 'refus', 'oppose', 'ancien_client'].includes(x.statut) || (simulation && x.apercu))) deja.add(x.email);
  }
  for (const p of ps) {
    if (plan.filter((x) => x.type === 'premier').length >= limite) break;
    if (p.statut === 'a_contacter' && ok(p) && !(simulation && p.apercu)) {
      plan.push({ p, type: 'premier' });
      deja.add(p.email);
    }
  }
  return plan;
}

/** Faits à citer : d'abord ceux de la commune de l'agence, puis ceux de la ville. */
export function faitsPourAgence(faits, p) {
  const locaux = faits.filter((f) => f.commune && f.commune === p.insee && f.poids >= 1);
  const ville = faits.filter((f) => ['evolution-maison', 'prix-maison', 'evolution-appartement', 'volume-maison'].includes(f.id));
  return [...locaux, ...ville].slice(0, 4);
}

export function piedDePage({ expediteur, config, p }) {
  return `\n\n--\n${expediteur.nom}\n${config.brand.name} — ${config.siteUrl.replace(/^https?:\/\//, '')}\n\nVous recevez ce message parce que votre agence exerce ${aVille(config.ville)} ou dans son secteur${p.nom ? ` (${p.nom})` : ''}. Pour ne plus recevoir aucun message de notre part, répondez simplement « STOP ».`;
}

const prixTexte = (offre) => (offre.prixMensuelHT > 0 ? `${offre.prixMensuelHT} € HT par mois, après ${offre.essaiMois} mois d'essai gratuits, sans engagement` : `gratuit pendant ${offre.essaiMois} mois, sans engagement`);

export function modeleEmail({ p, config, faits, offre, type }) {
  const f = faits[0]?.texte ?? '';
  if (type === 'relance') {
    return {
      sujet: `Re : demandes d'estimation ${aVille(config.ville)}`,
      texte: `Bonjour,\n\nJe me permets de revenir vers vous au sujet de mon message de la semaine dernière. ${config.brand.name} reçoit des demandes d'estimation de propriétaires de votre secteur, et je cherche une agence partenaire par zone.\n\nSeriez-vous disponible pour en parler ? Une réponse à ce message suffit.\n\nBonne journée,`,
    };
  }
  return {
    sujet: `Propriétaires vendeurs ${aVille(config.ville)} : partenariat`,
    texte: `Bonjour,\n\nJ'édite ${config.brand.name} (${config.siteUrl.replace(/^https?:\/\//, '')}), un site d'estimation immobilière gratuit pour les propriétaires du secteur. ${f}\n\nJe propose à une agence par secteur un partenariat : ${offre.resume}. Conditions : ${prixTexte(offre)}.\n\nCela vous intéresse-t-il pour ${p.nom || 'votre agence'} ? Une simple réponse à ce message suffit.\n\nBien cordialement,`,
  };
}

const SCHEMA = { type: 'object', additionalProperties: false, required: ['sujet', 'texte'], properties: { sujet: { type: 'string' }, texte: { type: 'string' } } };
const SYSTEME = `Tu écris des e-mails de prospection B2B courts et honnêtes, en français, de la part de l'éditeur d'un site local d'estimation immobilière, à destination d'agences immobilières.
Règles : vouvoiement ; 120 mots maximum ; sujet de 60 caractères maximum, sans majuscules abusives ni point d'exclamation ; cite un seul fait local, recopié exactement ; décris l'offre telle qu'elle est fournie, sans rien ajouter (pas de nombre de contacts promis, pas de résultat garanti) ; termine par une question simple qui invite à répondre au message ; pas de signature (elle est ajoutée ensuite) ; aucun chiffre en dehors des faits et de l'offre fournis.`;

export async function redigerEmail({ p, config, faits, offre, type, claude }) {
  const modele = modeleEmail({ p, config, faits, offre, type });
  if (!claude || type === 'relance') return { ...modele, auteur: 'modele' };
  try {
    const r = await claude.json({
      system: SYSTEME,
      effort: 'low',
      maxTokens: 2000,
      schema: SCHEMA,
      prompt: `Agence : ${p.nom}, ${p.adresse || p.commune || ''}.\nSite de l'éditeur : ${config.brand.name}, ${config.siteUrl}.\nOffre : ${offre.nom} — ${offre.resume}. Conditions : ${prixTexte(offre)}.\nFaits locaux disponibles :\n${faits.map((f) => `- ${f.texte}`).join('\n')}\n\nExemple de ton attendu :\n${modele.texte}`,
    });
    const orphelins = chiffresNonSources(`${r.sujet} ${r.texte}`, [...faits.map((f) => f.texte), prixTexte(offre), config.siteUrl]);
    if (orphelins.length || r.texte.split(/\s+/).length > 170 || r.sujet.length > 80) return { ...modele, auteur: 'modele' };
    return { sujet: r.sujet.trim(), texte: r.texte.trim(), auteur: claude.modele };
  } catch (e) {
    console.warn(`Rédaction Claude impossible (${e.message}) : modèle de texte.`);
    return { ...modele, auteur: 'modele' };
  }
}

export async function prospecter({ etat, villes, messagerie, claude, conf, date }) {
  const c = conf.commercial;
  const plan = planifier(etat, { date, limite: c.premiersContactsParJour, relanceApresJours: c.relanceApresJours, maxRelances: c.maxRelances, villes: Object.keys(villes), simulation: !messagerie.reel });
  const bilan = { premiers: 0, relances: 0, erreurs: 0 };
  for (const { p, type } of plan) {
    const ville = villes[p.ville];
    const faits = faitsPourAgence(ville.faits?.faits ?? [], p);
    const m = await redigerEmail({ p, config: ville.config, faits, offre: c.offre, type, claude });
    const texte = m.texte + piedDePage({ expediteur: c.expediteur, config: ville.config, p });
    try {
      const r = await messagerie.envoyer({ a: p.email, nom: p.nom, sujet: m.sujet, texte });
      if (!r.envoye) continue;
      if (r.simule) {
        p.apercu = date;
        etat.envois.push({ date, a: p.email, cle: p.cle, type, sujet: m.sujet, simule: true });
        bilan[type === 'relance' ? 'relances' : 'premiers'] += 1;
        continue;
      }
      p.statut = 'contacte';
      p.dernierContact = date;
      if (type === 'relance') p.relances += 1;
      p.historique.push({ date, type, sujet: m.sujet });
      etat.envois.push({ date, a: p.email, cle: p.cle, type, sujet: m.sujet, simule: false });
      bilan[type === 'relance' ? 'relances' : 'premiers'] += 1;
    } catch (e) {
      bilan.erreurs += 1;
      console.warn(`Envoi à ${p.email} : ${e.message}`);
    }
  }
  return bilan;
}
