// Agent 2 — rédacteur SEO.
// Cinq passages par jour (créneaux), un article par ville active à chaque
// passage, selon le plan éditorial (agents/plan.js) : actualité, commune,
// guide vendeur, quartier, analyse de marché. Les actualités du logement sont
// cherchées une fois par jour et partagées ; les chiffres viennent des faits
// de l'analyste (villes/<id>/data/faits.json).
// Garde-fous avant publication : tout chiffre doit venir des faits ou des
// actualités, tout lien externe d'une page réellement consultée, tout lien
// interne d'une page existante. Sinon l'article est gardé en brouillon.
//
//   node agents/redacteur.js [ville…]     (ANTHROPIC_API_KEY requise)

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { aVille, deVille, villePaths } from '../scripts/seo/ville.js';
import { chiffresNonSources } from './lib/chiffres.js';
import { articlesVille, chargerVille } from './lib/villes.js';
import { RUBRIQUES, choisirSujet } from './plan.js';

export const SCHEMA_ARTICLE = {
  type: 'object',
  additionalProperties: false,
  required: ['titre', 'description', 'slug', 'mot_cle', 'chiffre_cle_valeur', 'chiffre_cle_libelle', 'corps', 'faits_utilises', 'sources_utilisees'],
  properties: {
    titre: { type: 'string', description: 'Titre de la page, 40 à 68 caractères, sans nom de marque, commençant de préférence par le mot-clé' },
    mot_cle: { type: 'string', description: 'Requête Google principale visée (celle imposée si elle est fournie)' },
    chiffre_cle_valeur: { type: 'string', description: "Chiffre phare de l'article recopié d'un fait, avec son unité (ex. « 1 960 €/m² », « +5 % »), ou chaîne vide" },
    chiffre_cle_libelle: { type: 'string', description: 'Ce que mesure ce chiffre, 30 à 70 caractères (ex. « prix médian d\'une maison à Arras »), ou chaîne vide' },
    description: { type: 'string', description: 'Meta description, 110 à 155 caractères' },
    slug: { type: 'string', description: 'Adresse courte en minuscules, mots séparés par des tirets, avec le nom de la ville' },
    corps: { type: 'string', description: 'Article en Markdown (## sous-titres, paragraphes, listes « - »), sans titre principal' },
    faits_utilises: { type: 'array', items: { type: 'string' }, description: 'Identifiants des faits utilisés' },
    sources_utilisees: { type: 'array', items: { type: 'string' }, description: 'URL des actualités citées' },
  },
};

// Thèmes de veille, un par créneau (0 à 4). La rubrique de l'article suit le thème.
export const THEMES = [
  { rubrique: 'local', consigne: (v) => `l'actualité locale qui touche le logement et l'attractivité ${v.aVille} et dans le Pas-de-Calais / les Hauts-de-France : projets urbains, rénovation de quartiers, transports, grands employeurs, écoles, décisions municipales, chiffres des notaires du Nord-Pas-de-Calais, faits marquants du marché local`, recul: 7 },
  { rubrique: 'credit', consigne: () => 'les taux de crédit immobilier et la capacité d\'emprunt des acheteurs : baromètres des courtiers, Banque de France, BCE, conditions d\'octroi, prêt à taux zéro', recul: 4 },
  { rubrique: 'reglementation', consigne: () => 'la réglementation et la fiscalité qui concernent les propriétaires vendeurs : DPE et passoires thermiques, audit énergétique, MaPrimeRénov\', taxe foncière, plus-values, droits de mutation, lois logement, copropriété', recul: 5 },
  { rubrique: 'marche', consigne: () => 'le marché immobilier français : prix et volumes de ventes (notaires, FNAIM, Insee, réseaux d\'agences, portails), délais de vente, marges de négociation, tendances des acheteurs', recul: 4 },
  { rubrique: 'local', consigne: (v) => `l'actualité ${v.aVille}, dans son agglomération et dans le Pas-de-Calais qui peut intéresser un propriétaire : immobilier, urbanisme, économie, équipements, sécurité, cadre de vie`, recul: 7 },
];

const SYSTEME_VEILLE = `Tu es journaliste de veille pour un site d'estimation immobilière local. Tu cherches des informations TRÈS récentes, vérifiables, publiées par la presse (nationale, régionale comme La Voix du Nord, spécialisée), des institutions (Banque de France, notaires, ministères, Insee, collectivités) ou des observatoires reconnus.
Règles : ne retiens que des pages que tu as réellement consultées et dont la date de publication est visible et récente ; jamais d'information ancienne republiée ; n'invente rien.
Réponds uniquement par 1 à 4 blocs séparés par une ligne vide, du plus important au moins important, chacun exactement ainsi :
TITRE: <titre de l'article source>
DATE: <AAAA-MM-JJ, date de publication>
URL: <url exacte de la page lue>
RESUME: <3 phrases factuelles>
CHIFFRES: <chiffres clés recopiés exactement, ou AUCUN>
Si rien de récent ne correspond, réponds seulement : AUCUNE`;

