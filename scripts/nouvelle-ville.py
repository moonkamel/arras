#!/usr/bin/env python3
"""Crée le site d'une nouvelle ville, de A à Z, à partir des données publiques.

Usage :
  python3 scripts/nouvelle-ville.py --insee 59178 --domaine estimation-douai.fr \
      [--email contact@estimation-douai.fr] [--rayon 7] [--max 10] [--pop-min 1500]

Étapes (toutes automatiques) :
  1. Ville principale et communes voisines : IGN BD TOPO, couche « commune »
     (même département, à moins de --rayon km, au moins --pop-min habitants,
     les --max plus proches).
  2. Ventes DVF des 5 dernières années publiées, par commune
     (files.data.gouv.fr/geo-dvf), gardées dans .cache/dvf/.
  3. Prix au m² (dvf-prix.py) → villes/<id>/config.js.
  4. Quartiers : zones IRIS de l'INSEE (Géoplateforme) → villes/<id>/data/iris.geojson,
     si la ville en compte au moins 4.
  5. Statistiques des pages : dvf-stats, dvf-quartiers, dvf-tendance,
     dvf-voisinage, dvf-ventes, quartiers-contexte.
  6. Construction du site : node scripts/build-ville.js <id> → dist/<id>/.

Relancer la commande met à jour les données ; config.js n'est réécrit qu'avec
--force (pour garder les réglages faits à la main).

À faire ensuite à la main : nom de l'éditeur (publisher.name), illustration et
phrases locales facultatives (ville.illustration, ville.local), relecture.
Les pondérations (coefficients) sont celles mesurées à Arras : à recalculer
avec dvf-ponderations.py --ville <id> quand la ville a assez de ventes.
"""
import argparse
import json
import math
import re
import secrets
import subprocess
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS = ROOT / 'scripts'
WFS = 'https://data.geopf.fr/wfs/ows'
DVF = 'https://files.data.gouv.fr/geo-dvf/latest/csv/{year}/communes/{dep}/{insee}.csv'
YEARS = 5
MIN_IRIS_QUARTIERS = 4
MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre',
        'octobre', 'novembre', 'décembre']


def log(msg):
    print(msg, file=sys.stderr, flush=True)


def slug(text):
    t = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', t).strip('-')


def wfs(layer, **params):
    q = urllib.parse.urlencode({
        'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': layer,
        'OUTPUTFORMAT': 'application/json', 'SRSNAME': 'EPSG:4326', 'COUNT': '5000', **params,
    })
    with urllib.request.urlopen(f'{WFS}?{q}', timeout=120) as r:
        return json.load(r)['features']


def rings(geom):
    polys = geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]
    return [p[0] for p in polys]


def centroid(geom):
    """Centre de gravité de la plus grande surface (formule de l'aire signée)."""
    best = None
    for r in rings(geom):
        a = cx = cy = 0.0
        for (x1, y1), (x2, y2) in zip(r, r[1:] + r[:1]):
            k = x1 * y2 - x2 * y1
            a += k
            cx += (x1 + x2) * k
            cy += (y1 + y2) * k
        if a and (best is None or abs(a) > abs(best[0])):
            best = (a, cx / (3 * a), cy / (3 * a))
    return best[2], best[1]  # lat, lon


def km(a, b):
    dx = (a[1] - b[1]) * math.cos(math.radians(a[0])) * 111.32
    dy = (a[0] - b[0]) * 110.57
    return math.hypot(dx, dy)


def communes(insee, rayon, maximum, pop_min):
    main = wfs('BDTOPO_V3:commune', CQL_FILTER=f"code_insee='{insee}'")
    if not main:
        raise SystemExit(f'Commune {insee} introuvable')
    m = main[0]
    c0 = centroid(m['geometry'])
    dep = m['properties']['code_insee_du_departement']
    dlat, dlon = rayon / 110.57, rayon / (111.32 * math.cos(math.radians(c0[0])))
    box = f'{c0[0] - dlat:.4f},{c0[1] - dlon:.4f},{c0[0] + dlat:.4f},{c0[1] + dlon:.4f},urn:ogc:def:crs:EPSG::4326'
    near = []
    for f in wfs('BDTOPO_V3:commune', BBOX=box):
        p = f['properties']
        if p['code_insee'] == insee or p['code_insee_du_departement'] != dep or not f.get('geometry'):
            continue
        d = km(c0, centroid(f['geometry']))
        if d <= rayon and (p.get('population') or 0) >= pop_min:
            near.append((d, f))
    near.sort(key=lambda x: x[0])
    chosen = [m] + [f for _, f in near[:maximum]]
    lats = [pt[1] for f in chosen for r in rings(f['geometry']) for pt in r]
    lons = [pt[0] for f in chosen for r in rings(f['geometry']) for pt in r]
    bbox = [round(min(lats) - 0.01, 2), round(min(lons) - 0.01, 2), round(max(lats) + 0.01, 2), round(max(lons) + 0.01, 2)]
    out = [{'id': slug(f['properties']['nom_officiel']), 'label': f['properties']['nom_officiel'],
            'insee': f['properties']['code_insee'], 'population': f['properties'].get('population')} for f in chosen]
    return out, dep, c0, bbox


