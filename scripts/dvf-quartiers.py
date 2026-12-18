#!/usr/bin/env python3
"""Statistiques DVF par quartier de la ville principale et par rue, pour les pages
« Prix immobilier quartier … » et « Prix au m² par rue ».

Usage : python3 scripts/dvf-quartiers.py <dossier des CSV DVF> [--ville <id>] > villes/<id>/data/seo-quartiers.json
Puis : node scripts/build-seo.js

Quartiers : zones IRIS de l'INSEE (villes/<id>/data/iris.geojson, IGN Géoplateforme,
Licence Ouverte), les zones numérotées d'un même quartier étant regroupées
(« Saint-Pol 1 » et « Saint-Pol 2 » → « Saint-Pol »).
Seules des statistiques agrégées sont publiées (médianes), jamais de vente une
à une : les pages sont indexées par les moteurs de recherche, ce que les
conditions de réutilisation de DVF interdisent pour les données ligne à ligne.
"""
import importlib.util
import json
import math
import re
import sys
import unicodedata
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from dvf_load import load  # noqa: E402


def _module(name, file):
    spec = importlib.util.spec_from_file_location(name, HERE / file)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


stats = _module('dvf_stats', 'dvf-stats.py')
ventes = _module('dvf_ventes', 'dvf-ventes.py')

MONTHS = stats.MONTHS
MIN_SALES = stats.MIN_SALES     # médiane d'un quartier publiée à partir de 15 ventes
MIN_STREET = 10                 # médiane d'une rue publiée à partir de 10 ventes
INSEE = '62041'  # remplacés par --ville
IRIS = HERE.parent / 'villes' / 'arras' / 'data' / 'iris.geojson'
LAT0 = 50.29
KX = math.cos(math.radians(LAT0)) * 111.32
KY = 110.57
MAP_W = 320


def slug(text):
    t = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', t).strip('-')


def inside(x, y, ring):
    ring = np.asarray(ring)
    res = np.zeros(len(x), bool)
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        cross = ((yi > y) != (yj > y)) & (x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-12) + xi)
        res ^= cross
        j = i
    return res


def quartiers():
    """{nom: [anneaux extérieurs]} et {nom: [codes IRIS]}."""
    rings, codes = {}, {}
    for f in json.loads(IRIS.read_text())['features']:
        name = re.sub(r' \d+$', '', f['properties']['nom_iris'])
        codes.setdefault(name, []).append(f['properties']['code_iris'])
        for poly in f['geometry']['coordinates']:
            rings.setdefault(name, []).append(poly[0])
    return rings, codes


def svg_paths(rings):
    """Plan des quartiers : un tracé SVG par quartier, dans une boîte de MAP_W de large."""
    pts = np.array([p for rs in rings.values() for r in rs for p in r])
    x0, x1 = pts[:, 0].min() * KX, pts[:, 0].max() * KX
    y0, y1 = pts[:, 1].min() * KY, pts[:, 1].max() * KY
    scale = MAP_W / (x1 - x0)
    height = round((y1 - y0) * scale)
    paths = {}
    for name, rs in rings.items():
        d = ''
        for r in rs:
            xy = [(round((lon * KX - x0) * scale, 1), round((y1 - lat * KY) * scale, 1)) for lon, lat in r]
            d += 'M' + 'L'.join(f'{a} {b}' for a, b in xy) + 'Z'
        paths[slug(name)] = d
    return {'width': MAP_W, 'height': height, 'paths': paths}


def main(folder):
    df = load(folder)
    last = df.date.max()
    start = (last.to_period('M') - MONTHS).to_timestamp()
    df = df[(df.date >= start) & (df.insee == INSEE) & np.isfinite(df.lat) & np.isfinite(df.lon)].copy()
    df['rue'] = [ventes.street_label(v) for v in df.voie]
    full_years = [y for y in range(start.year, last.year + 1)
                  if df.date.min() <= np.datetime64(f'{y}-01-31') and last >= np.datetime64(f'{y}-12-01')]

    rings, codes = quartiers()
    x, y = df.lon.values, df.lat.values
    df['quartier'] = ''
    for name, rs in rings.items():
        for r in rs:
            df.loc[inside(x, y, r), 'quartier'] = name

    out = {
        'period': f'{start:%Y-%m} – {last:%Y-%m}',
        'ville': {t: stats.type_stats(df[df.type == t], t) for t in ('maison', 'appartement')},
        'quartiers': [],
        'rues': {},
        'map': svg_paths(rings),
        'unplaced': int((df.quartier == '').sum()),
    }
    for name in sorted(rings, key=lambda n: slug(n)):
        g = df[df.quartier == name]
        q = {'id': slug(name), 'name': name, 'iris': codes[name], 'n': len(g)}
        for t in ('maison', 'appartement'):
            s = stats.type_stats(g[g.type == t], t)
            s['years'] = {str(yr): v for yr, v in s.get('years', {}).items() if int(yr) in full_years and v['n'] >= 30}
            q[t] = s
        top = g.rue.value_counts()
        q['streets'] = [{'rue': r, 'n': int(n)} for r, n in top.items() if r][:8]
        out['quartiers'].append(q)

    for t in ('maison', 'appartement'):
        g = stats.trim(df[df.type == t])
        rows = []
        for rue, h in g.groupby('rue'):
            if not rue or len(h) < MIN_STREET:
                continue
            rows.append({
                'rue': rue, 'n': len(h), 'quartier': h.quartier.mode().iloc[0],
                'median_ppm': stats.r10(h.ppm.median()),
                'median_surface': int(round(float(h.surface.median()))),
            })
        out['rues'][t] = sorted(rows, key=lambda r: -r['median_ppm'])

    print(json.dumps(out, ensure_ascii=False, indent=1,
                     default=lambda o: o.item() if isinstance(o, np.generic) else str(o)))


if __name__ == '__main__':
    from ville_conf import from_argv
    _v = from_argv(sys.argv)
    INSEE, IRIS, LAT0 = _v['insee'], _v['data_dir'] / 'iris.geojson', _v['lat0']
    KX = math.cos(math.radians(LAT0)) * 111.32
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