const SYSTEME_ARTICLE = `Tu es journaliste immobilier pour un site d'estimation local. Tu écris pour des propriétaires qui envisagent de vendre. Ton article part d'une ACTUALITÉ RÉCENTE et explique ce qu'elle change concrètement pour un vendeur du secteur.
Règles impératives :
- L'actualité choisie est l'accroche : le titre et l'introduction parlent d'elle (ce qui vient de se passer, cette semaine). Cite-la avec un lien Markdown vers son URL exacte.
- Les faits DVF (prix des ventes passées) servent seulement de repères locaux, présentés comme « les ventes enregistrées ces dernières années » : jamais en titre, jamais comme une nouvelle, sans mettre en avant une année passée.
- Chaque chiffre de l'article doit être recopié à l'identique depuis l'ACTUALITÉ ou les FAITS fournis. Aucun autre chiffre, aucun calcul nouveau, aucune prévision chiffrée.
- Pas de promesse, pas de conseil juridique ou fiscal personnalisé, pas de superlatif gratuit, pas de mention d'intelligence artificielle.
- 700 à 1 000 mots, phrases courtes, ton de presse spécialisée, concret. Structure : une introduction de 2 à 3 phrases qui donne l'information et contient le MOT-CLÉ ; puis 3 à 5 parties avec des sous-titres « ## » informatifs ; au moins une liste à puces « ce que ça change pour vous » ou équivalent.
- Le titre (40 à 68 caractères) est un titre d'actualité, précis, avec le nom de la ville quand le sujet est local ou quand l'angle est local ; pas de titre racoleur.
- Ajoute 2 ou 3 liens internes pertinents, uniquement vers les pages internes listées (y compris les articles déjà publiés), sous la forme [texte descriptif](/page.html).
- Termine par un court paragraphe qui invite à faire estimer son bien sur le site, sans insister.`;

const SYSTEME_EVERGREEN = `Tu es journaliste immobilier pour un site d'estimation local. Tu écris pour des propriétaires qui envisagent de vendre.
Règles impératives :
- Chaque chiffre de l'article doit être recopié à l'identique depuis les FAITS fournis. Aucun autre chiffre, aucun calcul nouveau, aucune estimation. Présente les prix comme « les ventes enregistrées ces dernières années », sans année passée dans le titre.
- Pas de promesse, pas de conseil juridique ou fiscal personnalisé, pas de superlatif gratuit, pas de mention d'intelligence artificielle.
- 700 à 1 000 mots, phrases courtes, ton clair et concret. Structure : une introduction de 2 à 3 phrases qui contient le MOT-CLÉ, puis 3 à 5 parties avec des sous-titres « ## » informatifs, une liste à puces au moins.
- Le titre contient le mot-clé (ou le lieu et l'essentiel de la requête).
- Ajoute 2 ou 3 liens internes pertinents, uniquement vers les pages internes listées, sous la forme [texte descriptif](/page.html).
- Termine par un court paragraphe qui invite à estimer son bien sur le site, sans insister.
- Le sujet doit être différent des articles déjà publiés (liste fournie).`;

