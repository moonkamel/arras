// Agent 2 — rédacteur SEO.
// Chaque jour : (1) une recherche web des actualités du logement, partagée par
// toutes les villes ; (2) pour chaque ville active, un article qui relie ces
// actualités aux faits de l'analyste (villes/<id>/data/faits.json).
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

export const SCHEMA_ARTICLE = {
  type: 'object',
  additionalProperties: false,
  required: ['titre', 'description', 'slug', 'corps', 'faits_utilises', 'sources_utilisees'],
  properties: {
    titre: { type: 'string', description: 'Titre de la page, 40 à 68 caractères, sans nom de marque' },
    description: { type: 'string', description: 'Meta description, 110 à 155 caractères' },
    slug: { type: 'string', description: 'Adresse courte en minuscules, mots séparés par des tirets, avec le nom de la ville' },
    corps: { type: 'string', description: 'Article en Markdown (## sous-titres, paragraphes, listes « - »), sans titre principal' },
    faits_utilises: { type: 'array', items: { type: 'string' }, description: 'Identifiants des faits utilisés' },
    sources_utilisees: { type: 'array', items: { type: 'string' }, description: 'URL des actualités citées' },
  },
};

const SYSTEME_ACTUALITES = `Tu es documentaliste pour des sites d'estimation immobilière dans les Hauts-de-France.
Tu cherches les actualités du logement utiles à un propriétaire qui pense vendre : taux de crédit, réglementation (DPE, fiscalité, aides), chiffres du marché, et actualité locale des villes indiquées.
Ne retiens que des informations publiées dans les 7 derniers jours, sur des sites de presse, d'institutions (Banque de France, notaires, ministères, Insee) ou d'observatoires reconnus.
Réponds en français, sous forme de liste. Pour chaque information : titre ; date de publication ; URL exacte de la page lue ; deux phrases factuelles ; les chiffres clés recopiés exactement.
N'invente rien. Si tu ne trouves rien de récent pour une ville, dis-le simplement.`;

const SYSTEME_ARTICLE = `Tu es rédacteur web pour un site d'estimation immobilière local. Tu écris pour des propriétaires qui envisagent de vendre.
Règles impératives :
- Chaque chiffre de l'article doit être recopié à l'identique depuis les FAITS ou les ACTUALITÉS fournis. Aucun autre chiffre, aucun calcul nouveau, aucune estimation.
- Une actualité n'est citée que si elle concerne vraiment le marché ; cite-la avec un lien Markdown vers son URL exacte, prise dans la liste des pages consultées.
- Pas de promesse, pas de conseil juridique ou fiscal personnalisé, pas de superlatif gratuit, pas de mention d'intelligence artificielle.
- 600 à 900 mots, phrases courtes, ton clair et concret. Structure : une introduction qui donne l'information principale, puis 3 ou 4 parties avec des sous-titres « ## » qui contiennent le nom de la ville ou d'une commune quand c'est naturel.
- Ajoute 1 ou 2 liens internes pertinents, uniquement vers les pages internes listées, sous la forme [texte](/page.html).
- Termine par un court paragraphe qui invite à estimer son bien sur le site, sans insister.
- Le sujet doit être différent des articles déjà publiés (liste fournie).`;

/** Recherche des actualités du jour (une fois par jour, toutes villes). */
export async function actualitesDuJour({ claude, date, villes, maxRecherches = 4 }) {
  const prompt = `Nous sommes le ${date}. Villes suivies : ${villes.join(', ')}.
Trouve 3 à 6 actualités du logement publiées ces 7 derniers jours, utiles à un propriétaire vendeur dans ces villes ou en France.`;
  return claude.recherche({ system: SYSTEME_ACTUALITES, prompt, maxRecherches, maxPages: 3, maxContenu: 6000, effort: 'low' });
}

/** Faits à proposer : les plus forts, en écartant ceux utilisés ces 45 derniers jours. */
export function choisirFaits(faits, articles, date, n = 8) {
  const limite = new Date(Date.parse(date) - 45 * 864e5).toISOString().slice(0, 10);
  const recents = new Set(articles.filter((a) => a.date >= limite).flatMap((a) => a.faits ?? []));
  const libres = faits.filter((f) => !recents.has(f.id) && f.poids >= 2);
  const pool = libres.length >= 3 ? libres : faits.filter((f) => f.poids >= 2);
  // Rotation déterministe parmi les plus forts : le jour de l'année décale le départ.
  const tries = [...pool].sort((a, b) => b.poids - a.poids || a.id.localeCompare(b.id));
  const jour = Math.floor(Date.parse(date) / 864e5);
  const tete = tries.filter((f) => f.poids === tries[0].poids);
  const principal = tete[jour % tete.length];
  return [principal, ...tries.filter((f) => f !== principal)].slice(0, n);
}

export const slugifier = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '');

