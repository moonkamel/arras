// ============================================================================
//  CONFIGURATION DU SITE — Saint-Omer. Créée par scripts/nouvelle-ville.py le 2026-12-18.
//  Seul fichier à modifier pour cette ville ; puis : node scripts/build-ville.js saint-omer
// ============================================================================

const CONFIG = {
  brand: {
    name: 'Estimation Saint-Omer',
    tagline: 'Service local d\'estimation immobilière',
    primaryColor: '#1E3A5F',
  },

  // Ville principale. illustration (image de l'accueil) et local (phrases
  // propres à la ville) sont facultatifs.
  ville: {
    id: 'saint-omer',
    label: 'Saint-Omer',
    insee: '62765',
    departement: '62',
    centre: { lat: '50.77', lon: '2.26' },
    rueExemple: 'rue de Dunkerque',
    bbox: [50.69, 2.18, 50.81, 2.37],
  },

  zone: { label: 'Saint-Omer et alentours' },

  siteUrl: 'https://estimation-saint-omer.fr',
  contentUpdated: { label: 'décembre 2026', iso: '2026-12-18' },

  callbackDelay: '24 h',

  communes: [
    { id: 'saint-omer', label: 'Saint-Omer', insee: '62765' },
    { id: 'longuenesse', label: 'Longuenesse', insee: '62525' },
    { id: 'saint-martin-lez-tatinghem', label: 'Saint-Martin-lez-Tatinghem', insee: '62757' },
    { id: 'arques', label: 'Arques', insee: '62040' },
    { id: 'blendecques', label: 'Blendecques', insee: '62139' },
    { id: 'wizernes', label: 'Wizernes', insee: '62902' },
  ],

  // Prix médians au m² — Source DVF (scripts/dvf-prix.py) — À VALIDER AVANT MISE EN LIGNE.
  prices: {
    '_defaut': { maison: 1630, appartement: 1820 },
    'saint-omer': { maison: 1530, appartement: 1770 },
    longuenesse: { maison: 1690, appartement: 2500 },
    'saint-martin-lez-tatinghem': { maison: 1760, appartement: 1820 },
    arques: { maison: 1630, appartement: 1820 },
    blendecques: { maison: 1530, appartement: 1820 },
    wizernes: { maison: 1700, appartement: 1820 },
  },

  priceSource: {
    label: 'DVF — Demandes de valeurs foncières (data.gouv.fr)',
    period: '2022-12 – 2025-12',
    counts: {
      '_defaut': { maison: 1324, appartement: 222 },
      'saint-omer': { maison: 346, appartement: 180 },
      longuenesse: { maison: 254, appartement: 24 },
      'saint-martin-lez-tatinghem': { maison: 164, appartement: 5 },
      arques: { maison: 286, appartement: 12 },
      blendecques: { maison: 182, appartement: 1 },
      wizernes: { maison: 92, appartement: 0 },
    },
  },

  // Pondérations et réglages repris d'Arras (mesurés sur les ventes d'Arras).
  // À recalculer : python3 scripts/dvf-ponderations.py <dossier DVF>.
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

  lead: {
    endpoint: '/lead.php',
    token: 'saint-omer-k0wH6IyG',
  },

  statsEndpoint: '/stats.php',
  pixelId: '',
  fallbackPhone: '',

  publisher: {
    name: '', // Prénom Nom de l'éditeur — obligatoire avant la mise en ligne
    email: 'contact@estimation-saint-omer.fr',
    structure: '',
    siren: '',
    address: '',
    host: {
      name: 'OVH SAS',
      address: '2 rue Kellermann, 59100 Roubaix, France',
    },
    recipientLabel: 'un conseiller immobilier partenaire exerçant dans le secteur de Saint-Omer',
    retention: '3 ans après le dernier contact',
  },
};

export default CONFIG;