/** Lit les blocs TITRE/DATE/URL/RESUME/CHIFFRES de la veille. */
export function lireVeille(texte) {
  return String(texte).split(/\n\s*\n/).map((b) => {
    const champ = (n) => b.match(new RegExp(`^\\s*${n}\\s*:\\s*(.+)$`, 'mi'))?.[1].trim() ?? '';
    return { titre: champ('TITRE'), date: champ('DATE').slice(0, 10), url: champ('URL').replace(/[<>]/g, ''), resume: champ('RESUME'), chiffres: champ('CHIFFRES') };
  }).filter((x) => x.titre && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && /^https?:\/\//.test(x.url));
}

/**
 * Veille d'un thème : actualités récentes, vérifiées (page réellement consultée,
 * date dans la fenêtre, jamais traitée), de la plus importante à la moins importante.
 */
export async function veille({ claude, date, ville, theme, dejaTraitees = [], maxRecherches = 3 }) {
  const debut = new Date(Date.parse(date) - theme.recul * 864e5).toISOString().slice(0, 10);
  const v = { label: ville.config.ville.label, aVille: aVille(ville.config.ville) };
  const prompt = `Nous sommes le ${date}. Cherche les informations publiées entre le ${debut} et le ${date} sur ${theme.consigne(v)}.
Déjà traitées (à écarter) :
${dejaTraitees.slice(-30).map((x) => `- ${x}`).join('\n') || '- (aucune)'}`;
  const r = await claude.recherche({ system: SYSTEME_VEILLE, prompt, maxRecherches, maxPages: 2, maxContenu: 5000, effort: 'low', maxTokens: 4000 });
  const consultees = new Set(r.pages.map((p) => p.url));
  const deja = new Set(dejaTraitees);
  const items = lireVeille(r.texte).filter((x) => x.date >= debut && x.date <= date && consultees.has(x.url) && !deja.has(x.url));
  return { items, pages: r.pages };
}

/** Faits à proposer : les plus forts, en écartant ceux utilisés ces 45 derniers jours. */
export function choisirFaits(faits, articles, date, n = 8, creneau = 0) {
  const limite = new Date(Date.parse(date) - 45 * 864e5).toISOString().slice(0, 10);
  const recents = new Set(articles.filter((a) => a.date >= limite).flatMap((a) => a.faits ?? []));
  const libres = faits.filter((f) => !recents.has(f.id) && f.poids >= 2);
  const pool = libres.length >= 3 ? libres : faits.filter((f) => f.poids >= 2);
  // Rotation déterministe parmi les plus forts : le jour de l'année décale le départ.
  const tries = [...pool].sort((a, b) => b.poids - a.poids || a.id.localeCompare(b.id));
  const jour = Math.floor(Date.parse(date) / 864e5) * 5 + creneau;
  const tete = tries.filter((f) => f.poids === tries[0].poids);
  const principal = tete[jour % tete.length];
  return [principal, ...tries.filter((f) => f !== principal)].slice(0, n);
}

const norm2 = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');

export const slugifier = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '');

/** Pages internes vers lesquelles l'article peut renvoyer. */
export function pagesInternes(config, articles = []) {
  const P = villePaths(config.ville);
  const pages = [['/', `Estimer son bien ${aVille(config.ville)}`], [`/${P.commune}`, `Prix immobilier ${aVille(config.ville)}`], [`/${P.vendre}`, 'Vendre sa maison : étapes et délais'], [`/${P.dpe}`, 'Vendre une maison classée F ou G']];
  if (config.pages?.tendance !== false) pages.push([`/${P.evolution}`, `Évolution des prix ${aVille(config.ville)}`]);
  if (config.pages?.quartiers) pages.push([`/${P.rues}`, `Prix par quartier et par rue ${aVille(config.ville)}`]);
  for (const c of config.communes ?? []) if (c.id !== config.ville.id) pages.push([`/prix-immobilier-${c.id}.html`, `Prix immobilier à ${c.name ?? c.label ?? c.id}`]);
  for (const a of articles.filter((x) => x.statut === 'publie').slice(0, 20)) pages.push([`/actualites/${a.slug}.html`, `Article : ${a.titre}`]);
  return pages;
}

/** Problèmes qui empêchent la publication ([] = publiable). */
export function verifierArticle(a, { faits, actualites, internes }) {
  const p = [];
  if (a.titre.length < 25 || a.titre.length > 75) p.push(`titre de ${a.titre.length} caractères`);
  if (a.description.length < 80 || a.description.length > 170) p.push(`description de ${a.description.length} caractères`);
  const mots = a.corps.split(/\s+/).length;
  if (mots < 450 || mots > 1200) p.push(`${mots} mots`);
  if (/^#\s/m.test(a.corps)) p.push('titre principal (#) dans le corps');
  const liens = [...a.corps.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]);
  const consultees = new Set((actualites?.pages ?? []).map((x) => x.url));
  const permisInternes = new Set(internes.map(([u]) => u));
  for (const u of liens) {
    if (u.startsWith('/')) { if (!permisInternes.has(u)) p.push(`lien interne inconnu ${u}`); } else if (!consultees.has(u)) p.push(`lien externe non consulté ${u}`);
  }
  for (const u of a.sources_utilisees ?? []) if (!consultees.has(u)) p.push(`source non consultée ${u}`);
  if (a.motCle) {
    const norm = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const debut = norm(`${a.titre} ${a.corps.slice(0, 700)}`);
    const manquants = norm(a.motCle).split(/[^a-z0-9]+/).filter((m) => m.length > 3 && !debut.includes(m));
    if (manquants.length) p.push(`mot-clé absent du titre et de l'introduction (${manquants.join(', ')})`);
  }
  if (a.lieu && !norm2(a.titre).includes(norm2(a.lieu))) p.push(`lieu « ${a.lieu} » absent du titre`);
  const texte = `${a.titre}\n${a.description}\n${a.chiffreCle ? `${a.chiffreCle.valeur} ${a.chiffreCle.libelle}\n` : ''}${a.corps.replace(/\]\([^)]*\)/g, ']')}`;
  const orphelins = chiffresNonSources(texte, [...faits.map((f) => f.texte), actualites?.texte ?? '']);
  if (orphelins.length) p.push(`chiffres sans source : ${orphelins.join(', ')}`);
  return p;
}

