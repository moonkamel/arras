# Les agents

Trois agents tournent chaque matin dans GitHub Actions (`.github/workflows/agents.yml`, vers 6 h 23 à Paris). Le lanceur est `agents/quotidien.js`. Chaque étape est indépendante : si une étape tombe en panne, les suivantes tournent quand même, et l'incident figure dans le rapport.

| Agent | Ce qu'il fait | IA | Fichiers |
|---|---|---|---|
| **Analyste** | Tire des statistiques DVF de chaque ville des « faits » datés et sourcés : prix médians, évolutions, quartiers, rues, communes en hausse ou en baisse, classement entre villes. | Non : tout est calculé, rien ne peut être inventé. | `analyste.js` → `villes/<id>/data/faits.json` |
| **Rédacteur SEO** | 1. Cherche une fois par jour les actualités du logement sur le web.<br>2. Écrit un article par ville active, qui relie ces actualités aux faits de l'analyste.<br>3. Publie l'article et met le site en ligne. | Claude (recherche web + rédaction). | `redacteur.js` → `villes/<id>/articles/*.json` → pages `actualites/` |
| **Commercial** | Trouve les agences (annuaire officiel des entreprises et OpenStreetMap), puis leur e-mail (sur leur site, sinon par recherche web vérifiée). Les contacte et relance une fois. Lit et trie les réponses. Envoie un bulletin mensuel aux partenaires. Facture en PDF et relance les impayés. | Claude (e-mails, tri des réponses, recherche d'e-mails). | `commercial/*.js`, état chiffré |

Chaque jour, un **rapport** vous est envoyé par e-mail : ce qui a été fait, ce que ça a coûté, et ce qui est à traiter (agence intéressée, nouvelle cliente, question, impayé).

## Garde-fous

- **Chiffres** : un article n'est publié que si chacun de ses chiffres figure dans les faits DVF ou dans les actualités lues. Ses liens externes doivent pointer vers des pages réellement consultées, et ses liens internes vers des pages qui existent. Sinon, il reste en brouillon (`"statut": "brouillon"`, avec la liste des problèmes). Les e-mails aux agences passent le même contrôle des chiffres ; en cas d'échec, c'est un modèle de texte fixe qui part.
- **E-mails trouvés par recherche web** : une adresse n'est retenue que si on la retrouve soi-même sur la page citée.
- **Prospection B2B (CNIL)** : chaque message identifie l'expéditeur et rappelle qu'on peut répondre « STOP ». Il porte aussi l'en-tête `List-Unsubscribe`. La liste d'opposition est définitive. L'agent fait une seule relance, au maximum 10 premiers contacts par jour, et contacte un seul établissement par adresse e-mail.
- **Simulation par défaut** : tant que la variable `AGENTS_ENVOI` ne vaut pas `reel`, aucun e-mail ne part. Les messages sont rangés dans la boîte d'envoi de l'état pour relecture ; les fiches des agences ne changent pas et aucun numéro de facture n'est consommé.
- **Facturation** : désactivée tant que `AGENTS_FACTURATION` ne vaut pas `1` et que les mentions obligatoires du vendeur (nom, SIRET, adresse, e-mail, IBAN) ne sont pas renseignées. La numérotation est continue et sans trou.
- **Données** : le dépôt est public. L'état (agences, échanges, factures) est chiffré en AES-256-GCM avec le secret `AGENTS_ETAT_CLE`, sur la branche `agents-etat`. Aucun nom de dirigeant n'est collecté.

## Point juridique (à faire valider avant d'encaisser quoi que ce soit)

La loi Hoguet réserve aux titulaires d'une carte professionnelle toute rémunération liée à une transaction immobilière, y compris l'apport d'affaires. L'offre est donc conçue comme un **abonnement mensuel fixe** de visibilité et de partenariat, sans lien avec le nombre de contacts transmis ni avec les ventes. Ce montage reste à faire valider par un juriste (ou par la CCI) avant d'activer la facturation. Le prix se règle avec `AGENTS_PRIX_MENSUEL_HT` ; il vaut 0 par défaut (essai gratuit seulement).

Facturation électronique : depuis septembre 2026, toute entreprise doit pouvoir recevoir des factures électroniques. L'obligation d'en émettre arrive en septembre 2027 pour les micro-entreprises. Il faudra alors passer par une plateforme agréée ; d'ici là, la facture PDF suffit.

## Mise en route

Dans **GitHub › Settings › Secrets and variables › Actions** :

**Secrets**

| Nom | Rôle |
|---|---|
| `AGENTS_ETAT_CLE` | Clé de chiffrement de l'état (obligatoire). Une longue phrase aléatoire, à conserver aussi de votre côté. |
| `ANTHROPIC_API_KEY` | Clé de l'API Claude (console.anthropic.com). Sans elle : pas d'articles, et les e-mails utilisent des modèles de texte. |
| `BREVO_API_KEY` | Envoi des e-mails (offre gratuite Brevo : 300 par jour). |
| `IMAP_MOT_DE_PASSE` | Mot de passe de la boîte qui reçoit les réponses. |
| `AGENTS_VENDEUR_IBAN`, `AGENTS_VENDEUR_BIC` | Pour les factures. |

**Variables**

| Nom | Exemple |
|---|---|
| `AGENTS_EXPEDITEUR_NOM` / `AGENTS_EXPEDITEUR_EMAIL` | `Tarik — Estimation Arras` / `contact@estimation-arras.fr` (domaine authentifié chez Brevo : SPF et DKIM) |
| `AGENTS_PROPRIETAIRE_EMAIL` | Votre adresse, qui reçoit le rapport quotidien. |
| `IMAP_HOTE`, `IMAP_UTILISATEUR` (`IMAP_PORT`, 993 par défaut) | `ssl0.ovh.net`, `contact@estimation-arras.fr` |
| `AGENTS_VILLES` | `arras` (villes en ligne, séparées par des virgules) |
| `AGENTS_RECHERCHES_EMAIL_PAR_JOUR` | `15` par défaut (agences dont on cherche l'adresse chaque jour ; c'est le poste le plus coûteux) |
| `AGENTS_ENVOI` | `reel`, quand vous avez relu les e-mails simulés |
| `AGENTS_PRIX_MENSUEL_HT`, `AGENTS_FACTURATION` | `49`, `1`, après la validation juridique |
| `AGENTS_VENDEUR_NOM`, `_STRUCTURE`, `_SIRET`, `_ADRESSE`, `_EMAIL` | Mentions de vos factures. |
| `AGENTS_MODELE` | `claude-opus-5-5` par défaut ; `claude-haiku-5-5` coûte environ 40 fois moins cher. |
| `AGENTS_REPONSE_AUTO` | `1` pour que l'agent réponde seul aux questions simples (sinon il vous transmet un brouillon). |

La planification (`schedule`) ne se déclenche que depuis la branche par défaut du dépôt. On peut aussi lancer la tournée à la main : onglet **Actions › Agents quotidiens › Run workflow**.

## Coûts (une ville active)

Le rapport quotidien donne le coût réel de chaque étape (tokens comptés par l'API).

| Poste | Opus 5.5 (par défaut) | Haiku 5.5 |
|---|---|---|
| Actualités (recherche web) | ~0,15 $ / jour | ~0,05 $ |
| Article | ~0,10 $ / jour | < 0,01 $ |
| Recherche d'adresses e-mail | ~0,10 à 0,20 $ **par agence**, une seule fois | ~0,03 $ |
| Rédaction des e-mails, tri des réponses | ~0,05 $ / jour | < 0,01 $ |

La recherche d'adresses domine les premiers jours : la première tournée (15 agences cherchées) a coûté 3,22 $. Une fois le fichier d'agences complété, il reste ~0,30 $ par jour, soit **~9 € par mois** sur Opus (~1 € sur Haiku). Pour limiter la phase de démarrage, baissez `AGENTS_RECHERCHES_EMAIL_PAR_JOUR`.

GitHub Actions est gratuit pour un dépôt public. Brevo est gratuit jusqu'à 300 e-mails par jour.

## Commandes utiles (en local, avec l'état)

Pour lire l'état sur votre machine, récupérez-le d'abord depuis sa branche :

```bash
git fetch origin agents-etat && mkdir -p .agents-etat && git show FETCH_HEAD:etat.json.enc > .agents-etat/etat.json.enc
```

Puis, avec la clé dans `AGENTS_ETAT_CLE` (pour les commandes qui modifient l'état, renvoyez ensuite le fichier sur la branche `agents-etat`) :

```bash
node agents/lib/etat.js                      # résumé
node agents/commercial.js apercu 10          # derniers e-mails simulés
node agents/commercial.js agences contacte   # agences par statut
node agents/commercial.js payee F2027-0001   # facture réglée
node agents/commercial.js opposer x@agence.fr
node agents/analyste.js                      # recalcul des faits
```
