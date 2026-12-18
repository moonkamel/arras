// ============================================================================
//  CONFIGURATION DU SITE — seul fichier à modifier.
// ============================================================================

const CONFIG = {
  brand: {
    name: 'Estimation Arras',
    tagline: 'Service local d\'estimation immobilière',
    primaryColor: '#1E3A5F',
  },

  // Ville principale du site : nom, code INSEE, département, centre (pour les
  // suggestions d'adresses), exemple de rue et illustration de l'accueil.
  // « id » doit être celui de la première commune de « communes ».
  ville: {
    id: 'arras',
    label: 'Arras',
    insee: '62041',
    departement: '62',
    centre: { lat: '50.29', lon: '2.78' },
    rueExemple: 'rue Saint-Aubert',
    // Zone des équipements (scripts/quartiers-contexte.py) : sud, ouest, nord, est.
    bbox: [50.20, 2.64, 50.36, 2.90],
    illustration: { src: '/img/arras-grand-place.svg?v=12', alt: 'La Grand-Place et le beffroi d\'Arras' },
    // Phrases propres à la ville (facultatives) : sans elles, une formulation
    // générale est utilisée.
    local: {
      mitoyennete: 'À Arras, où les maisons de ville en bande sont nombreuses, l\'écart se lit surtout dans la taille du terrain.',
      mitoyenneteDeuxCotes: 'typique des maisons de ville d\'Arras',
    },
  },

  zone: { label: 'Arras et alentours' },

  // Adresse du site (sans « / » final) : liens canoniques, sitemap, partage.
  siteUrl: 'https://estimation-arras.fr',
  // Date affichée sur les pages de prix et dans le sitemap. À changer à chaque
  // mise à jour des prix, puis : node scripts/build-seo.js
  contentUpdated: { label: 'décembre 2026', iso: '2026-12-07' },

  // Délai de rappel annoncé aux visiteurs.
  callbackDelay: '24 h',

  // Communes proposées à l'étape 2 (Arras en premier). « Autre commune » est
  // ajoutée automatiquement et utilise le prix « _defaut ».
  communes: [
    { id: 'arras', label: 'Arras', insee: '62041' },
    { id: 'achicourt', label: 'Achicourt', insee: '62004' },
    { id: 'agny', label: 'Agny', insee: '62013' },
    { id: 'anzin-saint-aubin', label: 'Anzin-Saint-Aubin', insee: '62037' },
    { id: 'beaurains', label: 'Beaurains', insee: '62099' },
    { id: 'dainville', label: 'Dainville', insee: '62263' },
    { id: 'sainte-catherine', label: 'Sainte-Catherine', insee: '62744' },
    { id: 'saint-laurent-blangy', label: 'Saint-Laurent-Blangy', insee: '62753' },
    { id: 'saint-nicolas', label: 'Saint-Nicolas', insee: '62764' },
    { id: 'tilloy-les-mofflaines', label: 'Tilloy-lès-Mofflaines', insee: '62817' },
    { id: 'wailly', label: 'Wailly', insee: '62869' },
  ],

  // Prix médians au m² — Source DVF — À VALIDER PAR L'EXPLOITANT AVANT MISE EN LIGNE.
  // Calculés par scripts/dvf-prix.py (ventes de déc. 2022 à déc. 2025, dernières
  // données DVF publiées).
  // Quand une commune a moins de 15 ventes pour un type, ou qu'un seul programme
  // neuf domine ses ventes, la valeur de la zone (« _defaut ») est utilisée.
  prices: {
    _defaut: { maison: 1980, appartement: 2430 },
    arras: { maison: 1970, appartement: 2420 },
    achicourt: { maison: 1920, appartement: 2430 },
    agny: { maison: 1940, appartement: 2430 },
    'anzin-saint-aubin': { maison: 2430, appartement: 2430 },
    beaurains: { maison: 1980, appartement: 2430 },
    dainville: { maison: 1990, appartement: 2430 },
    'saint-laurent-blangy': { maison: 1940, appartement: 2430 },
    'saint-nicolas': { maison: 1820, appartement: 2430 },
    'sainte-catherine': { maison: 2220, appartement: 2110 },
    'tilloy-les-mofflaines': { maison: 1980, appartement: 2430 },
    wailly: { maison: 1870, appartement: 2430 },
  },

  priceSource: {
    label: 'DVF — Demandes de valeurs foncières (data.gouv.fr)',
    period: '2022-12 – 2025-12',
    counts: {
      _defaut: { maison: 1793, appartement: 1157 },
      arras: { maison: 710, appartement: 928 },
      achicourt: { maison: 204, appartement: 61 },
      agny: { maison: 47, appartement: 0 },
      'anzin-saint-aubin': { maison: 82, appartement: 17 },
      beaurains: { maison: 136, appartement: 28 },
      dainville: { maison: 161, appartement: 15 },
      'saint-laurent-blangy': { maison: 173, appartement: 49 },
      'saint-nicolas': { maison: 118, appartement: 24 },
      'sainte-catherine': { maison: 109, appartement: 29 },
      'tilloy-les-mofflaines': { maison: 26, appartement: 6 },
      wailly: { maison: 27, appartement: 0 },
    },
  },

  // Pondérations. Sauf mention contraire, elles sont mesurées sur les mêmes
  // ventes DVF que les prix (régression : prix/m² selon la caractéristique, à
  // quartier et année identiques — carreaux d'environ 400 m). Elles sont
  // normalisées pour qu'un bien « moyen » de l'échantillon garde le prix médian.
  coefficients: {
    // Non mesurable dans DVF : réglage par défaut, à ajuster par l'exploitant.
    etat: { a_renover: 0.85, bon_etat: 1.0, refait_neuf: 1.1 },

    // DVF : plus le bien est grand, plus le prix au m² baisse.
    surface: {
      maison: [
        { upTo: 70, coef: 1.08 },
        { upTo: 90, coef: 1.02 },
        { upTo: 110, coef: 0.99 },
        { upTo: 130, coef: 0.98 },
        { upTo: 160, coef: 0.95 },
        { coef: 0.89 },
      ],
      appartement: [
        { upTo: 30, coef: 1.11 },
        { upTo: 45, coef: 1.03 },
        { upTo: 65, coef: 0.99 },
        { upTo: 85, coef: 0.93 },
        { coef: 0.92 },
      ],
    },

    maison: {
      // Non mesurable dans DVF. Les références publiées (presse immobilière)
      // donnent 5 à 10 % de décote pour un côté et 10 à 15 % pour deux côtés
      // face à une maison individuelle. Écart volontairement réduit (6 %) :
      // le terrain, mesuré ci-dessous, capte déjà une partie de cet effet.
      mitoyennete: { individuelle: 1.03, un_cote: 1.0, deux_cotes: 0.97 },
      // DVF : surface totale des parcelles vendues avec la maison.
      terrain: {
        moins_150: 0.87,
        '150_400': 0.96,
        '400_800': 1.04,
        '800_1500': 1.14,
        plus_1500: 1.26,
      },
    },

    appartement: {
      // Non mesurable dans DVF : réglage par défaut.
      exterieur: 1.05, // balcon ou terrasse
      // DVF : cave, garage ou parking vendu avec l'appartement.
      annexe: { oui: 1.015, non: 0.95 },
    },

    // Notaires de France, ventes 2024 (chiffres nationaux) : maisons F −18 %,
    // G −25 % ; appartements G jusqu'à −12 %, par rapport à D. Effet réduit
    // de moitié environ : l'état « à rénover » en capte déjà une partie.
    // Autres étiquettes ou « je ne sais pas » : neutre.
    dpe: {
      maison: { f: 0.91, g: 0.87 },
      appartement: { f: 0.97, g: 0.94 },
    },
  },

  // Prix du voisinage (rue choisie) : ventes à moins de 500 m, mélangées au prix
  // de la commune (poids = nombre de ventes « fictives » au prix de la commune),
  // puis bornées entre plancher et plafond × prix de la commune.
  // Données : site/data/voisinage.json (scripts/dvf-voisinage.py).
  voisinage: { url: '/data/voisinage.json', poids: 20, plancher: 0.75, plafond: 1.3 },

  // Ventes comparables (rue choisie) : ventes du même type, de surface proche
  // (± ecart), à moins de rayonM ; au plus « max », les plus proches. Leur prix
  // au m² médian est mélangé au prix ci-dessus (poids = ventes « fictives »).
  // Données : site/data/ventes.json (scripts/dvf-ventes.py). Mesuré sur 3 ans de
  // ventes : erreur médiane des appartements 14,8 % → 13,3 %. Aucun gain pour les
  // maisons : pas de bloc « maison », elles gardent le prix du voisinage.
  // « affichage » : ventes proches montrées au visiteur sur la page de résultat.
  comparables: {
    url: '/data/ventes.json',
    max: 15,
    appartement: { rayonM: 1200, ecart: 0.35, min: 5, poids: 6 },
    affichage: { rayonM: 800, ecart: 0.35, nombre: 4 },
  },

  margin: 0.1, // fourchette ±10 %
  bounds: { min: 20000, max: 1500000 }, // hors bornes : pas de fourchette affichée

  // Réception des leads (voir apps-script/GUIDE.md).
  lead: {
    endpoint: '/lead.php', // site/lead.php : e-mail + fichier leads.csv (hébergement OVH)
    token: 'arras-W2yZdmZ', // même valeur que la propriété TOKEN du script
  },

  // Compteur anonyme des étapes du formulaire (site/stats.php ; vide = désactivé).
  // Tableau de suivi : https://estimation-arras.fr/stats.php (lien envoyé par e-mail).
  statsEndpoint: '/stats.php',

  // Identifiant du Pixel Meta (vide = aucun suivi chargé).
  pixelId: '1230690987591453',

  // Téléphone affiché si l'envoi échoue (optionnel ; vide = e-mail de contact).
  fallbackPhone: '',

  // Éditeur du site — affiché UNIQUEMENT dans les mentions légales et la
  // politique de confidentialité.
  publisher: {
    name: 'Tarik Lakel', // Prénom Nom de l'éditeur
    email: 'contact@estimation-arras.fr', // e-mail de contact (sert aussi pour les droits RGPD)
    structure: '', // optionnel, ex. « Micro-entreprise »
    siren: '', // optionnel
    address: '', // optionnel (ou domiciliation)
    host: {
      name: 'OVH SAS',
      address: '2 rue Kellermann, 59100 Roubaix, France',
    },
    recipientLabel: 'un conseiller immobilier partenaire exerçant dans le secteur d\'Arras',
    retention: '3 ans après le dernier contact',
  },
};

export default CONFIG;
