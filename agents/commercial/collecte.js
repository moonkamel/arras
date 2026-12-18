// Collecte des agences immobilières d'une ville et de ses communes :
//  - annuaire officiel des entreprises (recherche-entreprises.api.gouv.fr),
//    code NAF 68.31Z « Agences immobilières », établissements actifs ;
//  - OpenStreetMap (Overpass), qui donne souvent le site web et l'e-mail.
// Seules des données professionnelles publiques sont gardées (nom, adresse,
// site, e-mail de contact) : pas de nom de dirigeant.

const API_ENTREPRISES = 'https://recherche-entreprises.api.gouv.fr/search';
const OVERPASS = 'https://overpass-api.de/api/interpreter';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export const normaliserNom = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\b(sarl|sas|sasu|eurl|sa|sci|sci|agence|immobiliere|immobilier|immo|cabinet|groupe|et|de|la|le|les|du|des|l|d)\b/g, ' ')
  .replace(/[^a-z0-9]+/g, ' ').trim();

const titre = (s) => String(s ?? '').toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

/** Établissements actifs 68.31Z d'une commune (code INSEE). */
export async function agencesSirene(insee, { fetch = globalThis.fetch, maxPages = 6 } = {}) {
  const agences = [];
  for (let page = 1; page <= maxPages; page++) {
    const url = `${API_ENTREPRISES}?activite_principale=68.31Z&code_commune=${insee}&etat_administratif=A&per_page=25&page=${page}`;
    const r = await fetch(url, { headers: { accept: 'application/json' } });
    if (r.status === 429) { await pause(2000); page -= 1; continue; }
    if (!r.ok) throw new Error(`recherche-entreprises ${r.status} pour ${insee}`);
    const j = await r.json();
    for (const e of j.results ?? []) {
      const etabs = (e.matching_etablissements ?? []).filter((x) => x.etat_administratif !== 'F' && (!x.commune || x.commune === insee));
      for (const x of etabs) {
        const enseigne = (x.liste_enseignes ?? [])[0] || x.nom_commercial || e.nom_complet || e.nom_raison_sociale;
        agences.push({
          cle: x.siret,
          siret: x.siret,
          siren: e.siren,
          nom: titre(enseigne),
          raisonSociale: e.nom_raison_sociale || e.nom_complet || '',
          adresse: x.adresse ?? '',
          codePostal: x.code_postal ?? '',
          insee,
          source: 'recherche-entreprises',
        });
      }
    }
    if (page >= (j.total_pages ?? 1)) break;
    await pause(200); // limite publique : 7 requêtes par seconde
  }
  return agences;
}

/** Agences cartographiées dans OpenStreetMap, dans le rectangle [sud, ouest, nord, est]. */
export async function agencesOsm(bbox, { fetch = globalThis.fetch } = {}) {
  const b = bbox.join(',');
  const q = `[out:json][timeout:60];(nwr["office"="estate_agent"](${b});nwr["shop"="estate_agent"](${b}););out center tags;`;
  const r = await fetch(OVERPASS, { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'user-agent': 'estimation-agents/1.0' } });
  if (!r.ok) throw new Error(`Overpass ${r.status}`);
  const j = await r.json();
  return (j.elements ?? []).filter((e) => e.tags?.name).map((e) => {
    const t = e.tags;
    return {
      cle: `osm:${e.type}/${e.id}`,
      nom: t.name,
      site: t.website || t['contact:website'] || '',
      email: (t.email || t['contact:email'] || '').split(';')[0].trim(),
      telephone: t.phone || t['contact:phone'] || '',
      codePostal: t['addr:postcode'] || '',
      commune: t['addr:city'] || '',
      source: 'osm',
    };
  });
}

/** Rapproche les fiches OSM des établissements SIRENE (même code postal, noms proches). */
export function fusionner(sirene, osm) {
  const resultat = sirene.map((a) => ({ ...a }));
  const restants = [];
  for (const o of osm) {
    const no = new Set(normaliserNom(o.nom).split(' ').filter((w) => w.length > 2));
    const cible = resultat.find((a) => {
      if (o.codePostal && a.codePostal && o.codePostal !== a.codePostal) return false;
      const na = normaliserNom(a.nom).split(' ').filter((w) => w.length > 2);
      return na.length && no.size && na.filter((w) => no.has(w)).length / Math.min(na.length, no.size) >= 0.6;
    });
    if (cible) {
      cible.site ||= o.site;
      cible.email ||= o.email;
      cible.telephone ||= o.telephone;
      if (o.email && !cible.emailSource) cible.emailSource = 'osm';
    } else if (o.email || o.site) restants.push({ ...o, emailSource: o.email ? 'osm' : undefined });
  }
  return [...resultat, ...restants];
}

/** Ajoute les nouvelles agences à l'état sans écraser ce qui est déjà connu. */
export function enregistrerProspects(etat, agences, { ville, date }) {
  let nouveaux = 0;
  for (const a of agences) {
    const exist = etat.prospects[a.cle];
    if (exist) {
      exist.site ||= a.site;
      if (!exist.email && a.email) { exist.email = a.email.toLowerCase(); exist.emailSource = a.emailSource ?? a.source; }
      continue;
    }
    etat.prospects[a.cle] = {
      ...a,
      email: a.email ? a.email.toLowerCase() : '',
      ville,
      statut: a.email ? 'a_contacter' : 'sans_email',
      creeLe: date,
      relances: 0,
      historique: [],
    };
    nouveaux += 1;
  }
  return nouveaux;
}

export async function collecter({ etat, ville, fetch = globalThis.fetch, date }) {
  const { config } = ville;
  const sirene = [];
  for (const c of config.communes) sirene.push(...await agencesSirene(c.insee, { fetch }));
  let osm = [];
  try {
    if (config.ville.bbox) osm = await agencesOsm(config.ville.bbox, { fetch });
  } catch (e) {
    console.warn(`OpenStreetMap indisponible (${e.message}) : annuaire officiel seul.`);
  }
  const agences = fusionner(sirene, osm);
  return { trouvees: agences.length, nouvelles: enregistrerProspects(etat, agences, { ville: ville.id, date }) };
}
