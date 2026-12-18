// Agent 1 — analyste de données.
// Lit les statistiques DVF de chaque ville (villes/<id>/data/*.json, produites
// par scripts/dvf-*.py) et en tire des « faits » : phrases courtes, exactes et
// datées, chacune avec sa source. Pas d'IA ici : tout est calculé, donc rien
// ne peut être inventé. Les faits nourrissent le rédacteur (articles) et le
// commercial (e-mails aux agences, bulletins mensuels).
//
//   node agents/analyste.js            toutes les villes
//   node agents/analyste.js arras lens certaines villes

import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { formatEur, formatPpm, num } from '../scripts/seo/build.js';
import { aVille, deVille } from '../scripts/seo/ville.js';
import { chargerVille, listeVilles } from './lib/villes.js';

const NBSP = ' ';
const TYPES = { maison: ['maison', 'maisons', 'une maison'], appartement: ['appartement', 'appartements', 'un appartement'] };
const SOURCE = 'Demandes de valeurs foncières (DVF), DGFiP, data.gouv.fr';
export const MIN_VENTES = 15;

const pctTexte = (x) => `${num(Math.round(Math.abs(x) * 1000) / 10).replace('.', ',')}${NBSP}%`;
const variation = (x) => (Math.abs(x) < 0.005 ? 'stable' : `${x > 0 ? 'en hausse' : 'en baisse'} de ${pctTexte(x)}`);
// Écarte les médianes aberrantes (ventes en bloc d'un immeuble, etc.).
const plausible = (ppm, ref) => !ref || (ppm >= ref * 0.5 && ppm <= ref * 2);
const vendus = (type) => (type === 'maison' ? 'vendues' : 'vendus');
const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const fr = (ym) => {
  const M = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const [y, m] = ym.split('-');
  return `${M[Number(m) - 1]} ${y}`;
};

