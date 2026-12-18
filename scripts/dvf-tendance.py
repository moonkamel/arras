#!/usr/bin/env python3
"""Évolution annuelle des prix au m² (ville principale et secteur) pour l'article « tendance ».

Usage : python3 scripts/dvf-tendance.py <dossier des CSV DVF, années complètes> [--ville <id>] > villes/<id>/data/seo-tendance.json
Le dossier doit contenir des années civiles complètes (ex. 2021 à 2025) pour
la ville principale et les communes du secteur. Mêmes règles que dvf-stats.py : une seule
habitation par vente, 5 % de prix au m² écartés de chaque côté, et pas de
médiane publiée sous MIN_SALES ventes.
"""
import json
import sys

from dvf_load import load
from ville_conf import from_argv

MIN_SALES = 30


def trim(d):
    lo, hi = d.ppm.quantile([0.05, 0.95])
    return d[(d.ppm >= lo) & (d.ppm <= hi)]


def series(d):
    out = {}
    for typ in ('maison', 'appartement'):
        rows = []
        for y, g in sorted(d[d.type == typ].groupby(d.date.dt.year)):
            if len(g) < MIN_SALES:
                continue
            rows.append({'year': int(y), 'n': len(g), 'median_ppm': int(round(float(trim(g).ppm.median()), -1))})
        out[typ] = rows
    return out


def main(folder, insee):
    df = load(folder)
    years = sorted(df.date.dt.year.unique())
    json.dump({
        'years': [int(years[0]), int(years[-1])],
        'last_sale': df.date.max().strftime('%Y-%m-%d'),
        'ville': series(df[df.insee == insee]),
        'secteur': series(df),
    }, sys.stdout, ensure_ascii=False, indent=1)
    sys.stdout.write('\n')


if __name__ == '__main__':
    _v = from_argv(sys.argv)
    main(sys.argv[1], _v['insee'])
