// Contenu propre à chaque commune voisine de la ville principale : portrait chiffré (ventes
// DVF), équipements recensés par l'IGN et communes limitrophes.
// Données : villes/<id>/data/seo-stats.json (scripts/dvf-stats.py) et seo-contexte.json
// (scripts/quartiers-contexte.py). Aucun avis subjectif sur la vie locale.

import {
  NBSP, num, pct, esc, formatPpm, frPeriod, communePath, priceInfo,
} from './build.js';
import {
  ordinal, share, andJoin, versus, equipList,
} from './quartiers.js';
import { deVille } from './ville.js';

const LABEL = { maison: 'maisons', appartement: 'appartements' };
const de = (name) => (/^[AEIOUYÉÈÂÎaeiouyéèâî]/.test(name) ? `d'${name}` : `de ${name}`);
const km = (x) => `${String(x).replace('.', ',')}${NBSP}km`;

/** Rang au prix médian au m² parmi les communes du secteur (ville principale comprise) où un prix est publié. */
function priceRank(ctx, c, type) {
  const list = ctx.config.communes
    .map((x) => ({ x, p: priceInfo(x, type, ctx) }))
    .filter(({ p }) => p.kind === 'local')
    .sort((a, b) => b.p.price - a.p.price);
  const i = list.findIndex(({ x }) => x.id === c.id);
  if (i < 0) return null;
  const n = list.length;
  if (i === 0) return `le plus cher des ${n} communes du secteur où un prix est publié`;
  if (i === n - 1) return `le moins cher des ${n} communes du secteur où un prix est publié`;
  return `${ordinal(i + 1)} sur ${n} communes du secteur, du plus cher au moins cher`;
}

function trend(s, type) {
  const years = Object.entries(s?.years ?? {}).filter(([, v]) => v.n >= 30);
  if (years.length < 2) return null;
  const [[y0, a], [y1, b]] = [years[0], years.at(-1)];
  const d = b.median_ppm / a.median_ppm - 1;
  const how = Math.abs(d) < 0.03 ? 'quasi stable' : `${d > 0 ? 'en hausse' : 'en baisse'} de ${pct(d)}`;
  return `De ${y0} à ${y1}, la médiane des ${LABEL[type]} est passée de ${formatPpm(a.median_ppm)} à ${formatPpm(b.median_ppm)}, ${how} (années d'au moins 30 ventes).`;
}

function portrait(ctx, c, k) {
  const { config, stats } = ctx;
  const name = esc(c.label);
  const st = stats.communes[c.insee] ?? {};
  const houses = st.maison?.n ?? 0;
  const flats = st.appartement?.n ?? 0;
  const total = houses + flats;
  const period = esc(frPeriod(config.priceSource.period));

  const p1 = [];
  if (k?.population) {
    p1.push(`${name} compte ${num(k.population)} habitants (INSEE${k.recensement ? `, recensement ${k.recensement}` : ''}).`);
  }
  if (k?.mairie_km) p1.push(`Sa mairie est à ${km(k.mairie_km)} de l'hôtel de ville ${deVille(ctx.config.ville)}, à vol d'oiseau.`);
  if (total) {
    const mix = houses / total;
    if (mix === 1) p1.push(`Les ${num(total)} logements vendus de ${period} sont tous des maisons.`);
    else if (mix >= 0.75) p1.push(`Les ventes y sont surtout des maisons&nbsp;: ${share(mix)} des ${num(total)} logements vendus de ${period}.`);
    else if (mix <= 1 / 3) p1.push(`Les appartements y dominent&nbsp;: ${share(1 - mix)} des ${num(total)} logements vendus de ${period}.`);
    else p1.push(`Maisons et appartements s'y partagent le marché&nbsp;: ${num(houses)} maisons et ${num(flats)} appartements vendus de ${period}.`);
    if (k?.population) p1.push(`Cela représente ${num(Math.round((1000 * total) / k.population))} ventes pour 1${NBSP}000 habitants sur la période.`);
  }

  const p2 = [];
  for (const type of ['maison', 'appartement']) {
    const r = priceRank(ctx, c, type);
    if (r) p2.push(`Pour les ${LABEL[type]}, avec ${formatPpm(priceInfo(c, type, ctx).price)}, ${name} est ${r}.`);
  }
  const zone = stats.zone;
  if (priceInfo(c, 'maison', ctx).kind === 'local' && st.maison.median_surface) {
    let t = `La maison typique vendue y est ${versus(st.maison.median_surface, zone.maison.median_surface, 'm²', ['plus grande que dans l\'ensemble du secteur', 'plus petite que dans l\'ensemble du secteur', 'de taille comparable à l\'ensemble du secteur'])}`;
    if (st.maison.median_land && zone.maison.median_land) {
      t += `, avec un terrain ${versus(st.maison.median_land, zone.maison.median_land, 'm²', ['plus grand', 'plus petit', 'comparable'])}`;
    }
    p2.push(`${t}.`);
  }
  if (priceInfo(c, 'appartement', ctx).kind === 'local' && st.appartement.median_surface && zone.appartement?.median_surface) {
    p2.push(`L'appartement typique y est ${versus(st.appartement.median_surface, zone.appartement.median_surface, 'm²', ['plus grand que dans l\'ensemble du secteur', 'plus petit que dans l\'ensemble du secteur', 'de taille comparable à l\'ensemble du secteur'])}.`);
  }
  const trends = ['maison', 'appartement']
    .filter((t) => priceInfo(c, t, ctx).kind === 'local')
    .map((t) => trend(st[t], t)).filter(Boolean);

  const paras = [p1, p2, trends].filter((p) => p.length).map((p) => `    <p>${p.join(' ')}</p>`);
  if (!paras.length) return '';
  return `    <h2>${name} en bref</h2>
${paras.join('\n')}`;
}

