#!/usr/bin/env python3
"""Équipements et voisins de chaque quartier de la ville principale et de chaque
commune du secteur, pour donner à chaque page quartier ou commune un contenu propre.

Usage : python3 scripts/quartiers-contexte.py [--ville <id>] > villes/<id>/data/seo-contexte.json
Puis : node scripts/build-ville.js <id> (Arras : node scripts/build-seo.js)

- Équipements : IGN BD TOPO (Géoplateforme, Licence Ouverte), couches
  « zone d'activité ou d'intérêt » et « équipement de transport ». Un
  équipement est rattaché au quartier (zone IRIS) qui contient son centre.
  Seules quelques catégories utiles à un acheteur sont gardées (écoles,
  enseignement supérieur, santé, sport, parcs, culture, gare), et seulement
  les équipements nommés.
- Voisins : deux quartiers sont voisins quand leurs contours se touchent
  (sommets à moins de 25 m), d'après villes/<id>/data/iris.geojson (facultatif : sans
  quartiers, seules les communes sont traitées).
- Communes (villes/<id>/config.js) : équipements rattachés par code INSEE, communes
  limitrophes, population (INSEE, via la couche « commune » de la BD TOPO) et
  distance à vol d'oiseau entre la mairie et l'hôtel de ville de la ville principale.

Zone interrogée : ville.bbox de la configuration (sud, ouest, nord, est).
"""
import re
import json
import math
import sys
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

from ville_conf import from_argv

ROOT = Path(__file__).resolve().parent.parent
WFS = 'https://data.geopf.fr/wfs/ows'
BBOX = None  # fixé dans main() : « sud,ouest,nord,est,urn:ogc:def:crs:EPSG::4326 »
LAYERS = ['BDTOPO_V3:zone_d_activite_ou_d_interet', 'BDTOPO_V3:equipement_de_transport']

# (nature, nature détaillée ou None) → rubrique de la page.
SCHOOL = {'Enseignement primaire', 'Collège', 'Lycée'}
HIGHER = {'Enseignement supérieur', 'Université'}
HEALTH = {'Hôpital', 'Etablissement hospitalier'}
SPORT = {'Piscine', 'Stade', 'Complexe sportif couvert', 'Hippodrome', 'Golf'}
GREEN = {'Parc', 'Square', 'Jardin botanique'}
CULTURE = {'Musée', 'Salle de spectacle ou conférence', 'Vestige archéologique'}
CULTURE_DETAIL = {'Médiathèque', 'Cathédrale', 'Citadelle'}
TRANSPORT = {'Gare voyageurs uniquement', 'Gare voyageurs et fret', 'Gare routière'}
MONUMENTS = {'la Carrière Wellington', 'Mur des Fusillés'}


def rubric(p):
    nature, detail, name = p.get('nature'), p.get('nature_detaillee'), p.get('toponyme')
    if not name:
        return None
    if nature in SCHOOL:
        return 'ecoles'
    if nature in HIGHER:
        return 'superieur'
    if nature in HEALTH:
        return 'sante'
    if nature in SPORT:
        return 'sport'
    if nature == 'Espace public' and detail in GREEN:
        return 'verts'
    if nature in CULTURE or detail in CULTURE_DETAIL or name in MONUMENTS:
        return 'culture'
    if nature in TRANSPORT:
        return 'transport'
    return None


def fetch(layer):
    q = urllib.parse.urlencode({
        'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': layer,
        'OUTPUTFORMAT': 'application/json', 'SRSNAME': 'EPSG:4326', 'BBOX': BBOX, 'COUNT': '5000',
    })
    with urllib.request.urlopen(f'{WFS}?{q}', timeout=120) as r:
        return json.load(r)['features']


def points(geom):
    t, c = geom['type'], geom['coordinates']
    if t == 'Point':
        return [c]
    if t == 'MultiPoint':
        return c
    if t == 'Polygon':
        return c[0]
    if t == 'MultiPolygon':
        return [p for poly in c for p in poly[0]]
    return []


def centre(geom):
    pts = [p[:2] for p in points(geom)]
    return sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)


def in_ring(x, y, ring):
    inside = False
    for i in range(len(ring)):
        x1, y1 = ring[i][:2]
        x2, y2 = ring[i - 1][:2]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def contains(geom, x, y):
    return any(in_ring(x, y, poly[0]) and not any(in_ring(x, y, h) for h in poly[1:])
               for poly in geom['coordinates'])


def metres(a, b):
    dx = (a[0] - b[0]) * 111320 * math.cos(math.radians(50.29))
    dy = (a[1] - b[1]) * 110540
    return math.hypot(dx, dy)


def cells(geom):
    """Cases d'environ 20 m traversées par le contour (pour détecter les contours qui se touchent)."""
    out = set()
    for poly in geom['coordinates']:
        ring = poly[0]
        for i in range(len(ring)):
            (x1, y1), (x2, y2) = ring[i - 1][:2], ring[i][:2]
            steps = max(1, int(metres((x1, y1), (x2, y2)) / 10))
            for k in range(steps + 1):
                x = x1 + (x2 - x1) * k / steps
                y = y1 + (y2 - y1) * k / steps
                out.add((round(x * 3500), round(y * 5500)))
    return out