/** Faits d'une ville. `reseau` : statistiques des autres villes, pour les comparaisons. */
export function genererFaits({ config, stats, tendance, quartiers }, reseau = []) {
  const v = config.ville;
  const faits = [];
  const ajoute = (id, sujet, texte, poids, extra = {}) => faits.push({ id, sujet, texte, poids, source: SOURCE, ...extra });
  const [debut, fin] = (stats.period.match(/\d{4}-\d{2}/g) ?? []);
  const periode = debut ? `de ${fr(debut)} à ${fr(fin)}` : stats.period;
  const centre = quartiers?.ville ?? stats.communes?.[v.insee] ?? {};

  for (const [type, [nom, noms, un]] of Object.entries(TYPES)) {
    const c = centre[type];
    if (c?.n >= MIN_VENTES && c.median_ppm) {
      ajoute(`prix-${type}`, 'prix', `Prix médian ${type === 'maison' ? "d'une maison" : "d'un appartement"} ${aVille(v)} : ${formatPpm(c.median_ppm)}, d'après ${num(c.n)} ventes ${periode}. La moitié des ventes se situe entre ${formatPpm(c.p25_ppm)} et ${formatPpm(c.p75_ppm)}.`, 5);
      if (c.median_price && c.median_surface) {
        ajoute(`prix-median-${type}`, 'prix', `${majuscule(un)} ${aVille(v)} se vend en médiane ${formatEur(c.median_price)}, pour une surface médiane de ${num(c.median_surface)}${NBSP}m² (${periode}).`, 3);
        for (const budget of [150000, 250000]) {
          ajoute(`budget-${type}-${budget}`, 'budget', `Avec ${formatEur(budget)}, on peut viser environ ${num(Math.round(budget / c.median_ppm))}${NBSP}m² ${type === 'maison' ? 'de maison' : "d'appartement"} ${aVille(v)}, au prix médian de ${formatPpm(c.median_ppm)}.`, 2);
        }
      }
    }

    // Évolution annuelle (tendance.ville, ventes de la ville principale).
    const serie = (tendance?.ville?.[type] ?? []).filter((x) => x.n >= MIN_VENTES);
    if (serie.length >= 2) {
      const [a, b] = serie.slice(-2);
      const d = b.median_ppm / a.median_ppm - 1;
      ajoute(`evolution-${type}`, 'evolution', `Le prix médian des ${noms} ${aVille(v)} est ${variation(d)} en ${b.year} par rapport à ${a.year} : ${formatPpm(b.median_ppm)} contre ${formatPpm(a.median_ppm)}.`, 5);
      const premier = serie[0];
      if (premier.year < a.year) {
        const d0 = b.median_ppm / premier.median_ppm - 1;
        ajoute(`evolution-longue-${type}`, 'evolution', `Depuis ${premier.year}, le prix médian des ${noms} ${aVille(v)} est ${variation(d0)} (${formatPpm(premier.median_ppm)} en ${premier.year}, ${formatPpm(b.median_ppm)} en ${b.year}).`, 3);
      }
      const dn = b.n / a.n - 1;
      ajoute(`volume-${type}`, 'volume', `${num(b.n)} ${noms} ont été ${vendus(type)} ${aVille(v)} en ${b.year}, contre ${num(a.n)} en ${a.year} (${dn >= 0 ? '+' : '−'}${pctTexte(dn)}).`, 3);
    }

    // Ville comparée à son secteur.
    const z = stats.zone?.[type];
    if (c?.n >= MIN_VENTES && z?.n >= MIN_VENTES) {
      const d = c.median_ppm / z.median_ppm - 1;
      ajoute(`ville-secteur-${type}`, 'comparaison', Math.abs(d) < 0.02
        ? `Les ${noms} ${deVille(v)} se vendent au même prix que dans les communes voisines : ${formatPpm(c.median_ppm)} contre ${formatPpm(z.median_ppm)} pour l'ensemble du secteur.`
        : `Les ${noms} ${deVille(v)} se vendent ${pctTexte(d)} ${d > 0 ? 'plus cher' : 'moins cher'} que dans l'ensemble du secteur : ${formatPpm(c.median_ppm)} contre ${formatPpm(z.median_ppm)}.`, 3);
    }

    // Communes du secteur : extrêmes et évolutions.
    const communes = Object.entries(stats.communes ?? {})
      .map(([insee, x]) => ({ insee, name: x.name, ...x[type] }))
      .filter((x) => x.n >= MIN_VENTES && x.median_ppm && plausible(x.median_ppm, c?.median_ppm));
    if (communes.length >= 3) {
      communes.sort((a, b) => b.median_ppm - a.median_ppm);
      const [haut, bas] = [communes[0], communes.at(-1)];
      ajoute(`commune-chere-${type}`, 'commune', `${haut.name}${haut.insee === v.insee ? ' est elle-même' : ' est'} la commune la plus chère du secteur ${deVille(v)} pour ${un} : ${formatPpm(haut.median_ppm)} (${num(haut.n)} ventes), contre ${formatPpm(bas.median_ppm)} à ${bas.name}, la moins chère.`, 4, { commune: haut.insee });
      for (const x of communes) {
        ajoute(`commune-${x.insee}-${type}`, 'commune', `Prix médian ${type === 'maison' ? "d'une maison" : "d'un appartement"} à ${x.name} : ${formatPpm(x.median_ppm)}, sur ${num(x.n)} ventes ${periode}.`, 1, { commune: x.insee });
      }
      const evol = communes.map((x) => {
        const ys = Object.entries(x.years ?? {}).filter(([, y]) => y.n >= 20).sort(([a], [b]) => a.localeCompare(b));
        if (ys.length < 2) return null;
        const [[ya, a], [yb, b]] = ys.slice(-2);
        return { ...x, ya, yb, a: a.median_ppm, b: b.median_ppm, d: b.median_ppm / a.median_ppm - 1 };
      }).filter(Boolean).sort((p, q) => q.d - p.d);
      if (evol.length >= 3) {
        const h = evol[0];
        if (h.d > 0.01) ajoute(`commune-hausse-${type}`, 'evolution', `Plus forte hausse du secteur pour les ${noms} : ${h.name}, ${variation(h.d)} entre ${h.ya} et ${h.yb} (${formatPpm(h.a)} puis ${formatPpm(h.b)}).`, 4, { commune: h.insee });
        const l = evol.at(-1);
        if (l.d < -0.01) ajoute(`commune-baisse-${type}`, 'evolution', `Plus forte baisse du secteur pour les ${noms} : ${l.name}, ${variation(l.d)} entre ${l.ya} et ${l.yb} (${formatPpm(l.a)} puis ${formatPpm(l.b)}).`, 4, { commune: l.insee });
      }
    }

    // Quartiers et rues de la ville principale.
    const qs = (quartiers?.quartiers ?? []).filter((q) => q[type]?.n >= MIN_VENTES && q[type].median_ppm && plausible(q[type].median_ppm, c?.median_ppm)).sort((a, b) => b[type].median_ppm - a[type].median_ppm);
    if (qs.length >= 3) {
      const [h, b] = [qs[0], qs.at(-1)];
      ajoute(`quartier-ecart-${type}`, 'quartier', `${majuscule(aVille(v))}, le quartier le plus cher pour ${un} est ${h.name} (${formatPpm(h[type].median_ppm)}), le moins cher ${b.name} (${formatPpm(b[type].median_ppm)}) : un écart de ${pctTexte(h[type].median_ppm / b[type].median_ppm - 1)}.`, 4);
    }
    // Fiche de chaque quartier (sert aux articles « quartier » du plan éditorial).
    for (const q of (quartiers?.quartiers ?? []).filter((x) => x[type]?.n >= MIN_VENTES && x[type].median_ppm && plausible(x[type].median_ppm, c?.median_ppm))) {
      const x = q[type];
      ajoute(`quartier-${q.id}-${type}`, 'quartier', `Quartier ${q.name} ${aVille(v)} : prix médian ${type === 'maison' ? "d'une maison" : "d'un appartement"} de ${formatPpm(x.median_ppm)}, sur ${num(x.n)} ventes ${periode}${x.p25_ppm && x.p75_ppm ? ` ; la moitié des ventes entre ${formatPpm(x.p25_ppm)} et ${formatPpm(x.p75_ppm)}` : ''}${x.median_price && x.median_surface ? ` ; prix médian ${formatEur(x.median_price)} pour ${num(x.median_surface)}${NBSP}m²` : ''}.`, 1, { quartier: q.id });
    }
    const rues = (quartiers?.rues?.[type] ?? []).filter((r) => r.n >= 8 && plausible(r.median_ppm, c?.median_ppm)).sort((a, b) => b.median_ppm - a.median_ppm);
    if (rues.length >= 3) {
      const r = rues[0];
      ajoute(`rue-chere-${type}`, 'rue', `Parmi les rues ${deVille(v)} qui comptent au moins 8 ventes ${type === 'maison' ? 'de maisons' : "d'appartements"}, la plus chère est ${r.rue}${r.quartier ? ` (${r.quartier})` : ''} : ${formatPpm(r.median_ppm)} en médiane sur ${num(r.n)} ventes.`, 3);
    }

    // Comparaison entre les villes suivies.
    const autres = reseau.map((x) => ({ label: x.label, ppm: x[type] })).filter((x) => x.ppm);
    if (c?.median_ppm && autres.length >= 2) {
      const toutes = [...autres, { label: v.label, ppm: c.median_ppm, moi: true }].sort((a, b) => b.ppm - a.ppm);
      const rang = toutes.findIndex((x) => x.moi) + 1;
      const liste = toutes.map((x) => `${x.label} ${formatPpm(x.ppm)}`).join(', ');
      ajoute(`reseau-${type}`, 'comparaison', `Parmi les ${toutes.length} villes des Hauts-de-France que nous suivons, ${v.label} se classe ${rang === 1 ? '1re' : `${rang}e`} pour le prix médian ${type === 'maison' ? 'des maisons' : 'des appartements'} (${liste}).`, 3);
    }
  }

  // Terrain : effet sur le prix des maisons (secteur entier).
  const t = stats.zone?.maison?.terrain;
  if (t?.moins_150?.n >= MIN_VENTES && t?.plus_800?.n >= MIN_VENTES) {
    ajoute('terrain-maison', 'terrain', `Dans le secteur ${deVille(v)}, une maison avec moins de 150${NBSP}m² de terrain se vend en médiane ${formatPpm(t.moins_150.median_ppm)}, contre ${formatPpm(t.plus_800.median_ppm)} avec plus de 800${NBSP}m² de terrain.`, 3);
  }
  const m = centre.maison;
  const a = centre.appartement;
  if (m?.n >= MIN_VENTES && a?.n >= MIN_VENTES) {
    const d = a.median_ppm / m.median_ppm - 1;
    ajoute('maison-appartement', 'comparaison', `${majuscule(aVille(v))}, le mètre carré d'appartement (${formatPpm(a.median_ppm)}) coûte ${pctTexte(d)} ${d > 0 ? 'de plus' : 'de moins'} que celui d'une maison (${formatPpm(m.median_ppm)}).`, 3);
  }
  return faits;
}

