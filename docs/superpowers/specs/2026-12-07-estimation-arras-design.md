# Site « Estimation Arras » — document de conception

Date : 2026-12-07 · Statut : en attente de validation

## 1. Intention

Une page d'atterrissage unique, optimisée mobile, qui reçoit du trafic publicitaire
Meta (Facebook / Instagram) et convertit des **propriétaires d'Arras et alentours**
en contacts qualifiés, via un formulaire d'estimation. L'exploitant (un professionnel
de l'immobilier) rappelle chaque contact **sous 24 h**.

Le site se présente comme un **service local d'estimation**, sous une marque neutre
configurable (défaut : « Estimation Arras »). Il ne mentionne jamais Foncia, n'affiche
ni nom ni prénom d'agent dans les pages commerciales, et n'utilise aucun logo ou
asset d'un réseau immobilier.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs**
- Taux de conversion visiteur → lead élevé sur mobile (chargement < 1 s, formulaire
  progressif une question par écran).
- Leads exploitables : coordonnées + caractéristiques du bien + horizon du projet,
  pour prioriser les rappels.
- Mesure Meta : événements `PageView` et `Lead` (Pixel), après consentement.
- Tout ce qui est propre à l'exploitant est configurable dans un seul fichier.

**Non-objectifs**
- Pas d'estimation « précise » ni d'algorithme statistique (DVF, comparables) : une
  fourchette indicative par prix au m² et coefficients suffit.
- Pas d'espace client, pas de back-office web, pas de multi-pages SEO.
- Pas d'API Conversions Meta côté serveur (évolution possible plus tard).

**Anti-objectifs (échec même si « ça marche »)**
- Un site sans mentions légales identifiant l'éditeur, ou un formulaire sans
  information RGPD claire : illégal (LCEN art. 6, RGPD art. 13).
- Une affirmation trompeuse (« service indépendant et neutre », statistiques
  inventées, faux avis, faux compteurs) : risque de pratique commerciale trompeuse
  et de refus des annonces Meta. Le wording retenu est « service local » ; le
  formulaire dit explicitement qu'un **conseiller immobilier** rappelle.
- Un pixel qui se déclenche avant consentement (non conforme CNIL).
- Une fourchette aberrante affichée (ex. 0 €, négatif, 10 M€).

## 3. Contraintes

- **Légales** : l'identité de l'exploitant (nom ou raison sociale, adresse, statut,
  n° carte T ou RSAC, assurance RCP, hébergeur) figure **uniquement** dans
  `mentions-legales.html` et `confidentialite.html`, alimentés par la config.
  Consentement explicite (case non pré-cochée) pour être recontacté.
- **Performance** : HTML/CSS/JS sans framework ni dépendance d'exécution ; police
  Inter auto-hébergée (pas d'appel à Google Fonts, évite un transfert de données
  hors UE et une requête bloquante) ; poids total de la page < 150 Ko hors police.
- **Hébergement** : statique, hébergeable n'importe où. Cible : Vercel (gratuit,
  domaine personnalisé).
- **Coût** : zéro abonnement.

## 4. Approches envisagées

| Approche | Pour | Contre | Retenue |
|---|---|---|---|
| **Site statique + Google Apps Script → Google Sheet + e-mail** | Gratuit, rapide, aucun serveur ; l'exploitant suit ses leads dans un tableur | Dépend d'un compte Google ; requête `no-cors` (pas de lecture de la réponse) | **Oui** |
| Next.js + fonction serveur + base de données | Contrôle total, API Conversions possible | Trop lourd pour une page, coûts et maintenance | Non |
| Outil de formulaire externe (Typeform, Tally…) | Rien à coder | Payant, plus lent, pas de fourchette calculée sur mesure, marque tierce visible | Non |

Stratégie de conversion choisie avec l'exploitant : **hybride** — la fourchette de
prix s'affiche **après** la saisie des coordonnées (engagement progressif), avec
mention « indicative » et invitation au rappel pour affiner.

