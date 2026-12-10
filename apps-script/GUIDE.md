# Recevoir les leads dans Google Sheets et par e-mail

Ce guide se fait une seule fois, en 10 minutes environ, avec un compte Google.

## 1. Créer le tableur

1. Allez sur [sheets.google.com](https://sheets.google.com) et créez un tableur vide.
2. Nommez-le, par exemple « Leads estimation ».

## 2. Ajouter le script

1. Dans le tableur : menu **Extensions › Apps Script**.
2. Effacez le contenu de `Code.gs`, puis collez tout le contenu du fichier
   `apps-script/Code.gs` de ce projet.
3. Cliquez sur l'icône disquette (**Enregistrer**).

## 3. Régler les propriétés

1. Dans Apps Script : roue dentée **Paramètres du projet** (à gauche).
2. En bas, **Propriétés du script › Ajouter une propriété du script** :
   - `TOKEN` : `arras-W2yZdmZ` (la valeur déjà inscrite dans `site/config.js`,
     `lead.token` ; les deux doivent être identiques).
   - `RECIPIENTS` : `contact@estimation-arras.fr` (plusieurs adresses possibles,
     séparées par une virgule).
3. **Enregistrer les propriétés du script**.

## 4. Déployer

1. Bouton bleu **Déployer › Nouveau déploiement**.
2. Roue dentée à côté de « Sélectionner le type » : **Application web**.
3. Description : « Leads » ; **Exécuter en tant que : Moi** ;
   **Qui a accès : Tout le monde**.
4. **Déployer**, puis **Autoriser l'accès** et validez avec votre compte Google
   (Google affiche un avertissement « application non validée » : cliquez sur
   **Paramètres avancés › Accéder au projet**, c'est votre propre script).
5. Copiez l'**URL de l'application web** (elle se termine par `/exec`).

## 5. Brancher le site

Dans `site/config.js` :

```js
lead: {
  endpoint: 'https://script.google.com/macros/s/…/exec',
  token: 'arras-W2yZdmZ', // déjà rempli
},
```

## 6. Tester

Remplissez le formulaire du site en ligne avec vos propres coordonnées, en
prenant au moins 5 secondes. Une ligne doit apparaître dans l'onglet **Leads**
du tableur et un e-mail doit arriver aux adresses de `RECIPIENTS`.

Rien n'arrive ? Vérifiez que le `TOKEN` est identique des deux côtés, puis dans
Apps Script ouvrez **Exécutions** (à gauche) pour voir les erreurs.

## Suivre les rappels

La dernière colonne, **statut**, est à remplir à la main : « Appelé »,
« Répondeur », « RDV fixé », « Pas intéressé »…

## Modifier le script plus tard

Après toute modification de `Code.gs` : **Déployer › Gérer les déploiements ›
crayon › Version : Nouvelle version › Déployer**. L'URL ne change pas.

Si l'onglet **Leads** a été créé avec une ancienne version du script (colonne
« parking » au lieu de « mitoyennete », « terrain », « annexe », « dpe »),
renommez-le, par exemple « Leads (ancien) » : le script recrée un onglet
**Leads** avec les nouvelles colonnes au lead suivant.

## Conservation des données

Supprimez les lignes de plus de 3 ans après le dernier contact (durée annoncée
dans la politique de confidentialité), et toute ligne dont la personne demande
la suppression.