def download_dvf(items, dep, folder):
    folder.mkdir(parents=True, exist_ok=True)
    this_year = date.today().year
    years = []
    for y in range(this_year, this_year - 10, -1):
        url = DVF.format(year=y, dep=dep, insee=items[0]['insee'])
        try:
            urllib.request.urlopen(urllib.request.Request(url, method='HEAD'), timeout=60)
            years.append(y)
        except urllib.error.HTTPError:
            continue
        if len(years) == YEARS:
            break
    if not years:
        raise SystemExit('Aucune année DVF disponible')
    for y in sorted(years):
        for c in items:
            dest = folder / f"{y}-{c['insee']}.csv"
            if dest.exists() and y < max(years):
                continue
            try:
                with urllib.request.urlopen(DVF.format(year=y, dep=dep, insee=c['insee']), timeout=120) as r:
                    dest.write_bytes(r.read())
            except urllib.error.HTTPError:
                log(f"  pas de ventes DVF {y} pour {c['label']}")
    log(f'  DVF {min(years)}-{max(years)}, {len(list(folder.glob("*.csv")))} fichiers dans {folder.relative_to(ROOT)}')
    return years


def run(args, out=None):
    log('  $ ' + ' '.join(str(a) for a in args) + (f' > {out.relative_to(ROOT)}' if out else ''))
    res = subprocess.run([str(a) for a in args], cwd=ROOT, check=True, capture_output=True, text=True)
    if out:
        out.write_text(res.stdout)
    return res.stdout


def js(value):
    """Valeur JavaScript lisible (clés simples sans guillemets)."""
    if isinstance(value, dict):
        items = []
        for k, v in value.items():
            key = k if re.fullmatch(r'[A-Za-z_$][\w$]*', k) else f"'{k}'"
            items.append(f'{key}: {js(v)}')
        return '{ ' + ', '.join(items) + ' }'
    if isinstance(value, str):
        return "'" + value.replace('\\', '\\\\').replace("'", "\\'") + "'"
    return json.dumps(value)


PETITS = {'de', 'du', 'des', 'la', 'le', 'les', 'et', 'sur', 'sous', 'en', 'aux', 'au'}


def joli(voie):
    """« RUE DE BELLAING » → « rue de Bellaing »."""
    mots = []
    for i, w in enumerate(voie.lower().split()):
        if i == 0 or w in PETITS:
            mots.append(w)
        elif w.startswith(("d'", "l'")):
            mots.append(w[:2] + w[2:].capitalize())
        else:
            mots.append('-'.join(x.capitalize() for x in w.split('-')))
    return ' '.join(mots)


def nom_officiel(voie, insee):
    """Nom de la voie dans la Base Adresse Nationale (abréviations DVF développées)."""
    q = urllib.parse.urlencode({'q': voie, 'citycode': insee, 'type': 'street', 'limit': 1})
    try:
        with urllib.request.urlopen(f'https://data.geopf.fr/geocodage/search?{q}', timeout=30) as r:
            f = json.load(r)['features']
    except (urllib.error.URLError, TimeoutError, ValueError):
        return None
    if not f or f[0]['properties'].get('citycode') != insee or f[0]['properties'].get('score', 0) < 0.5:
        return None
    return f[0]['properties']['name']


def rue_exemple(folder, insee):
    """Exemple affiché dans le champ adresse : parmi les rues de la ville
    principale où il s'est le plus vendu de logements, la première au nom
    court, écrite comme dans la Base Adresse Nationale."""
    import csv
    from collections import Counter
    n = Counter()
    for f in folder.glob(f'*-{insee}.csv'):
        with open(f, newline='', encoding='utf-8') as fh:
            for r in csv.DictReader(fh):
                if r['type_local'] in ('Maison', 'Appartement') and r['adresse_nom_voie'].startswith('RUE '):
                    n[r['adresse_nom_voie']] += 1
    for voie, _ in n.most_common(15):
        nom = nom_officiel(voie, insee)
        if nom and nom.lower().startswith('rue ') and len(nom.split()) <= 4:
            return 'rue ' + re.sub(r'\b(Saint|Sainte)-([a-z])', lambda m: f'{m[1]}-{m[2].upper()}', nom[4:])
    return 'rue de la République'