Direction visuelle choisie : **A — Clair & confiance** (maquette :
https://claude.ai/artifact/MziyJWHuqaYzeX2eJwMm6G , artboard A).

## 5. Ce qui a été décidé

### 5.1 Parcours

1. **Accueil** (hero) : badge « Gratuit · 2 minutes · Sans engagement », titre
   « Combien vaut votre bien à Arras ? », sous-titre, carte formulaire visible
   sans défiler, 3 réassurances avec coches vertes, pied de page avec liens légaux.
2. **Formulaire en 6 étapes**, barre de progression « Étape n sur 6 » :
   1. Type de bien : Maison / Appartement (grosses tuiles, clic = étape suivante).
   2. Commune : liste issue de la config (Arras en premier) + « Autre commune »
      (texte libre, accepté, estimation calculée sur le prix par défaut de la zone).
   3. Surface habitable (m², nombre, 10–1000) + nombre de pièces (1 à 6+).
   4. État : À rénover / Bon état / Refait à neuf ; + extérieur (jardin, terrasse
      ou balcon : oui/non) ; + pour un appartement : stationnement (oui/non).
   5. Projet : Vendre dans les 3 mois / Vendre dans l'année / Simple curiosité.
   6. Coordonnées : prénom, téléphone (format FR validé), e-mail, case de
      consentement obligatoire, bouton « Voir mon estimation ».
   Bouton « Retour » sur les étapes 2 à 6. Les réponses survivent à un
   rafraîchissement (sessionStorage).
3. **Résultat** : « Votre bien est estimé entre X € et Y € », mention
   « Estimation indicative fondée sur les prix moyens constatés dans votre secteur.
   Seule une visite permet une estimation précise. », puis « Un conseiller vous
   rappelle sous 24 h au 06 xx xx xx 12 » (numéro masqué partiellement).
   Lien « Une erreur dans votre numéro ? Recommencez. »

### 5.2 Calcul de la fourchette

```
prix_m2 = config.prix[commune][type]  (sinon config.prix._defaut[type])
coef    = coef_etat[etat] × (1 + bonus_exterieur si oui) × (1 + bonus_parking si oui)
          × coef_surface (petites surfaces +5 % / grandes surfaces −5 %, seuils en config)
centre  = surface × prix_m2 × coef
bas     = arrondi_inférieur(centre × (1 − marge), 1 000 €)
haut    = arrondi_supérieur(centre × (1 + marge), 1 000 €)
```
`marge` par défaut ±8 %. Garde-fous : si `centre` hors de
[`config.bornes.min`, `config.bornes.max`] ou entrée invalide → pas de fourchette
affichée, message « Votre bien nécessite une estimation personnalisée : un
conseiller vous rappelle sous 24 h. » (le lead est quand même envoyé).

Valeurs par défaut des prix au m² : ordres de grandeur 2025 pour Arras et
communes limitrophes, **à valider/mettre à jour par l'exploitant** (commentaire
explicite dans la config).

### 5.3 Réception des leads

- Le navigateur envoie un `POST` (`text/plain`, corps JSON, `mode: "no-cors"`) à
  l'URL d'un **Google Apps Script** déployé en application web.
- Le script (fourni dans `apps-script/Code.gs` avec un guide pas à pas) :
  - ajoute une ligne au Google Sheet : date, prénom, téléphone, e-mail, type,
    commune, surface, pièces, état, extérieur, parking, projet, fourchette basse,
    fourchette haute, source UTM (`utm_source`, `utm_campaign`, `utm_content`),
    `fbclid`, statut (vide → l'exploitant remplit « Appelé », « RDV », etc.) ;
  - envoie un e-mail d'alerte à l'adresse configurée dans le script, objet
    « Nouveau lead — {commune} — {projet} », priorité visuelle si « 3 mois » ;
  - rejette silencieusement les envois avec le champ piège rempli ou un temps de
    remplissage < 4 s ; vérifie un jeton partagé simple (anti-spam basique, pas
    un secret).
- Si l'envoi échoue (réseau), le site réessaie une fois, puis affiche quand même le
  résultat et propose un lien `tel:` / un message « Si vous n'êtes pas rappelé,
  contactez-nous au … » (numéro en config).

### 5.4 Suivi Meta et cookies

- Bandeau de consentement minimal (Accepter / Refuser, même poids visuel), choix
  mémorisé 6 mois, lien « Gérer les cookies » en pied de page.
- Pixel chargé **seulement** après acceptation : `PageView` au chargement,
  `Lead` à l'envoi réussi du formulaire (avec `content_category` = type de bien).
  Pas de données personnelles envoyées au Pixel.
- ID Pixel en config ; si vide, rien n'est chargé.

### 5.5 Configuration (`config.js`, seul fichier à éditer)

Marque (nom, accroche, couleur principale), zone (nom affiché), liste des communes
et prix au m², coefficients, marge, bornes, URL Apps Script + jeton, ID Pixel,
téléphone de secours, délai de rappel (« 24 h »), et bloc **éditeur** (raison
sociale, forme, adresse, SIREN/RSAC, carte T, RCP, directeur de publication,
hébergeur, e-mail RGPD, durée de conservation des leads — défaut 3 ans).

### 5.6 Pages

- `index.html` (accueil + formulaire + résultat, une seule page).
- `mentions-legales.html`, `confidentialite.html` : gabarits remplis depuis la
  config au chargement.
- Pas de page « merci » séparée (le résultat s'affiche dans la page) ; le `Lead`
  Pixel suffit à l'optimisation des campagnes.

### 5.7 Visuel (direction A)

Fond blanc, bleu marine `#1E3A5F` (couleur principale, configurable), vert de
réassurance `#1E5E3A` sur `#E7F4EC`, texte `#1A2433` / `#4A5668`, bordures
`#E6EAF0`, police Inter, rayons 12–16 px, ombre douce sur la carte formulaire,
icônes SVG au trait. Cibles tactiles ≥ 44 px, contrastes AA. Sur ordinateur :
même page centrée, colonne de 480 px max pour le formulaire, hero en deux colonnes
au-delà de 960 px.

### 5.8 Qualité

- Tests unitaires (Node, `node --test`, sans dépendance) du calcul de fourchette,
  de la validation du téléphone et des garde-fous.
- Test de bout en bout Playwright (déjà disponible dans l'environnement) : parcours
  complet sur mobile émulé, envoi intercepté, fourchette affichée, pixel absent
  sans consentement.
- Recherche automatique « foncia » (insensible à la casse) dans le code livré : doit
  être vide.

## 6. Laissé au constructeur

Structure exacte des fichiers JS, libellés secondaires, animations de transition
entre étapes (légères, respectant `prefers-reduced-motion`), favicon générique,
image Open Graph simple (texte sur fond bleu), README de mise en ligne (Vercel +
Apps Script + Pixel).