const NOMS_RUBRIQUES = { local: 'Actualité locale', credit: 'Taux et crédit', reglementation: 'Réglementation et fiscalité', marche: 'Marché immobilier', commune: 'Prix par commune', quartier: 'Prix par quartier', guide: 'Conseils pour vendre' };

/**
 * Rédige un article. Avec `actu` (une information de la veille), l'article
 * part de cette actualité ; sinon il traite un `sujet` du plan éditorial.
 */
export async function redigerArticle({ ville, faits, actualites = null, actu = null, articles, claude, date, rubrique = 'marche', sujet = null, creneau = 0 }) {
  const { config } = ville;
  let choix = choisirFaits(faits, articles, date, 8, creneau);
  if (sujet) {
    const propres = faits.filter(sujet.faits).sort((x, y) => y.poids - x.poids);
    if (propres.length) choix = [...propres, ...choix.filter((f) => !propres.includes(f))].slice(0, 12);
  }
  if (actu && !actualites) actualites = { texte: `${actu.titre} (${actu.date}) — ${actu.url}\n${actu.resume}\nChiffres : ${actu.chiffres}`, pages: [{ url: actu.url, titre: actu.titre }] };
  const internes = pagesInternes({ ...config, pages: { tendance: Boolean(ville.tendance), quartiers: Boolean(ville.quartiers) } }, articles);
  const tete = actu
    ? `ACTUALITÉ À TRAITER (publiée le ${actu.date}) :
Titre : ${actu.titre}
URL : ${actu.url}
Résumé : ${actu.resume}
Chiffres : ${actu.chiffres}
MOT-CLÉ : à choisir — la requête qu'un propriétaire ${aVille(config.ville)} taperait pour trouver cette information (3 à 7 mots).`
    : `SUJET : ${sujet?.consigne ?? `Analyse du marché immobilier ${aVille(config.ville)} pour un vendeur.`}
MOT-CLÉ : ${sujet ? `${sujet.motCle} (imposé)` : `à choisir (3 à 6 mots, avec ${config.ville.label})`}${sujet?.rues?.length ? `\nRUES PRINCIPALES DU QUARTIER (noms utilisables) : ${sujet.rues.join(', ')}` : ''}`;
  const prompt = `Date : ${date}. Ville : ${config.ville.label} (secteur ${deVille(config.ville)}).
RUBRIQUE : ${NOMS_RUBRIQUES[rubrique] ?? RUBRIQUES[rubrique]?.nom ?? rubrique}
${tete}

FAITS LOCAUX (ventes DVF des dernières années, repères seulement) :
${choix.map((f) => `- [${f.id}] ${f.texte}`).join('\n')}

PAGES CONSULTÉES (seules URL externes autorisées) :
${(actualites?.pages ?? []).map((x) => `- ${x.url}`).join('\n') || '(aucune)'}

PAGES INTERNES :
${internes.map(([u, t]) => `- ${u} : ${t}`).join('\n')}

ARTICLES DÉJÀ PUBLIÉS (ne pas répéter) :
${articles.slice(0, 40).map((a) => `- ${a.date} : ${a.titre}`).join('\n') || '(aucun)'}`;
  const r = await claude.json({ system: actu ? SYSTEME_ARTICLE : SYSTEME_EVERGREEN, prompt, schema: SCHEMA_ARTICLE, maxTokens: 10000 });
  const existants = new Set(articles.map((a) => a.slug));
  let slug = slugifier(r.slug || r.titre);
  if (existants.has(slug)) slug = `${slug}-${date}`;
  const pages = new Map((actualites?.pages ?? []).map((x) => [x.url, x.titre]));
  const article = {
    date, slug,
    publieLe: new Date().toISOString(),
    creneau,
    rubrique,
    sujet: sujet?.id ?? null,
    ...(actu ? { actu: { url: actu.url, date: actu.date, titre: actu.titre } } : {}),
    lieu: sujet?.lieu ?? null,
    motCle: (sujet?.motCle ?? r.mot_cle ?? '').trim(),
    titre: r.titre.trim(),
    description: r.description.trim(),
    chiffreCle: r.chiffre_cle_valeur?.trim() ? { valeur: r.chiffre_cle_valeur.trim(), libelle: (r.chiffre_cle_libelle ?? '').trim() } : null,
    corps: r.corps.trim(),
    faits: r.faits_utilises.filter((id) => faits.some((f) => f.id === id)),
    sources: r.sources_utilisees.filter((u) => pages.has(u)).map((url) => ({ url, titre: pages.get(url) })),
    sources_utilisees: r.sources_utilisees,
    modele: claude.modele,
  };
  const problemes = verifierArticle(article, { faits, actualites, internes });
  if (actu && !article.corps.includes(`](${actu.url})`)) problemes.push("l'actualité source n'est pas citée");
  delete article.sources_utilisees;
  if (!article.lieu) delete article.lieu;
  return { ...article, statut: problemes.length ? 'brouillon' : 'publie', problemes };
}

