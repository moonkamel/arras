// Réglages des agents (analyste, rédacteur, commercial).
// Les secrets (clés API, mots de passe) ne sont JAMAIS ici : ce sont des secrets
// GitHub lus dans l'environnement (voir agents/README.md).

const env = process.env;

export default {
  // Modèle Claude utilisé par les trois agents. Haiku (claude-haiku-5-5) coûte
  // environ 40 fois moins cher ; à choisir via la variable AGENTS_MODELE.
  modele: env.AGENTS_MODELE || 'claude-opus-5-5',

  // Sites en ligne : seuls ceux-ci reçoivent un article par jour et sont prospectés.
  // Ajouter une ville ici quand son domaine et son hébergement sont prêts.
  villesActives: (env.AGENTS_VILLES || 'arras').split(',').map((s) => s.trim()).filter(Boolean),

  redacteur: {
    // Un article par ville à chaque passage (5 passages par jour, voir agents.yml).
    articlesParVilleParJour: Number(process.env.AGENTS_ARTICLES_PAR_JOUR || 5),
    // Recherche web des actualités du jour (une seule fois par jour, partagée entre villes).
    actualites: true,
    maxRecherches: 3,
  },

  commercial: {
    // Envoi réel seulement si AGENTS_ENVOI=reel ; sinon tout est simulé (boîte d'envoi de l'état).
    envoiReel: env.AGENTS_ENVOI === 'reel',
    premiersContactsParJour: 10,
    relanceApresJours: 7,
    maxRelances: 1,
    recherchesEmailParJour: Number(process.env.AGENTS_RECHERCHES_EMAIL_PAR_JOUR || 15),
    // Réponse automatique aux questions simples ; sinon le brouillon vous est transmis.
    reponseAutomatique: env.AGENTS_REPONSE_AUTO === '1',
    expediteur: {
      nom: env.AGENTS_EXPEDITEUR_NOM || '',
      email: env.AGENTS_EXPEDITEUR_EMAIL || '', // domaine authentifié (SPF/DKIM) chez Brevo
    },
    // Destinataire des rapports quotidiens et des alertes (vous).
    proprietaire: env.AGENTS_PROPRIETAIRE_EMAIL || '',
    // L'offre proposée aux agences. Abonnement FIXE, sans lien avec le nombre de
    // contacts ni avec les ventes : voir « Point juridique » dans agents/README.md.
    offre: {
      nom: 'Partenariat agence',
      resume: 'votre agence présentée comme partenaire du secteur sur le site, avec les demandes d\'estimation des propriétaires de votre zone',
      prixMensuelHT: Number(env.AGENTS_PRIX_MENSUEL_HT || 0),
      essaiMois: 2,
    },
  },

  facturation: {
    // Rien n'est facturé tant que ce n'est pas activé ET que le vendeur est complet.
    active: env.AGENTS_FACTURATION === '1',
    prefixe: 'F',
    delaiPaiementJours: 30,
    vendeur: {
      nom: env.AGENTS_VENDEUR_NOM || '',
      structure: env.AGENTS_VENDEUR_STRUCTURE || 'Entrepreneur individuel',
      siret: env.AGENTS_VENDEUR_SIRET || '',
      adresse: env.AGENTS_VENDEUR_ADRESSE || '',
      email: env.AGENTS_VENDEUR_EMAIL || '',
      iban: env.AGENTS_VENDEUR_IBAN || '',
      bic: env.AGENTS_VENDEUR_BIC || '',
      mentionTva: env.AGENTS_MENTION_TVA || 'TVA non applicable, art. 293 B du CGI',
    },
  },
};
