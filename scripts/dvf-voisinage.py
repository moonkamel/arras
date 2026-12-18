"""Prix au m² du voisinage (ventes à moins de RADIUS_M), pour affiner l'estimation
selon la rue. Écrit site/data/voisinage.json, lu par le site.

Usage : python3 scripts/dvf-voisinage.py <dossier des CSV DVF géolocalisés>

Format : grille de carreaux de CELL_M ; pour chaque carreau proche de ventes,
{ "m": [médian €/m², nombre de ventes], "a": [...] } (maisons, appartements),
mesuré sur les ventes à moins de RADIUS_M du centre du carreau. Le site mélange
ce médian avec le prix de la commune selon le nombre de ventes (voir
site/js/estimate.js, localPrice).
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).parent))
from dvf_load import load  # noqa: E402

MONTHS = 36
CELL_M = 200
RADIUS_M = 500
MIN_SALES = 12          # en dessous : prix de la commune
MAX_STREET_SHARE = 0.4  # une seule rue (programme neuf) domine : prix de la commune
LAT0 = 50.29
KX = math.cos(math.radians(LAT0)) * 111.32  # km par degré de longitude
KY = 110.57                                  # km par degré de latitude
OUT = Path(__file__).resolve().parent.parent / 'site' / 'data' / 'voisinage.json'


def main(folder):
    df = load(folder)
    last = df.date.max()
    df = df[df.date >= (last.to_period('M') - MONTHS).to_timestamp()]
    df = df[np.isfinite(df.lat) & np.isfinite(df.lon)]
    # Même nettoyage que les prix : 5 % extrêmes écartés par commune et type.
    parts = []
    for _, g in df.groupby(['insee', 'type']):
        lo, hi = g.ppm.quantile([0.05, 0.95])
        parts.append(g[(g.ppm >= lo) & (g.ppm <= hi)])
    df = pd.concat(parts)

    cells = {}
    r_km = RADIUS_M / 1000
    step = CELL_M / 1000
    for typ, key in (('maison', 'm'), ('appartement', 'a')):
        d = df[df.type == typ]
        x = d.lon.values * KX
        y = d.lat.values * KY
        ppm = d.ppm.values
        voie = (d.insee + '|' + d.voie.fillna('')).values
        cx = np.floor(x / step).astype(int)
        cy = np.floor(y / step).astype(int)
        reach = int(math.ceil(r_km / step))
        candidates = {(i + di, j + dj) for i, j in zip(cx, cy)
                      for di in range(-reach, reach + 1) for dj in range(-reach, reach + 1)}
        for (i, j) in candidates:
            px, py = (i + 0.5) * step, (j + 0.5) * step
            near = np.hypot(x - px, y - py) <= r_km
            n = int(near.sum())
            if n < MIN_SALES:
                continue
            _, counts = np.unique(voie[near], return_counts=True)
            if counts.max() / n > MAX_STREET_SHARE:
                continue
            cells.setdefault(f'{i},{j}', {})[key] = [int(round(float(np.median(ppm[near])), -1)), n]

    data = {
        'cellM': CELL_M, 'radiusM': RADIUS_M, 'kx': round(KX, 4), 'ky': KY,
        'period': f"{(last.to_period('M') - MONTHS)} – {last.to_period('M')}",
        'cells': cells,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, separators=(',', ':')))
    print(f'{len(cells)} carreaux écrits dans {OUT} ({OUT.stat().st_size // 1024} Ko)')


if __name__ == '__main__':
    from ville_conf import from_argv
    _v = from_argv(sys.argv)
    OUT = _v['public_dir'] / 'data' / 'voisinage.json'
    LAT0 = _v['lat0']
    KX = math.cos(math.radians(LAT0)) * 111.32
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
