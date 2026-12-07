"""Recalcule les pondérations (surface, terrain, annexe) à partir des ventes DVF.

Usage : python3 scripts/dvf-ponderations.py <dossier des CSV DVF>
Même dossier que pour scripts/dvf-prix.py. Résultats à reporter dans
site/config.js, bloc coefficients."""
import csv
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

DVF = Path(__import__('sys').argv[1])
TYPES = {'Maison': 'maison', 'Appartement': 'appartement'}


def load():
    muts = defaultdict(list)
    for p in sorted(DVF.glob('*.csv')):
        with open(p, newline='', encoding='utf-8') as f:
            for r in csv.DictReader(f):
                if r['nature_mutation'] == 'Vente':
                    muts[r['id_mutation']].append(r)
    out = []
    for mid, rows in muts.items():
        dw = {}
        for r in rows:
            if r['type_local'] in TYPES:
                dw[(r['id_parcelle'], r['lot1_numero'], r['surface_reelle_bati'], r['type_local'])] = r
        if len(dw) != 1:
            continue
        r = next(iter(dw.values()))
        try:
            surf = float(r['surface_reelle_bati'] or 0)
            val = float(r['valeur_fonciere'] or 0)
        except ValueError:
            continue
        if surf < 15 or val <= 0:
            continue
        # terrain : somme des parcelles distinctes (une ligne par culture)
        terr = defaultdict(float)
        for x in rows:
            if x['surface_terrain']:
                terr[(x['id_parcelle'], x['code_nature_culture'])] = float(x['surface_terrain'])
        land = sum(terr.values())
        parcels = {x['id_parcelle'] for x in rows}
        deps = len({(x['id_parcelle'], x['lot1_numero'], x['surface_reelle_bati'])
                    for x in rows if x['type_local'] == 'Dépendance'})
        locaux_pro = any(x['type_local'] == 'Local industriel. commercial ou assimilé' for x in rows)
        out.append(dict(
            id=mid, date=r['date_mutation'], commune=r['nom_commune'], insee=r['code_commune'],
            type=TYPES[r['type_local']], surface=surf, pieces=int(r['nombre_pieces_principales'] or 0),
            valeur=val, ppm=val / surf, land=land, n_parcels=len(parcels), deps=deps,
            pro=locaux_pro, parcelle=r['id_parcelle'], voie=r['adresse_nom_voie'],
            num=r['adresse_numero'], lat=float(r['latitude'] or 'nan'), lon=float(r['longitude'] or 'nan'),
            carrez=float(r['lot1_surface_carrez'].replace(',', '.') or 'nan') if r['lot1_surface_carrez'] else float('nan'),
        ))
    df = pd.DataFrame(out)
    df['date'] = pd.to_datetime(df['date'])
    df = df[~df['pro']]
    return df

df = load(); df = df[(df.date >= '2022-12-01') & df.lat.notna()]


def trim(d):
    lo, hi = d.ppm.quantile([.03, .97]); return d[(d.ppm >= lo) & (d.ppm <= hi)].copy()
def fit(d, cats, cell):
    d = d.copy()
    d['cell'] = ((d.lat/cell).round().astype(int).astype(str)+'_'+(d.lon/(cell*1.55)).round().astype(int).astype(str))
    X = pd.get_dummies(d[cats].astype(str), dtype=float)  # all levels, no const -> drop one per extra cat
    for c in cats[1:]:
        X = X.drop(columns=[x for x in X.columns if x.startswith(c+'_')][0])
    fe = pd.get_dummies(d.cell, drop_first=True, dtype=float)
    yr = pd.get_dummies(d.date.dt.year.astype(str), drop_first=True, dtype=float)
    M = pd.concat([X, fe, yr], axis=1)
    y = np.log(d.ppm.values)
    b, *_ = np.linalg.lstsq(M.values, y, rcond=None)
    res = y - M.values @ b; s2 = res@res/(len(y)-M.shape[1])
    se = np.sqrt(np.diag(s2*np.linalg.pinv(M.values.T@M.values)))
    out = {}
    for c in cats:
        cols = [x for x in X.columns if x.startswith(c+'_')]
        lv = {x[len(c)+1:]: b[list(M.columns).index(x)] for x in cols}
        ses = {x[len(c)+1:]: se[list(M.columns).index(x)] for x in cols}
        levels = sorted(d[c].astype(str).unique())
        for l in levels: lv.setdefault(l, 0.0); ses.setdefault(l, 0.0)
        share = d[c].astype(str).value_counts(normalize=True)
        mean = sum(lv[l]*share[l] for l in levels)
        print(f'\n{c}  (n={len(d)})')
        for l in levels:
            print(f'  {l:12s} share {share[l]*100:5.1f}%  coef {np.exp(lv[l]-mean):.3f}  (±{1.96*ses[l]*100:.1f}%)')
    print(f'erreur typique ±{(np.exp(np.sqrt(s2))-1)*100:.0f} %')
m = trim(df[df.type=='maison'])
m['surf'] = pd.cut(m.surface, [0,70,90,110,130,160,1e4], labels=['a<70','b70-90','c90-110','d110-130','e130-160','f160+'])
m['terrain'] = pd.cut(m.land, [-1,150,400,800,1500,1e8], labels=['a<150','b150-400','c400-800','d800-1500','e1500+'])
print('land quantiles', m.land.quantile([.1,.25,.5,.75,.9]).round().tolist())
fit(m, ['surf','terrain'], 0.0036)
a = trim(df[df.type=='appartement'])
a['surf'] = pd.cut(a.surface, [0,30,45,65,85,1e4], labels=['a<30','b30-45','c45-65','d65-85','e85+'])
a['annexe'] = (a.deps>0).map({True:'oui',False:'non'})
fit(a, ['surf','annexe'], 0.0045)
