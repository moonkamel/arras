// Suivi des agences partenaires : un bulletin de marché au début de chaque
// mois (faits de leur commune et de la ville, tirés de l'analyste).

import { aVille } from '../../scripts/seo/ville.js';
import { faitsPourAgence } from './prospection.js';

export function bulletin({ p, config, faits, mois }) {
  return {
    sujet: `Marché immobilier ${aVille(config.ville)} : le point de ${mois}`,
    texte: `Bonjour,\n\nVoici le point mensuel sur les ventes de votre secteur, d'après les données publiques DVF :\n\n${faits.map((f) => `- ${f.texte}`).join('\n')}\n\nCes chiffres sont aussi publiés sur ${config.siteUrl.replace(/^https?:\/\//, '')}. Une question ou une remarque sur le partenariat : répondez simplement à ce message.\n\nBien cordialement,`,
  };
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** Envoie le bulletin aux clientes qui ne l'ont pas encore reçu ce mois-ci (du 1er au 7). */
export async function envoyerBulletins({ etat, villes, messagerie, date }) {
  const [y, m, d] = date.split('-').map(Number);
  if (d > 7) return { envoyes: 0 };
  const cle = `${y}-${String(m).padStart(2, '0')}`;
  let envoyes = 0;
  for (const p of Object.values(etat.prospects)) {
    if (p.statut !== 'client' || p.client?.dernierBulletin === cle || !villes[p.ville]) continue;
    const ville = villes[p.ville];
    const faits = faitsPourAgence(ville.faits?.faits ?? [], p);
    if (!faits.length) continue;
    const mail = bulletin({ p, config: ville.config, faits, mois: `${MOIS[m - 1]} ${y}` });
    const r = await messagerie.envoyer({ a: p.client.email || p.email, sujet: mail.sujet, texte: mail.texte, opposition: false });
    if (r.envoye && !r.simule) p.client.dernierBulletin = cle;
    if (r.envoye) envoyes += 1;
  }
  return { envoyes };
}
