#!/usr/bin/env python3
"""Statistiques DVF par commune pour les pages « Prix immobilier à … ».

Usage : python3 scripts/dvf-stats.py <dossier des CSV DVF> > data/seo-stats.json
Même dossier et même période (36 derniers mois) que scripts/dvf-prix.py.
Puis : node scripts/build-seo.js pour régénérer les pages.
"""
import json
import sys

import numpy as np

from dvf_load import load

MONTHS = 36
MIN_SALES = 15  # en dessous, la statistique n'est pas publiée
MAX_STREET_SHARE = 0.4
TERRAIN_BANDS = [(0, 150, 'moins_150'), (150, 400, '150_400'), (400, 800, '400_800'), (800, 1e12, 'plus_800')]


def trim(d):
    """Écarte les 5 % de prix au m² les plus bas et les plus hauts (comme dvf-prix.py)."""
    lo, hi = d.ppm.quantile([0.05, 0.95])
    return d[(d.ppm >= lo) & (d.ppm <= hi)]


def r10(x):
    return int(round(float(x), -1))


def type_stats(d, typ):
    n = len(d)
    out = {'n': n}
    if n < MIN_SALES:
        return out
    # Même règle que dvf-prix.py : une rue > 40 % des ventes = programme neuf dominant.
    out['dominated'] = bool(d.voie.value_counts().iloc[0] / n > MAX_STREET_SHARE)
    t = trim(d)
    out.update(
        median_ppm=r10(t.ppm.median()),
        p25_ppm=r10(t.ppm.quantile(0.25)),
        p75_ppm=r10(t.ppm.quantile(0.75)),
        median_price=int(round(float(t.valeur.median()), -3)),
        median_surface=int(round(float(t.surface.median()))),
    )
    years = {}
    for y, g in d.groupby(d.date.dt.year):
        if len(g) >= MIN_SALES:
            years[str(y)] = {'n': len(g), 'median_ppm': r10(trim(g).ppm.median())}
    out['years'] = years
    if typ == 'maison':
        out['median_land'] = int(round(float(t.land.median()), -1))
        bands = {}
        for lo, hi, key in TERRAIN_BANDS:
            g = t[(t.land >= lo) & (t.land < hi)]
            if len(g) >= MIN_SALES:
                bands[key] = {'n': len(g), 'median_ppm': r10(g.ppm.median()),
                              'median_price': int(round(float(g.valeur.median()), -3))}
        out['terrain'] = bands
    else:
        out['share_annexe'] = round(float((t.deps > 0).mean()), 2)
    return out


def main(folder):
    df = load(folder)
    last = df.date.max()
    start = (last.to_period('M') - MONTHS).to_timestamp()
    df = df[df.date >= start]
    result = {
        'period': f'{start:%Y-%m} – {last:%Y-%m}',
        'last_sale': f'{last:%Y-%m-%d}',
        'zone': {t: type_stats(df[df.type == t], t) for t in ('maison', 'appartement')},
        'communes': {},
    }
    for insee, g in df.groupby('insee'):
        result['communes'][str(insee).zfill(5)] = {
            'name': g.commune.iloc[0],
            **{t: type_stats(g[g.type == t], t) for t in ('maison', 'appartement')},
        }
    print(json.dumps(result, ensure_ascii=False, indent=1, default=lambda o: o.item() if isinstance(o, np.generic) else str(o)))


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
