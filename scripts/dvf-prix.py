#!/usr/bin/env python3
"""Calcule le prix médian au m² (maisons / appartements) par commune à partir
des fichiers DVF géolocalisés (https://files.data.gouv.fr/geo-dvf/latest/csv/).

Usage : python3 scripts/dvf-prix.py <dossier_csv>
Le dossier contient des fichiers <annee>-<code_insee>.csv (un par commune et par an).
Sortie : JSON {period, prices, counts} à reporter dans villes/<id>/config.js.
"""
import csv
import json
import statistics
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

MIN_SALES = 15
MIN_SURFACE = 15
MONTHS = 36
MAX_STREET_SHARE = 0.4  # une rue > 40 % des ventes = programme neuf dominant
TYPES = {"Maison": "maison", "Appartement": "appartement"}


def percentile(sorted_vals, p):
    if not sorted_vals:
        return None
    k = (len(sorted_vals) - 1) * p
    lo, hi = int(k), min(int(k) + 1, len(sorted_vals) - 1)
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (k - lo)


def trimmed_median(vals):
    s = sorted(vals)
    p5, p95 = percentile(s, 0.05), percentile(s, 0.95)
    kept = [v for v in s if p5 <= v <= p95]
    return statistics.median(kept), len(kept)


def load_sales(folder):
    """Retourne une liste (code_commune, nom, type, date, prix_m2, rue)."""
    mutations = defaultdict(list)
    for path in sorted(Path(folder).glob("*.csv")):
        with open(path, newline="", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                if row["nature_mutation"] != "Vente":
                    continue
                mutations[row["id_mutation"]].append(row)

    sales = []
    for rows in mutations.values():
        # DVF répète la ligne du logement pour chaque nature de culture du
        # terrain (sol, jardin…) : on dédoublonne avant de compter les logements.
        dwellings = list({
            (r["id_parcelle"], r["lot1_numero"], r["surface_reelle_bati"], r["type_local"]): r
            for r in rows if r["type_local"] in TYPES
        }.values())
        if len(dwellings) != 1:
            continue
        r = dwellings[0]
        try:
            surface = float(r["surface_reelle_bati"] or 0)
            value = float(r["valeur_fonciere"] or 0)
        except ValueError:
            continue
        if surface < MIN_SURFACE or value <= 0:
            continue
        sales.append((r["code_commune"], r["nom_commune"], TYPES[r["type_local"]],
                      date.fromisoformat(r["date_mutation"]), value / surface,
                      r["adresse_nom_voie"]))
    return sales


def main(folder):
    sales = load_sales(folder)
    last = max(s[3] for s in sales)
    y, m = last.year, last.month - MONTHS
    while m <= 0:
        m += 12
        y -= 1
    start = date(y, m, 1)
    sales = [s for s in sales if s[3] >= start]

    zone = defaultdict(list)
    by_commune = defaultdict(lambda: defaultdict(list))
    names = {}
    streets = defaultdict(lambda: defaultdict(lambda: defaultdict(int)))
    for code, name, typ, _, ppm, street in sales:
        zone[typ].append(ppm)
        by_commune[code][typ].append(ppm)
        streets[code][typ][street] += 1
        names[code] = name

    zone_median = {t: trimmed_median(v)[0] for t, v in zone.items()}
    prices = {"_defaut": {t: round(zone_median[t], -1) for t in ("maison", "appartement")}}
    counts = {"_defaut": {t: len(zone[t]) for t in ("maison", "appartement")}}
    for code in sorted(by_commune):
        p, c = {}, {}
        for t in ("maison", "appartement"):
            vals = by_commune[code][t]
            c[t] = len(vals)
            top = max(streets[code][t].values(), default=0)
            dominated = vals and top / len(vals) > MAX_STREET_SHARE
            if len(vals) >= MIN_SALES and not dominated:
                p[t] = round(trimmed_median(vals)[0], -1)
            else:
                p[t] = round(zone_median[t], -1)
        prices[code] = p
        counts[code] = c

    print(json.dumps({
        "period": f"{start.isoformat()[:7]}–{last.isoformat()[:7]}",
        "names": names,
        "prices": prices,
        "counts": counts,
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