/** Pages internes vers lesquelles l'article peut renvoyer. */
export function pagesInternes(config) {
  const P = villePaths(config.ville);
  const pages = [['/', `Estimer son bien ${aVille(config.ville)}`], [`/${P.commune}`, `Prix immobilier ${aVille(config.ville)}`], [`/${P.vendre}`, 'Vendre sa maison : étapes et délais'], [`/${P.dpe}`, 'Vendre une maison classée F ou G']];
  if (config.pages?.tendance !== false) pages.push([`/${P.evolution}`, `Évolution des prix ${aVille(config.ville)}`]);
  if (config.pages?.quartiers) pages.push([`/${P.rues}`, `Prix par quartier et par rue ${aVille(config.ville)}`]);
  for (const c of config.communes ?? []) if (c.id !== config.ville.id) pages.push([`/prix-immobilier-${c.id}.html`, `Prix immobilier à ${c.name ?? c.label ?? c.id}`]);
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
  const texte = `${a.titre}\n${a.description}\n${a.corps.replace(/\]\([^)]*\)/g, ']')}`;
  const orphelins = chiffresNonSources(texte, [...faits.map((f) => f.texte), actualites?.texte ?? '']);
  if (orphelins.length) p.push(`chiffres sans source : ${orphelins.join(', ')}`);
  return p;
}

export async function redigerArticle({ ville, faits, actualites, articles, claude, date }) {
  const { config } = ville;
  const choix = choisirFaits(faits, articles, date);
  const internes = pagesInternes({ ...config, pages: { tendance: Boolean(ville.tendance), quartiers: Boolean(ville.quartiers) } });
  const prompt = `Date : ${date}. Ville : ${config.ville.label} (secteur ${deVille(config.ville)}).

FAITS (données DVF ; le premier est l'information principale à développer) :
${choix.map((f) => `- [${f.id}] ${f.texte}`).join('\n')}

ACTUALITÉS DU JOUR :
${actualites?.texte?.trim() || '(aucune — écris un article fondé uniquement sur les faits)'}

PAGES CONSULTÉES (seules URL externes autorisées) :
${(actualites?.pages ?? []).map((x) => `- ${x.url}`).join('\n') || '(aucune)'}

PAGES INTERNES :
${internes.map(([u, t]) => `- ${u} : ${t}`).join('\n')}

ARTICLES DÉJÀ PUBLIÉS (ne pas répéter) :
${articles.slice(0, 30).map((a) => `- ${a.date} : ${a.titre}`).join('\n') || '(aucun)'}`;
  const r = await claude.json({ system: SYSTEME_ARTICLE, prompt, schema: SCHEMA_ARTICLE, maxTokens: 8000 });
  const existants = new Set(articles.map((a) => a.slug));
  let slug = slugifier(r.slug || r.titre);
  if (existants.has(slug)) slug = `${slug}-${date}`;
  const pages = new Map((actualites?.pages ?? []).map((x) => [x.url, x.titre]));
  const article = {
    date, slug,
    titre: r.titre.trim(),
    description: r.description.trim(),
    corps: r.corps.trim(),
    faits: r.faits_utilises.filter((id) => faits.some((f) => f.id === id)),
    sources: r.sources_utilisees.filter((u) => pages.has(u)).map((url) => ({ url, titre: pages.get(url) })),
    sources_utilisees: r.sources_utilisees,
    modele: claude.modele,
  };
  const problemes = verifierArticle(article, { faits, actualites, internes });
  delete article.sources_utilisees;
  return { ...article, statut: problemes.length ? 'brouillon' : 'publie', problemes };
}

export function enregistrerArticle(ville, article) {
  const dir = path.join(ville.dir, 'articles');
  mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `${article.date}-${article.slug}.json`);
  writeFileSync(f, `${JSON.stringify(article, null, 1)}\n`);
  return f;
}

/** Un article par ville active ; renvoie le bilan. */
export async function redigerDuJour({ claude, etat, villes, date, actualites: avecActus = true, maxRecherches }) {
  let actualites = etat.actualites[date] ?? null;
  if (!actualites && avecActus) {
    const noms = [];
    for (const id of villes) noms.push((await chargerVille(id)).config.ville.label);
    try {
      actualites = await actualitesDuJour({ claude, date, villes: noms, maxRecherches });
      etat.actualites[date] = actualites;
    } catch (e) {
      console.warn(`Actualités indisponibles (${e.message}) : articles fondés sur les seules données.`);
    }
  }
  const bilan = [];
  for (const id of villes) {
    const ville = await chargerVille(id);
    const articles = articlesVille(id);
    if (articles.some((a) => a.date === date)) { bilan.push({ ville: id, statut: 'deja-fait' }); continue; }
    if (!ville.faits?.faits?.length) { bilan.push({ ville: id, statut: 'sans-faits' }); continue; }
    const article = await redigerArticle({ ville, faits: ville.faits.faits, actualites, articles, claude, date });
    enregistrerArticle(ville, article);
    bilan.push({ ville: id, statut: article.statut, titre: article.titre, problemes: article.problemes, chemin: `actualites/${article.slug}.html` });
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
  const bilan = await redigerDuJour({ claude, etat, villes, date: new Date().toISOString().slice(0, 10), maxRecherches: conf.redacteur.maxRecherches });
  sauverEtat(etat);
  console.log(JSON.stringify(bilan, null, 2));
}
