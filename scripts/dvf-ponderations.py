"""Recalcule les pondérations (surface, terrain, annexe) à partir des ventes DVF.

Usage : python3 scripts/dvf-ponderations.py <dossier des CSV DVF>
Même dossier que pour scripts/dvf-prix.py. Résultats à reporter dans
villes/<id>/config.js, bloc coefficients."""
import sys

import numpy as np
import pandas as pd

from dvf_load import load

df = load(sys.argv[1]); df = df[(df.date >= '2022-12-01') & df.lat.notna()]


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
