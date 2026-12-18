// Plan éditorial SEO : la liste des sujets que le rédacteur peut traiter pour
// une ville, chacun avec son mot-clé principal (la requête visée sur Google).
// Cinq créneaux par jour, chacun avec sa rubrique :
//   0 actualité · 1 commune · 2 guide · 3 quartier · 4 marché
// Un sujet « commune », « quartier » ou « guide » n'est traité qu'une fois ;
// la rubrique « marché » repart des faits les plus forts (rotation de 45 jours).

import { aVille, deVille } from '../scripts/seo/ville.js';

export const RUBRIQUES = {
  actualite: { nom: 'Actualité', pluriel: 'Actualité du logement', page: 'actualite' },
  commune: { nom: 'Communes', pluriel: 'Prix par commune', page: 'communes' },
  guide: { nom: 'Guide vendeur', pluriel: 'Guides pour vendre', page: 'guides' },
  quartier: { nom: 'Quartiers', pluriel: 'Prix par quartier', page: 'quartiers' },
  marche: { nom: 'Marché', pluriel: 'Analyses de marché', page: 'marche' },
};

export const ORDRE_CRENEAUX = ['actualite', 'commune', 'guide', 'quartier', 'marche'];

// Guides : requêtes de vendeurs, traitées pour la ville (sans chiffre inventé :
// seuls les faits DVF fournis peuvent être chiffrés).
const GUIDES = [
  ['estimer', 'estimer sa maison à {V}', 'Comment estimer le prix de sa maison {a} : méthode, données de ventes réelles, erreurs à éviter'],
  ['delai', 'vendre rapidement sa maison à {V}', 'Vendre vite {a} : bien fixer le prix, préparer le bien, choisir le bon moment'],
  ['dpe', 'vendre une maison avec un mauvais DPE à {V}', 'Vendre une maison classée F ou G {a} : obligations, audit énergétique, effet sur le prix'],
  ['diagnostics', 'diagnostics immobiliers pour vendre à {V}', 'Les diagnostics obligatoires pour vendre {a} : liste, durée de validité, qui les paie'],
  ['maison-appartement', 'prix maison ou appartement à {V}', 'Maison ou appartement {a} : ce que disent les prix au m² et les ventes'],
  ['terrain', 'prix maison avec terrain à {V}', 'Le terrain fait-il le prix d\'une maison {a} ? Ce que montrent les ventes'],
  ['negociation', 'marge de négociation immobilier {V}', 'Négociation à la vente {a} : comment s\'y préparer et défendre son prix'],
  ['visites', 'préparer les visites pour vendre sa maison {V}', 'Préparer son bien et réussir les visites {a}'],
  ['succession', 'vendre une maison en succession à {V}', 'Vendre un bien reçu en héritage {a} : étapes, indivision, notaire'],
  ['divorce', 'vendre sa maison en cas de divorce à {V}', 'Vendre le logement familial lors d\'une séparation {a} : les étapes'],
  ['plus-value', 'plus-value immobilière vente {V}', 'Plus-value immobilière : quand est-elle due lors d\'une vente {a} ?'],
  ['locataire', 'vendre un logement loué à {V}', 'Vendre un bien occupé par un locataire {a} : congé pour vente, vente occupée'],
  ['mitoyenne', 'vendre une maison mitoyenne à {V}', 'Maison mitoyenne {a} : prix, atouts et points de vigilance pour la vente'],
  ['prix-affiche', 'fixer le prix de vente de sa maison {V}', 'Fixer son prix de vente {a} : écart entre prix affiché et prix de vente'],
  ['notaire', 'compromis de vente maison {V}', 'Du compromis à l\'acte authentique {a} : calendrier et rôle du notaire'],
  ['saison', 'meilleur moment pour vendre sa maison à {V}', 'Quel est le meilleur moment pour vendre {a} ? Volume de ventes et saisonnalité'],
];

const remplir = (s, v) => s.replace(/\{V\}/g, v.label).replace(/\{a\}/g, aVille(v));

/**
 * Tous les sujets d'une ville.
 * @returns {{id:string, rubrique:string, motCle:string, consigne:string, faits:(f:object)=>boolean}[]}
 */
export function sujetsVille(ville) {
  const { config, stats, quartiers } = ville;
  const v = config.ville;
  const sujets = [];
  // Communes du secteur (la ville elle-même comprise), par nombre de ventes décroissant.
  const ventes = (insee) => { const c = stats?.communes?.[insee]; return (c?.maison?.n ?? 0) + (c?.appartement?.n ?? 0); };
  const communes = [...(config.communes ?? [])].sort((a, b) => ventes(b.insee) - ventes(a.insee));
  for (const c of communes) {
    if (!ventes(c.insee)) continue;
    const nom = c.label ?? c.name ?? c.id;
    sujets.push({
      id: `commune-${c.id}`,
      rubrique: 'commune',
      lieu: nom,
      motCle: `prix immobilier ${nom}`,
      consigne: `Le marché immobilier à ${nom} (secteur ${deVille(v)}) : prix au m² des maisons et des appartements, comparaison avec le reste du secteur, ce qu'un vendeur doit en retenir.`,
      faits: (f) => f.commune === c.insee || (c.insee === v.insee && ['prix', 'evolution', 'volume'].includes(f.sujet)),
    });
  }
  for (const q of quartiers?.quartiers ?? []) {
    sujets.push({
      id: `quartier-${q.id}`,
      rubrique: 'quartier',
      lieu: q.name,
      motCle: `prix immobilier ${q.name} ${v.label}`,
      consigne: `Le quartier ${q.name} ${aVille(v)} : prix au m², type de biens vendus, rues les plus actives, comparaison avec le reste de la ville.`,
      faits: (f) => f.quartier === q.id || ['quartier', 'rue'].includes(f.sujet) && !f.quartier || f.id === `prix-maison` || f.id === 'prix-appartement',
      rues: (q.streets ?? []).slice(0, 6).map((r) => r.rue),
    });
  }
  for (const [id, motCle, consigne] of GUIDES) {
    sujets.push({
      id: `guide-${id}`,
      rubrique: 'guide',
      lieu: v.label,
      motCle: remplir(motCle, v),
      consigne: `${remplir(consigne, v)}. Guide pratique et concret ; n'utilise que les chiffres des faits fournis (aucun montant, taux ou délai légal chiffré qui n'y figure pas).`,
      faits: (f) => ['prix', 'evolution', 'volume', 'terrain', 'comparaison'].includes(f.sujet) && !f.commune && !f.quartier,
    });
  }
  return sujets;
}

/** Rubrique du créneau n (0 à 4) ; repli si la rubrique n'a plus de sujet libre. */
export function rubriqueDuCreneau(n) {
  return ORDRE_CRENEAUX[n % ORDRE_CRENEAUX.length];
}

/**
 * Sujet à traiter pour ce créneau, ou null (rubrique « marché » / « actualité » :
 * le sujet vient alors des faits ou des actualités du jour).
 */
export function choisirSujet(ville, articles, rubrique) {
  const faits = new Set(articles.map((a) => a.sujet).filter(Boolean));
  const libres = sujetsVille(ville).filter((s) => !faits.has(s.id));
  const ordre = rubrique === 'quartier' ? ['quartier', 'commune', 'guide'] : rubrique === 'commune' ? ['commune', 'quartier', 'guide'] : rubrique === 'guide' ? ['guide', 'commune', 'quartier'] : [];
  for (const r of ordre) {
    const s = libres.find((x) => x.rubrique === r);
    if (s) return s;
  }
  return null;
}
