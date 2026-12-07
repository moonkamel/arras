// ============================================================================
//  CONFIGURATION DU SITE — seul fichier à modifier.
// ============================================================================

const CONFIG = {
  brand: {
    name: 'Estimation Arras',
    tagline: 'Service local d\'estimation immobilière',
    primaryColor: '#1E3A5F',
  },

  zone: { label: 'Arras et alentours' },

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
  // Calculés par scripts/dvf-prix.py (ventes de déc. 2022 à déc. 2025).
  // Quand une commune a moins de 15 ventes pour un type, ou qu'un seul programme
  // neuf domine ses ventes, la valeur de la zone (« _defaut ») est utilisée.
  prices: {
    _defaut: { maison: 1970, appartement: 2420 },
    arras: { maison: 1950, appartement: 2410 },
    achicourt: { maison: 1890, appartement: 2420 },
    agny: { maison: 1880, appartement: 2420 },
    'anzin-saint-aubin': { maison: 2430, appartement: 2420 },
    beaurains: { maison: 1980, appartement: 2420 },
    dainville: { maison: 1990, appartement: 2420 },
    'sainte-catherine': { maison: 2220, appartement: 2110 },
    'saint-laurent-blangy': { maison: 1940, appartement: 2420 },
    'saint-nicolas': { maison: 1810, appartement: 2420 },
    'tilloy-les-mofflaines': { maison: 1980, appartement: 2420 },
    wailly: { maison: 1760, appartement: 2420 },
  },

  priceSource: {
    label: 'DVF — Demandes de valeurs foncières (data.gouv.fr)',
    period: '2022-12 – 2025-12',
    counts: {
      _defaut: { maison: 1713, appartement: 1146 },
      arras: { maison: 688, appartement: 918 },
      achicourt: { maison: 195, appartement: 60 },
      agny: { maison: 44, appartement: 0 },
      'anzin-saint-aubin': { maison: 72, appartement: 17 },
      beaurains: { maison: 131, appartement: 28 },
      dainville: { maison: 145, appartement: 15 },
      'sainte-catherine': { maison: 104, appartement: 29 },
      'saint-laurent-blangy': { maison: 169, appartement: 49 },
      'saint-nicolas': { maison: 117, appartement: 24 },
      'tilloy-les-mofflaines': { maison: 26, appartement: 6 },
      wailly: { maison: 22, appartement: 0 },
    },
  },

  coefficients: {
    etat: { a_renover: 0.85, bon_etat: 1.0, refait_neuf: 1.1 },
    exterieur: 0.05, // jardin, terrasse ou balcon : +5 %
    parking: 0.03, // appartement avec stationnement : +3 %
    petiteSurface: { maxM2: 30, coef: 1.05 },
    grandeSurface: { minM2: 150, coef: 0.95 },
  },

  margin: 0.08, // fourchette ±8 %
  bounds: { min: 20000, max: 1500000 }, // hors bornes : pas de fourchette affichée

  // Réception des leads (voir apps-script/GUIDE.md).
  lead: {
    endpoint: '', // URL de l'application web Google Apps Script
    token: '', // même valeur que la propriété TOKEN du script
  },

  // Identifiant du Pixel Meta (vide = aucun suivi chargé).
  pixelId: '',

  // Téléphone affiché si l'envoi échoue (optionnel ; vide = e-mail de contact).
  fallbackPhone: '',

  // Éditeur du site — affiché UNIQUEMENT dans les mentions légales et la
  // politique de confidentialité.
  publisher: {
    name: '', // Prénom Nom de l'éditeur
    email: '', // e-mail de contact (sert aussi pour les droits RGPD)
    structure: '', // optionnel, ex. « Micro-entreprise »
    siren: '', // optionnel
    address: '', // optionnel (ou domiciliation)
    host: {
      name: 'Vercel Inc.',
      address: '440 N Barranca Ave #4133, Covina, CA 91723, États-Unis',
    },
    recipientLabel: 'un conseiller immobilier partenaire exerçant dans le secteur d\'Arras',
    retention: '3 ans après le dernier contact',
  },
};

export default CONFIG;