def write_config(path, vid, items, dep, c0, bbox, prix, domaine, email, rue):
    ville = items[0]
    name = ville['label']
    ids = {c['insee']: c['id'] for c in items}
    prices = {'_defaut': prix['prices']['_defaut']}
    counts = {'_defaut': prix['counts']['_defaut']}
    for c in items:
        if c['insee'] in prix['prices']:
            prices[c['id']] = prix['prices'][c['insee']]
            counts[c['id']] = prix['counts'][c['insee']]
        else:
            prices[c['id']] = dict(prix['prices']['_defaut'])
            counts[c['id']] = {'maison': 0, 'appartement': 0}
    p0, p1 = re.findall(r'\d{4}-\d{2}', prix['period'])
    today = date.today()
    arras = (ROOT / 'villes' / 'arras' / 'config.js').read_text()
    # Pondérations, marges, comparables… : reprises d'Arras (bloc « coefficients » à « bounds »).
    shared = arras[arras.index('  // Pondérations.'):arras.index('  // Réception des leads')]
    communes = ',\n'.join(f"    {{ id: {js(c['id'])}, label: {js(c['label'])}, insee: {js(c['insee'])} }}" for c in items)
    ints = lambda d: {t: int(round(x)) for t, x in d.items()}
    block = lambda d, ind='    ': ',\n'.join(f'{ind}{js(k) if k.startswith("_") or "-" in k else k}: {js(ints(v))}' for k, v in d.items())
    text = f"""// ============================================================================
//  CONFIGURATION DU SITE — {name}. Créée par scripts/nouvelle-ville.py le {today.isoformat()}.
//  Seul fichier à modifier pour cette ville ; puis : node scripts/build-ville.js {vid}
// ============================================================================

const CONFIG = {{
  brand: {{
    name: {js('Estimation ' + name)},
    tagline: 'Service local d\\'estimation immobilière',
    primaryColor: '#1E3A5F',
  }},

  // Ville principale. illustration (image de l'accueil) et local (phrases
  // propres à la ville) sont facultatifs.
  ville: {{
    id: {js(vid)},
    label: {js(name)},
    insee: {js(ville['insee'])},
    departement: {js(dep)},
    centre: {{ lat: '{c0[0]:.2f}', lon: '{c0[1]:.2f}' }},
    rueExemple: {js(rue)},
    bbox: {json.dumps(bbox)},
  }},

  zone: {{ label: {js(name + ' et alentours')} }},

  siteUrl: {js('https://' + domaine)},
  contentUpdated: {{ label: '{MOIS[today.month - 1]} {today.year}', iso: '{today.isoformat()}' }},

  callbackDelay: '24 h',

  communes: [
{communes},
  ],

  // Prix médians au m² — Source DVF (scripts/dvf-prix.py) — À VALIDER AVANT MISE EN LIGNE.
  prices: {{
{block(prices)},
  }},

  priceSource: {{
    label: 'DVF — Demandes de valeurs foncières (data.gouv.fr)',
    period: '{p0} – {p1}',
    counts: {{
{block(counts, '      ')},
    }},
  }},

  // Pondérations et réglages repris d'Arras (mesurés sur les ventes d'Arras).
  // À recalculer : python3 scripts/dvf-ponderations.py <dossier DVF>.
{shared}  lead: {{
    endpoint: '/lead.php',
    token: {js(vid + '-' + secrets.token_urlsafe(6))},
  }},

  statsEndpoint: '/stats.php',
  pixelId: '',
  fallbackPhone: '',

  publisher: {{
    name: '', // Prénom Nom de l'éditeur — obligatoire avant la mise en ligne
    email: {js(email)},
    structure: '',
    siren: '',
    address: '',
    host: {{
      name: 'OVH SAS',
      address: '2 rue Kellermann, 59100 Roubaix, France',
    }},
    recipientLabel: {js("un conseiller immobilier partenaire exerçant dans le secteur " + ("d'" if re.match(r'[AEIOUYHÉÈÂÎ]', name) else 'de ') + name)},
    retention: '3 ans après le dernier contact',
  }},
}};

export default CONFIG;
"""
    path.write_text(text)


