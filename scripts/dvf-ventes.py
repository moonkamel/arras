"""Ventes récentes, une ligne par vente, pour deux usages sur le site :
 - affiner l'estimation par les ventes comparables (même type, surface proche,
   à proximité) — voir site/js/estimate.js, comparables ;
 - montrer au visiteur quelques ventes proches de sa rue sur la page de résultat.

Usage : python3 scripts/dvf-ventes.py <dossier des CSV DVF géolocalisés>

Écrit site/data/ventes.json :
  { period, streets: [noms de rue], rows: [[lat×1e5, lon×1e5, type (0 maison,
    1 appartement), surface, pièces, prix, AAAAMM, n° de rue dans streets,
    terrain m² (maison) ou 1/0 cave-garage-parking (appartement)]] }
Pas de numéro dans la rue ni d'identifiant de parcelle. Le dossier /data/ est
exclu des moteurs de recherche (robots.txt, en-tête X-Robots-Tag), comme
l'exigent les conditions de réutilisation de DVF.
"""
import json
import re
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).parent))
from dvf_load import load  # noqa: E402

MONTHS = 36
OUT = Path(__file__).resolve().parent.parent / 'site' / 'data' / 'ventes.json'  # Arras ; --ville : villes/<id>/public
SMALL = {'de', 'du', 'des', 'la', 'le', 'les', 'et', 'en', 'au', 'aux', 'sur', 'sous', 'a'}
ABBR = {'R': 'rue', 'AV': 'avenue', 'BD': 'boulevard', 'PL': 'place', 'IMP': 'impasse',
        'CHE': 'chemin', 'RTE': 'route', 'ALL': 'allée', 'SQ': 'square', 'CRS': 'cours',
        'RES': 'résidence', 'QUAI': 'quai', 'PAS': 'passage', 'CITE': 'cité', 'LOT': 'lotissement'}
# DVF écrit les noms sans accents et abrège les titres : mots courants rétablis.
WORDS = {
    'gal': 'Général', 'cdt': 'Commandant', 'mal': 'Maréchal', 'pdt': 'Président', 'st': 'Saint',
    'ste': 'Sainte', 'dr': 'Docteur', 'lt': 'Lieutenant', 'cne': 'Capitaine', 'col': 'Colonel',
    'republique': 'République', 'liberte': 'Liberté', 'egalite': 'Égalité', 'fraternite': 'Fraternité',
    'moliere': 'Molière', 'beguinage': 'Béguinage', 'piete': 'Piété', 'abbe': 'Abbé',
    'emile': 'Émile', 'frederic': 'Frédéric', 'athenes': 'Athènes', 'beregovoy': 'Bérégovoy',
    'elie': 'Élie', 'jaures': 'Jaurès', 'theatre': 'Théâtre', 'ecole': 'École', 'ecoles': 'Écoles',
    'eglise': 'Église', 'hotel': 'Hôtel', 'pres': 'Prés', 'cite': 'Cité', 'residence': 'Résidence',
    'allee': 'Allée', 'allees': 'Allées', 'general': 'Général', 'marechal': 'Maréchal',
    'president': 'Président', 'helene': 'Hélène', 'therese': 'Thérèse', 'genevieve': 'Geneviève',
    'gery': 'Géry', 'meaulens': 'Méaulens', 'leon': 'Léon', 'andre': 'André', 'rene': 'René',
    'eugene': 'Eugène', 'jeremie': 'Jérémie', 'benoit': 'Benoît', 'francois': 'François',
    'chateau': 'Château', 'fosse': 'Fossé', 'fosses': 'Fossés', 'cure': 'Curé', 'prevot': 'Prévôt',
    'bapaume': 'Bapaume', 'eveche': 'Évêché', 'etats': 'États', 'etienne': 'Étienne',
    'edouard': 'Édouard', 'eugenie': 'Eugénie', 'desire': 'Désiré', 'regiment': 'Régiment',
    'deportes': 'Déportés', 'fusilles': 'Fusillés', 'resistance': 'Résistance', 'verite': 'Vérité',
    'lycee': 'Lycée', 'ecu': 'Écu', 'lumiere': 'Lumière', 'liberation': 'Libération', 'mesanges': 'Mésanges',
    'oeillets': 'Œillets', 'noel': 'Noël', 'atrebates': 'Atrébates', 'cathedrale': 'Cathédrale', 'nore': 'Noré', 'clement': 'Clément',
}


def street_label(raw):
    """« RUE ST AUBERT » → « Rue St Aubert » ; « R DES CAPUCINS » → « Rue des Capucins »."""
    # « RUE D AMIENS » : apostrophe perdue dans DVF.
    raw = re.sub(r"\b([DL]) (?=[A-Z])", r"\1'", (raw or '').strip())
    words = raw.split()
    if not words:
        return ''
    if words[0] in ABBR:
        words[0] = ABBR[words[0]]
    out = []
    for i, w in enumerate(words):
        lw = w.lower()
        if i > 0 and lw == 'a':
            out.append('à')
        elif i > 0 and lw in SMALL:
            out.append(lw)
        elif re.match(r"^[dl]'", lw):
            out.append(lw[:2] + WORDS.get(lw[2:], lw[2:].capitalize()))
        else:
            out.append('-'.join(WORDS.get(p, p.capitalize()) for p in lw.split('-')))
    # « Allée Allée Jules Poutas » : mot répété dans DVF.
    out = [w for i, w in enumerate(out) if i == 0 or w.lower() != out[i - 1].lower()]
    label = ' '.join(out)
    label = label.replace('Place Grand Place', 'Grand-Place')
    # « Rue Saint Aubert » → « Rue Saint-Aubert »
    label = re.sub(r"\b(Saint|Sainte) (?=[A-ZÉÈ])", r"\1-", label)
    return label[0].upper() + label[1:]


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
    df = pd.concat(parts).sort_values('date', ascending=False)

    streets, index, rows = [], {}, []
    for r in df.itertuples():
        label = street_label(r.voie)
        if label not in index:
            index[label] = len(streets)
            streets.append(label)
        maison = r.type == 'maison'
        rows.append([
            int(round(r.lat * 1e5)), int(round(r.lon * 1e5)), 0 if maison else 1,
            int(round(r.surface)), int(r.pieces), int(round(r.valeur, -2)),
            int(r.date.strftime('%Y%m')), index[label],
            int(round(r.land, -1)) if maison else (1 if r.deps > 0 else 0),
        ])
    data = {'period': f"{(last.to_period('M') - MONTHS)} – {last.to_period('M')}",
            'streets': streets, 'rows': rows}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False))
    print(f'{len(rows)} ventes, {len(streets)} rues écrites dans {OUT} ({OUT.stat().st_size // 1024} Ko)')


if __name__ == '__main__':
    from ville_conf import from_argv
    OUT = from_argv(sys.argv)['public_dir'] / 'data' / 'ventes.json'
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
