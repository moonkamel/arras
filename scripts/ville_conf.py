"""Configuration d'une ville (villes/<id>/config.js) pour les scripts DVF.

Chaque script accepte « --ville <id> » (défaut : arras, la ville d'origine).
La configuration est lue par Node (c'est un module JavaScript), puis :
  - insee          : code INSEE de la ville principale
  - lat0           : latitude de référence des grilles (carreaux de 200 m)
  - data_dir       : villes/<id>/data (statistiques des pages de prix)
  - public_dir     : dossier publié tel quel (site/ pour Arras,
                     villes/<id>/public ailleurs), pour data/voisinage.json…
"""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ORIGINE = 'arras'  # construite dans site/ (voir scripts/build-seo.js)


def pop_ville(argv):
    """Retire « --ville <id> » de argv et renvoie l'id (défaut : arras)."""
    if '--ville' in argv:
        i = argv.index('--ville')
        vid = argv[i + 1]
        del argv[i:i + 2]
        return vid
    return ORIGINE


def load(vid):
    path = ROOT / 'villes' / vid / 'config.js'
    if not path.exists():
        raise SystemExit(f'Ville inconnue : {path} absent')
    js = f"import(process.argv[1]).then((m) => process.stdout.write(JSON.stringify(m.default)))"
    out = subprocess.run(['node', '-e', js, path.as_uri()], check=True, capture_output=True, text=True).stdout
    config = json.loads(out)
    v = config['ville']
    return {
        'id': vid,
        'config': config,
        'insee': v['insee'],
        'lat0': float(v['centre']['lat']),
        'data_dir': ROOT / 'villes' / vid / 'data',
        'public_dir': ROOT / 'site' if vid == ORIGINE else ROOT / 'villes' / vid / 'public',
    }


def from_argv(argv):
    return load(pop_ville(argv))