function vivre(ctx, c, k) {
  const list = equipList(k?.equipements);
  if (!list) return '';
  return `    <h2>Vivre à ${esc(c.label)}</h2>
    <p>Équipements nommés recensés par l'IGN sur la commune&nbsp;:</p>
${list}
    <p class="small">Source&nbsp;: IGN, BD TOPO (Licence Ouverte), relevé de ${esc(frPeriod(ctx.contexte.date.slice(0, 7)))}. Population&nbsp;: INSEE, via la BD TOPO. Liste non exhaustive.</p>`;
}

function voisines(ctx, c, k) {
  const byId = Object.fromEntries(ctx.config.communes.map((x) => [x.id, x]));
  const list = (k?.voisins ?? []).map((id) => byId[id]).filter(Boolean);
  const others = k?.autres_voisins ?? [];
  if (!list.length && !others.length) return '';
  const gap = (v, type) => {
    const b = priceInfo(v, type, ctx);
    if (b.kind !== 'local') return null;
    let s = `${LABEL[type]} ${formatPpm(b.price)}`;
    const a = priceInfo(c, type, ctx);
    if (a.kind === 'local') {
      const d = b.price / a.price - 1;
      s += Math.abs(d) < 0.03 ? ' (prix proche)' : ` (${pct(d)} ${d > 0 ? 'plus cher' : 'moins cher'})`;
    }
    return s;
  };
  const items = list.map((v) => {
    const g = ['maison', 'appartement'].map((t) => gap(v, t)).filter(Boolean);
    return `      <li><a href="/${communePath(v)}">${esc(v.label)}</a>&nbsp;: ${g.length ? g.join(', ') : '<span class="muted">peu de ventes</span>'}</li>`;
  });
  const parts = [`    <h2>Communes voisines</h2>`];
  if (list.length) {
    parts.push(`    <p>Communes limitrophes ${esc(de(c.label))} couvertes par l'estimation. Prix médians au m², et écart avec ${esc(c.label)}&nbsp;:</p>
    <ul>
${items.join('\n')}
    </ul>`);
  }
  if (others.length) {
    parts.push(`    <p>${esc(c.label)} touche aussi ${others.length > 1 ? 'les communes de' : 'la commune de'} ${andJoin(others.map(esc))}.</p>`);
  }
  return parts.join('\n');
}

/** Sections propres à une commune voisine ; chaînes vides sans données de contexte. */
export function communeContext(ctx, c) {
  const k = ctx.contexte?.communes?.[c.id];
  return {
    portrait: portrait(ctx, c, k),
    vivre: k ? vivre(ctx, c, k) : '',
    voisines: k ? voisines(ctx, c, k) : '',
  };
}