export function enregistrerArticle(ville, article) {
  const dir = path.join(ville.dir, 'articles');
  mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `${article.date}-${article.slug}.json`);
  writeFileSync(f, `${JSON.stringify(article, null, 1)}\n`);
  return f;
}

/**
 * Un passage du rédacteur : pour chaque ville active, veille sur le thème du
 * créneau puis un article sur l'actualité la plus importante encore jamais
 * traitée ; à défaut d'actualité fraîche, un sujet du plan éditorial.
 */
export async function redigerDuJour({ claude, etat, villes, date, maxRecherches = 3, parJour = 5 }) {
  etat.actusTraitees ??= [];
  const bilan = [];
  for (const id of villes) {
    const ville = await chargerVille(id);
    const articles = articlesVille(id);
    const creneau = articles.filter((a) => a.date === date).length;
    if (creneau >= parJour) { bilan.push({ ville: id, statut: 'quota-atteint' }); continue; }
    if (!ville.faits?.faits?.length) { bilan.push({ ville: id, statut: 'sans-faits' }); continue; }
    const theme = THEMES[creneau % THEMES.length];
    let actu = null;
    let pages = [];
    try {
      const v = await veille({ claude, date, ville, theme, dejaTraitees: etat.actusTraitees.map((x) => x.url), maxRecherches });
      actu = v.items[0] ?? null;
      pages = v.pages;
    } catch (e) {
      console.warn(`Veille indisponible (${e.message}).`);
    }
    let article;
    if (actu) {
      etat.actusTraitees.push({ url: actu.url, date, ville: id });
      etat.actusTraitees = etat.actusTraitees.slice(-500);
      const actualites = { texte: `${actu.titre} (${actu.date})\n${actu.resume}\nChiffres : ${actu.chiffres}`, pages: pages.length ? pages : [{ url: actu.url, titre: actu.titre }] };
      article = await redigerArticle({ ville, faits: ville.faits.faits, actualites, actu, articles, claude, date, rubrique: theme.rubrique, creneau });
    } else {
      const sujet = choisirSujet(ville, articles, ['commune', 'guide', 'quartier'][creneau % 3]);
      article = await redigerArticle({ ville, faits: ville.faits.faits, articles, claude, date, rubrique: sujet?.rubrique ?? 'marche', sujet, creneau });
    }
    enregistrerArticle(ville, article);
    bilan.push({ ville: id, statut: article.statut, rubrique: article.rubrique, titre: article.titre, problemes: article.problemes, chemin: `actualites/${article.slug}.html` });
  }
  return bilan;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { default: conf } = await import('./config.js');
  const { creerClaude } = await import('./lib/claude.js');
  const { chargerEtat, sauverEtat } = await import('./lib/etat.js');
  const claude = creerClaude({ modele: conf.modele });
  if (!claude) { console.error('ANTHROPIC_API_KEY absente.'); process.exit(1); }
  const etat = chargerEtat();
  const villes = process.argv.slice(2).length ? process.argv.slice(2) : conf.villesActives;
  const bilan = await redigerDuJour({ claude, etat, villes, date: new Date().toISOString().slice(0, 10), maxRecherches: conf.redacteur.maxRecherches, parJour: conf.redacteur.articlesParVilleParJour });
  sauverEtat(etat);
  console.log(JSON.stringify(bilan, null, 2));
}