def fetch_iris(insee, dest):
    feats = wfs('STATISTICALUNITS.IRIS:contours_iris', CQL_FILTER=f"code_insee='{insee}'",
                PROPERTYNAME='code_iris,nom_iris,geometrie')
    groups = {re.sub(r' \d+$', '', f['properties']['nom_iris']) for f in feats}
    if len(groups) < MIN_IRIS_QUARTIERS:
        log(f'  {len(groups)} quartier(s) IRIS seulement : pas de pages quartiers')
        dest.unlink(missing_ok=True)
        return False
    for f in feats:
        f['properties'] = {k: f['properties'][k] for k in ('code_iris', 'nom_iris')}
        f.pop('id', None)
        f.pop('bbox', None)
    feats.sort(key=lambda f: f['properties']['code_iris'])
    dest.write_text(json.dumps({
        'type': 'FeatureCollection',
        'source': f'IGN / INSEE, Contours IRIS (Géoplateforme, Licence Ouverte 2.0), commune {insee}',
        'features': feats,
    }, ensure_ascii=False, separators=(',', ':')))
    log(f'  {len(feats)} zones IRIS, {len(groups)} quartiers')
    return True


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--insee', required=True, help='code INSEE de la ville principale')
    ap.add_argument('--domaine', required=True, help='ex. estimation-douai.fr')
    ap.add_argument('--email', help='adresse de réception des demandes (défaut : contact@<domaine>)')
    ap.add_argument('--id', help='identifiant (défaut : nom de la ville en minuscules)')
    ap.add_argument('--rayon', type=float, default=7, help='rayon des communes voisines, en km (défaut 7)')
    ap.add_argument('--max', type=int, default=10, help='nombre maximal de communes voisines (défaut 10)')
    ap.add_argument('--pop-min', type=int, default=1500, help='population minimale d\'une commune voisine')
    ap.add_argument('--force', action='store_true', help='réécrire config.js s\'il existe')
    a = ap.parse_args()

    log('1. Communes')
    items, dep, c0, bbox = communes(a.insee, a.rayon, a.max, a.pop_min)
    vid = a.id or items[0]['id']
    for c in items:
        log(f"  {c['label']} ({c['insee']}, {c['population']} hab.)")
    vdir = ROOT / 'villes' / vid
    (vdir / 'data').mkdir(parents=True, exist_ok=True)

    log('2. Ventes DVF')
    folder = ROOT / '.cache' / 'dvf' / vid
    download_dvf(items, dep, folder)

    log('3. Prix au m²')
    prix = json.loads(run([sys.executable, SCRIPTS / 'dvf-prix.py', folder]))
    cfg = vdir / 'config.js'
    if cfg.exists() and not a.force:
        log(f'  {cfg.relative_to(ROOT)} existe : gardé (--force pour le réécrire)')
    else:
        write_config(cfg, vid, items, dep, c0, bbox, prix, a.domaine, a.email or f'contact@{a.domaine}',
                     rue_exemple(folder, items[0]['insee']))
        log(f'  {cfg.relative_to(ROOT)} écrit')

    log('4. Quartiers (IRIS)')
    has_q = fetch_iris(items[0]['insee'], vdir / 'data' / 'iris.geojson')

    log('5. Statistiques')
    d = vdir / 'data'
    v = ['--ville', vid]
    run([sys.executable, SCRIPTS / 'dvf-stats.py', folder], d / 'seo-stats.json')
    if has_q:
        run([sys.executable, SCRIPTS / 'dvf-quartiers.py', folder, *v], d / 'seo-quartiers.json')
    else:
        (d / 'seo-quartiers.json').unlink(missing_ok=True)
    run([sys.executable, SCRIPTS / 'dvf-tendance.py', folder, *v], d / 'seo-tendance.json')
    run([sys.executable, SCRIPTS / 'dvf-voisinage.py', folder, *v])
    run([sys.executable, SCRIPTS / 'dvf-ventes.py', folder, *v])
    run([sys.executable, SCRIPTS / 'quartiers-contexte.py', *v], d / 'seo-contexte.json')

    log('6. Site')
    log(run(['node', SCRIPTS / 'build-ville.js', vid]).strip())
    log(f'\nFait. Site de {items[0]["label"]} dans dist/{vid}/. À compléter : publisher.name dans villes/{vid}/config.js.')


if __name__ == '__main__':
    main()