def touches(a, b):
    return any((x + dx, y + dy) in b for x, y in a for dx in (-1, 0, 1) for dy in (-1, 0, 1))


def bbox(ville):
    """Rectangle de la zone (ville.bbox : sud, ouest, nord, est)."""
    b = ville['config']['ville'].get('bbox')
    if not b:
        raise SystemExit('ville.bbox manquant dans la configuration (sud, ouest, nord, est)')
    return ','.join(f'{x:.2f}' for x in b) + ',urn:ogc:def:crs:EPSG::4326'


FIXES = [(r'^Sq ', 'Square '), (r'^Pl ', 'Place '), (r'^Ecole ', 'École '), (r'^Ssr ', 'SSR '), (r'^Usld ', 'USLD ')]


def clean(name):
    for pattern, repl in FIXES:
        name = re.sub(pattern, repl, name)
    return name[0].upper() + name[1:]


def add(eq, key, name):
    name = clean(name)
    names = eq.setdefault(key, [])
    if name not in names:
        names.append(name)


def tidy(eq):
    # Un même lieu peut être à la fois jardin et musée (Cité Nature) : une seule rubrique.
    if 'culture' in eq and 'verts' in eq:
        eq['verts'] = [n for n in eq['verts'] if n not in eq['culture']]
        if not eq['verts']:
            del eq['verts']
    for names in eq.values():
        names.sort()


def main(ville):
    global BBOX
    BBOX = bbox(ville)
    features = {layer: fetch(layer) for layer in LAYERS}
    iris_file, q_file = ville['data_dir'] / 'iris.geojson', ville['data_dir'] / 'seo-quartiers.json'
    has_q = iris_file.exists() and q_file.exists()
    iris = json.loads(iris_file.read_text())['features'] if has_q else []
    quartiers = json.loads(q_file.read_text())['quartiers'] if has_q else []
    code_to_id = {code: q['id'] for q in quartiers for code in q['iris']}
    zones = [(code_to_id[f['properties']['code_iris']], f['geometry']) for f in iris
             if f['properties']['code_iris'] in code_to_id]

    out = {q['id']: {'voisins': [], 'equipements': {}} for q in quartiers}

    # Voisins : contours qui se touchent.
    verts = {}
    for qid, geom in zones:
        verts.setdefault(qid, []).extend(p[:2] for p in points(geom))
    ids = list(verts)
    for i, a in enumerate(ids):
        for b in ids[i + 1:]:
            if any(metres(p, r) < 25 for p in verts[a][::2] for r in verts[b][::2]):
                out[a]['voisins'].append(b)
                out[b]['voisins'].append(a)

    # Équipements.
    for layer in LAYERS:
        for f in features[layer]:
            p = f['properties']
            if not f.get('geometry') or p.get('etat_de_l_objet', 'En service') != 'En service':
                continue
            key = rubric(p)
            if not key:
                continue
            x, y = centre(f['geometry'])
            qid = next((qid for qid, geom in zones if contains(geom, x, y)), None)
            if qid:
                add(out[qid]['equipements'], key, p['toponyme'])
    for v in out.values():
        v['voisins'].sort()
        tidy(v['equipements'])

    # Communes du secteur.
    mine = {c['insee']: c['id'] for c in ville['config']['communes']}
    shapes = {f['properties']['code_insee']: f for f in fetch('BDTOPO_V3:commune')}
    zai = features[LAYERS[0]]
    mairies = {}
    for f in zai:
        p = f['properties']
        if p.get('nature') == 'Mairie' and f.get('geometry') and p.get('insee_commune') in mine:
            # L'hôtel de ville prime sur une mairie annexe.
            if p.get('nature_detaillee') == 'Hôtel de ville' or p['insee_commune'] not in mairies:
                mairies[p['insee_commune']] = centre(f['geometry'])
    town_hall = mairies.get(ville['insee'])
    grid = {code: cells(f['geometry']) for code, f in shapes.items() if f.get('geometry')}
    communes = {}
    for insee, cid in mine.items():
        if cid == ville['id'] or insee not in shapes:
            continue
        sp = shapes[insee]['properties']
        near = [code for code in grid if code != insee and touches(grid[insee], grid[code])]
        c = {
            'population': sp.get('population'),
            'recensement': (sp.get('date_du_recensement') or '')[:4],
            'voisins': sorted(mine[code] for code in near if code in mine),
            'autres_voisins': sorted(shapes[code]['properties']['nom_officiel'] for code in near if code not in mine),
            'equipements': {},
        }
        if town_hall and insee in mairies:
            c['mairie_km'] = round(metres(mairies[insee], town_hall) / 1000, 1)
        communes[cid] = c
    for layer in LAYERS:
        for f in features[layer]:
            p = f['properties']
            cid = mine.get(p.get('insee_commune'))
            if cid in communes and p.get('etat_de_l_objet', 'En service') == 'En service':
                key = rubric(p)
                if key:
                    add(communes[cid]['equipements'], key, p['toponyme'])
    for c in communes.values():
        tidy(c['equipements'])

    json.dump({'source': 'IGN BD TOPO (Géoplateforme), Licence Ouverte', 'date': date.today().isoformat(),
               'quartiers': out, 'communes': communes}, sys.stdout, ensure_ascii=False, indent=1)
    sys.stdout.write('\n')


if __name__ == '__main__':
    main(from_argv(sys.argv))
