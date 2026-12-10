"""Lecture commune des fichiers DVF géolocalisés (une habitation par vente).

Utilisé par dvf-ponderations.py et dvf-stats.py."""
import csv
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

TYPES = {'Maison': 'maison', 'Appartement': 'appartement'}


def load(folder):
    muts = defaultdict(list)
    for p in sorted(Path(folder).glob('*.csv')):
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
