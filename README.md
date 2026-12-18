# Estimation Arras — site d'estimation immobilière

Page unique, pensée pour le mobile et le trafic publicitaire Facebook / Instagram.
Le visiteur répond à 6 questions sur son bien, laisse ses coordonnées, et voit
aussitôt une fourchette de prix indicative. Chaque demande arrive par e-mail
sur contact@estimation-arras.fr et dans un fichier `leads.csv`, pour un rappel
sous 24 h.

## Contenu

| Dossier / fichier | Rôle |
|---|---|
| `site/` | Le site publié (HTML, CSS, JS, police Inter hébergée sur place) |
| `villes/<id>/` | **Une ville** : `config.js` (nom, prix, réception des leads, Pixel, mentions légales), `data/` (statistiques DVF des pages), `public/` (fichiers publiés tels quels) |
| `modele/` | Accueil, pages légales et `.htaccess`, communs à toutes les villes (`{{…}}` remplacés à la construction) |
| `site/config.js` | Copie de `villes/arras/config.js` (générée : ne pas modifier ici) |
| `site/lead.php` | Reçoit les demandes sur l'hébergement OVH : e-mail + `leads.csv`, e-mail de confirmation au visiteur |
| `site/stats.php` | Compteur anonyme des étapes du formulaire et tableau de suivi |
| `apps-script/` | Alternative non utilisée : réception par Google Sheets ([guide](apps-script/GUIDE.md)) |
| `scripts/nouvelle-ville.py` | Crée le site d'une nouvelle ville de A à Z (voir « Nouvelle ville ») |
| `scripts/build-ville.js` | Construit le site d'une ville (`dist/<id>/`) |
| `scripts/dvf-prix.py` | Recalcule les prix au m² à partir des ventes DVF |
| `scripts/dvf-voisinage.py` | Recalcule les prix du voisinage (`site/data/voisinage.json`) |
| `scripts/dvf-quartiers.py` | Prix par quartier (zones IRIS de l'INSEE) et par rue (`villes/<id>/data/seo-quartiers.json`) |
| `scripts/dvf-ventes.py` | Ventes récentes une à une (`site/data/ventes.json`) : comparables et « ventes près de chez vous » |
| `tests/` | Tests automatiques |

## Mise en ligne

1. **Leads** : `site/lead.php` envoie chaque demande à `RECIPIENT` et l'ajoute à
   `leads.csv`, rangé **à côté** du dossier `www` (dossier `leads/`, invisible
   depuis le web ; à télécharger par FileZilla et ouvrir avec Excel). Son
   `TOKEN`, l'adresse et le nom du site sont recopiés depuis la configuration de la ville à la construction.
2. **Mentions légales** : dans `villes/arras/config.js`, bloc `publisher`, renseignez au
   minimum `name` et `email`. Ajoutez `structure`, `siren` et `address` si vous
   créez une micro-entreprise.
3. **Pixel Meta** : copiez l'identifiant du Pixel (Meta Events Manager) dans
   `pixelId`. Laissez vide pour ne rien suivre : le bandeau cookies disparaît alors.
   Dans Events Manager, laissez **désactivée** la « correspondance avancée
   automatique » : la politique de confidentialité promet qu'aucune donnée du
   formulaire n'est envoyée à Meta (le site la désactive aussi de son côté).
4. **Hébergement (OVHcloud)** : déposez le **contenu** du dossier `site/`
   (y compris le fichier caché `.htaccess`) dans le dossier `www` de
   l'hébergement web, par FTP. Activez d'abord le certificat SSL gratuit
   (Multisite › estimation-arras.fr et www) : `.htaccess` redirige tout vers
   `https://estimation-arras.fr`.
   **Mise en ligne automatique** : `.github/workflows/deploy.yml` envoie `site/`
   dans `www` par SFTP à chaque modification poussée sur GitHub, après les
   tests. Il faut une seule fois ajouter le mot de passe SFTP en secret du dépôt
   (`OVH_SFTP_PASSWORD`, GitHub › Settings › Secrets and variables › Actions).
   Lancement manuel : onglet Actions › Mise en ligne OVH › Run workflow.
5. **Publicités** : faites pointer les annonces vers
   `https://votre-domaine.fr/?utm_source=facebook&utm_campaign=NOM&utm_content=VISUEL`.
   Ces informations apparaissent dans l'e-mail et `leads.csv` pour savoir quelle annonce
   apporte les leads.

## Mettre à jour les prix

Les prix au m² sont des médianes des ventes réelles (base publique DVF) des
36 derniers mois disponibles. Une à deux fois par an :

1. Téléchargez, pour chaque commune et chaque année, le fichier
   `https://files.data.gouv.fr/geo-dvf/latest/csv/<année>/communes/62/<code INSEE>.csv`
   dans un dossier, sous le nom `<année>-<code INSEE>.csv` (codes dans `villes/arras/config.js`).
2. Lancez `python3 scripts/dvf-prix.py <dossier>`.
3. Reportez les valeurs affichées dans `prices` et `priceSource` de `villes/arras/config.js`.
   Puis `python3 scripts/dvf-voisinage.py <dossier>` et
   `python3 scripts/dvf-ventes.py <dossier>` (même dossier) pour les prix du
   voisinage et les ventes comparables (`site/data/`).
4. Régénérez les pages de prix : `python3 scripts/dvf-stats.py <dossier> > villes/arras/data/seo-stats.json`,
   `python3 scripts/dvf-quartiers.py <dossier> > villes/arras/data/seo-quartiers.json` (quartiers et rues d'Arras),
   changez `contentUpdated` dans `villes/arras/config.js`, puis `npm run build:seo`.

Pour une autre ville, ajoutez `--ville <id>` à chaque script Python (ou relancez
simplement `scripts/nouvelle-ville.py`, qui refait tout).

Règles du calcul : ventes d'une seule maison ou d'un seul appartement, surface
≥ 15 m², valeurs extrêmes écartées (5 % les plus basses et les plus hautes). Si
une commune a moins de 15 ventes pour un type de bien, ou si une seule rue
(souvent un programme neuf) représente plus de 40 % de ses ventes, la valeur
de toute la zone est utilisée.

## Nouvelle ville

Le site est un modèle : chaque ville a son dossier `villes/<id>/`, et une
commande crée tout, à partir des seules données publiques.

```bash
python3 scripts/nouvelle-ville.py --insee 59178 --domaine estimation-douai.fr
```

1. Ville et communes voisines : IGN BD TOPO (même département, à moins de 7 km,
   au moins 1 500 habitants, les 10 plus proches ; réglables : `--rayon`,
   `--max`, `--pop-min`).
2. Ventes DVF des 5 dernières années (gardées dans `.cache/dvf/<id>/`).
3. Prix au m² → `villes/<id>/config.js` (réécrit seulement avec `--force`).
4. Quartiers : zones IRIS (au moins 4, sinon pas de pages quartiers).
5. Statistiques des pages, prix du voisinage, ventes comparables, équipements.
6. Construction du site dans `dist/<id>/` (non versionné) :
   `node scripts/build-ville.js <id>`.

Avant la mise en ligne : remplir `publisher.name`
(`node scripts/check-launch.js <id>` le vérifie), relire les prix, ajouter si
on le souhaite une image d'accueil et des phrases locales (`ville.illustration`,
`ville.local`) et une image de partage `villes/<id>/public/og.png`. Les
pondérations sont celles mesurées à Arras.

Villes créées : Douai, Lens, Béthune, Cambrai, Valenciennes, Saint-Omer,
Boulogne-sur-Mer, Calais, Saint-Quentin (`ls villes`). Lens et Cambrai n'ont
pas de pages quartiers : leurs zones IRIS ne portent que des numéros
(« Cambrai 1 », « Cambrai 2 »…), pas de vrais noms de quartiers. Un test vérifie
pour chaque ville que la configuration est complète, que le site se construit
sans lien cassé et sans texte resté propre à Arras.

Arras est la ville d'origine : `npm run build:seo` la construit dans `site/`,
qui garde le CSS, le JS, les polices et le PHP communs. Un test vérifie que
`site/` correspond exactement à ce que produit le modèle.

## Pondérations de l'estimation

**Prix de départ.** Le visiteur choisit sa rue (suggestions de la Base Adresse
Nationale ; sans le numéro). On prend le prix médian au m² des ventes à moins de
500 m (grille de carreaux de 200 m, au moins 12 ventes, aucune rue à plus de
40 % des ventes), mélangé au prix de la commune :
`(n × médian local + 20 × prix commune) / (n + 20)`, borné entre 0,75 et
1,3 × prix commune (bloc `voisinage` de `villes/arras/config.js`). Rue introuvable,
trop peu de ventes ou service d'adresses injoignable : prix de la commune.
Sur les ventes 2022-2025, l'écart médian entre prix réel et estimation passe de
17,2 % à 16,7 % (maisons) et de 15,7 % à 15,4 % (appartements).

**Ventes comparables (appartements).** Les appartements vendus à moins de
1,2 km, de surface proche (± 35 %), les 15 plus proches (au moins 5) : leur
prix au m² médian, ramené à la surface et à l'annexe du bien, est mélangé au
prix ci-dessus avec un poids de 6 (bloc `comparables` de `villes/arras/config.js`).
Écart médian 14,8 % → 13,3 % sur les ventes 2022-2025. Testé aussi pour les
maisons : aucun gain (15,9 % → 16,2 %), donc non utilisé.

Prix de départ × surface, multiplié par une pondération pour chaque réponse
(bloc `coefficients` de `villes/arras/config.js`), puis fourchette de ±10 %.

| Critère | Valeurs | Origine |
|---|---|---|
| Surface (par tranche) | maison 1,08 (≤ 70 m²) → 0,89 (> 160 m²) ; appartement 1,11 (≤ 30 m²) → 0,92 (> 85 m²) | DVF, mesurée |
| Terrain (maison) | 0,87 (< 150 m²) → 1,26 (> 1 500 m²) | DVF, mesurée |
| Cave, garage ou parking (appartement) | oui 1,015 ; non 0,95 | DVF, mesurée |
| Mitoyenneté (maison) | individuelle 1,03 ; un côté 1,00 ; deux côtés 0,97 | Références publiées, effet réduit (le terrain en capte déjà une partie) |
| DPE | maison F 0,91, G 0,87 ; appartement F 0,97, G 0,94 ; autres ou « je ne sais pas » 1,00 | Notaires de France, ventes 2024 (national), effet réduit de moitié environ (l'état « à rénover » en capte déjà une partie) |
| État | à rénover 0,85 ; bon état 1,00 ; refait à neuf 1,10 | Réglage par défaut, non mesurable |
| Balcon ou terrasse (appartement) | 1,05 | Réglage par défaut, non mesurable |

« Mesurée » : régression du prix au m² sur les ventes DVF de déc. 2022 à
déc. 2025, à quartier (carreaux d'environ 400 m) et année identiques, puis
normalisation pour qu'un bien moyen garde le prix médian de sa commune. Pour
recalculer : `python3 scripts/dvf-ponderations.py <dossier>` (même dossier que
pour les prix).

Précision constatée sur ces mêmes ventes : la moitié des prix réels tombent à
moins de 16 à 18 % de l'estimation centrale, environ un tiers dans la fourchette
de ±10 %. L'écart restant vient surtout de ce que le formulaire ne voit pas
(rue exacte, finitions, vue, travaux) : c'est le rôle du rappel par un conseiller.

## Pages quartiers et rues d'Arras

13 pages `prix-immobilier-arras-<quartier>.html` et `prix-m2-rues-arras.html`,
générées par `npm run build:seo`. Quartiers : zones IRIS de l'INSEE
(`villes/arras/data/iris.geojson`, IGN Géoplateforme, Licence Ouverte), zones
numérotées d'un même quartier regroupées. Médiane publiée à partir de 15 ventes
par quartier (et pas si une seule rue concentre plus de 40 % des ventes), de 10
ventes par rue. Aucune vente une à une sur ces pages : elles sont indexées, ce
que les conditions de réutilisation de DVF interdisent pour les données ligne à
ligne (d'où aussi `Disallow: /data/`).

## Suivi du formulaire (compteur anonyme)

Chaque visite signale, une fois, les étapes atteintes (visite, étapes 2 à 6,
demande envoyée) et sa source (Facebook/Instagram ou autre) à `site/stats.php`,
qui les cumule par jour dans `leads/etapes.json` (à côté de `leads.csv`). Ni
cookie, ni adresse IP, ni réponse au formulaire.

**Voir le tableau** : ouvrez `https://estimation-arras.fr/stats.php`. La
première fois, un lien privé (`stats.php?cle=…`) est envoyé par e-mail à
l'adresse de contact ; gardez-le en favori. La clé est dans
`leads/stats-cle.txt` sur l'hébergement, pas dans ce dépôt public. Pour la
changer : supprimez ce fichier et rouvrez `stats.php`.

## E-mail de confirmation au visiteur

S'il a laissé son adresse (facultative), le visiteur reçoit sa fourchette, le
rappel « un conseiller vous rappelle sous 24 h au 06 •• •• •• XX », la mention
du caractère indicatif, signé « Estimation Arras » (aucun nom de conseiller).
Réponse à cet e-mail → adresse de contact du site.

## Référencement (SEO)

Pages générées par `npm run build:seo` à partir de `villes/arras/config.js` et
`villes/arras/data/` (ne pas les modifier à la main) :

- `prix-immobilier-<commune>.html` : prix au m² par commune (maisons, appartements,
  terrain, évolution), avec un lien vers l'estimation pré-remplie (`/?commune=…`) ;
- `maison-mitoyenne-prix.html` et `estimation-immobiliere-deroulement.html` : guides ;
- le tableau des prix de l'accueil (entre les marqueurs `<!-- seo:prix -->`) ;
- `sitemap.xml` et `robots.txt`.

Un prix local n'est publié qu'avec au moins 15 ventes et sans programme neuf
dominant (mêmes règles que l'estimateur). Un test échoue si les pages ne sont
plus à jour.

Après la mise en ligne : déclarer le site dans Google Search Console et y
soumettre `https://estimation-arras.fr/sitemap.xml`.

## Tests

```bash
npm test
```

```bash
npm run test:e2e
```

```bash
npm run check
```

`npm test` : calcul, validation, formulaire, envoi, cookies, réception PHP.
`npm run test:e2e` : parcours complet sur un iPhone simulé (Playwright).
`npm run check` : vérifie qu'aucun nom de réseau immobilier n'apparaît dans le code livré.
`npm run check:launch` : vérifie que les mentions légales et la réception des leads sont configurées (échoue tant que ce n'est pas fait).

## Checklist de lancement

- [ ] Prix au m² relus et validés (`villes/arras/config.js`, bloc `prices`).
- [ ] Mentions légales remplies (`publisher.name`, `publisher.email` au minimum) et relues.
- [ ] `lead.php` déposé avec le reste du site.
- [ ] Test avec un vrai lead : e-mail reçu **et** ligne dans `leads/leads.csv`.
- [ ] Pixel testé dans Meta Events Manager (événements `PageView` et `Lead` après « Accepter »).
- [ ] Page testée sur un vrai téléphone (iPhone et Android).
- [ ] `npm test`, `npm run test:e2e`, `npm run check` et `npm run check:launch` au vert.
- [ ] Rappel : l'éditeur, sans carte professionnelle, ne doit percevoir aucune
      rémunération liée aux leads ou aux ventes (loi Hoguet). Le conseiller qui
      reçoit les leads vérifie que son employeur accepte cette source de contacts.