/** Prix médians de la ville principale (pour les comparaisons entre villes). */
export function resumeVille({ config, stats, quartiers }) {
  const c = quartiers?.ville ?? stats?.communes?.[config.ville.insee] ?? {};
  const p = (t) => (c[t]?.n >= MIN_VENTES ? c[t].median_ppm : null);
  return { id: config.ville.id, label: config.ville.label, maison: p('maison'), appartement: p('appartement') };
}

export async function analyser(ids, { aujourdhui = new Date().toISOString().slice(0, 10), ecrire = true } = {}) {
  const toutes = await Promise.all(listeVilles().map((id) => chargerVille(id)));
  const avecStats = toutes.filter((x) => x.stats);
  const resumes = avecStats.map(resumeVille);
  const bilan = [];
  for (const ville of avecStats.filter((x) => !ids.length || ids.includes(x.id))) {
    const faits = genererFaits(ville, resumes.filter((r) => r.id !== ville.id));
    const contenu = { ville: ville.id, genere: aujourdhui, periode: ville.stats.period, derniereVente: ville.stats.last_sale, faits };
    if (ecrire) writeFileSync(path.join(ville.dir, 'data', 'faits.json'), `${JSON.stringify(contenu, null, 1)}\n`);
    bilan.push({ ville: ville.id, faits: faits.length });
  }
  return bilan;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bilan = await analyser(process.argv.slice(2));
  for (const b of bilan) console.log(`${b.ville} : ${b.faits} faits`);
}
