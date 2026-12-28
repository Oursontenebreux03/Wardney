# Mettre Wardney en ligne et l'installer

Un seul compte est nécessaire : **GitHub**, gratuit. Compte environ 20 minutes, une seule fois.

GitHub reçoit **uniquement le code** de l'application. Ce code sera public, c'est la condition pour publier gratuitement. Tes données financières n'y vont jamais.

## Étape 1 — Créer ton compte GitHub

1. Va sur <https://github.com/signup>, crée ton compte et confirme ton e-mail.
2. Choisis bien ton **pseudo** : il sera dans l'adresse de Wardney.
3. Va sur <https://github.com/settings/emails> et coche **Keep my email addresses private**. Juste au-dessus ou en dessous s'affiche une adresse du type `12345678+pseudo@users.noreply.github.com`. **Copie-la** : elle évite que ton vrai e-mail soit visible publiquement.

## Étape 2 — Créer le dépôt

1. Va sur <https://github.com/new>.
2. **Repository name** : `Wardney`
3. Choisis **Public**.
4. Ne coche rien d'autre (ni README, ni .gitignore, ni licence).
5. Clique sur **Create repository**.

## Étape 3 — Activer la publication

1. Dans ton dépôt : **Settings**, puis **Pages** dans la colonne de gauche.
2. Sous **Build and deployment**, dans **Source**, choisis **GitHub Actions**.

## Étape 4 — Envoyer le code

Ouvre un terminal **dans le dossier du projet**. Copie les commandes une par une.
Remplace `PSEUDO` par ton pseudo et `ADRESSE_NOREPLY` par l'adresse copiée à l'étape 1.

```powershell
git init -b main
```
```powershell
git config user.name "PSEUDO"
```
```powershell
git config user.email "ADRESSE_NOREPLY"
```
```powershell
git add .
```
```powershell
git commit -m "Wardney, version autonome"
```
```powershell
git remote add origin https://github.com/PSEUDO/Wardney.git
```
```powershell
git push -u origin main
```

À la dernière commande, une fenêtre s'ouvre : choisis **Sign in with your browser** et connecte-toi à GitHub.

## Étape 5 — Vérifier

1. Dans ton dépôt, ouvre l'onglet **Actions**. Attends la coche verte sur « Publier Wardney » (quelques minutes).
2. Ouvre `https://PSEUDO.github.io/Wardney/`.

Croix rouge ? Clique dessus pour lire l'étape en échec. Si c'est « Publier sur GitHub Pages », refais l'étape 3, puis clique sur **Re-run all jobs**.

## Étape 6 — Installer Wardney

**Windows** : ouvre l'adresse dans Edge ou Chrome, puis clique sur l'icône d'installation dans la barre d'adresse (ou **Réglages > Installer Wardney** dans l'app).

**Android** : ouvre l'adresse dans Chrome, menu **⋮**, puis **Ajouter à l'écran d'accueil** ou **Installer**.

**iPhone** : ouvre l'adresse dans **Safari**, touche **Partager**, puis **Sur l'écran d'accueil**. Ouvre ensuite Wardney **depuis l'icône**, avant de saisir quoi que ce soit : l'app installée a son propre stockage.

Ouvre Wardney une première fois avec Internet et laisse-le quelques secondes. Ensuite, il fonctionne hors ligne.

## Mettre Wardney à jour plus tard

Après une modification du code, dans le dossier du projet :

```powershell
git add .
```
```powershell
git commit -m "Mise à jour"
```
```powershell
git push
```

GitHub teste, compile et publie. Si un test échoue, rien n'est publié. À la prochaine ouverture avec Internet, Wardney affiche **Nouvelle version disponible** : clique sur **Mettre à jour**. Tes données sont conservées.

## Ensuite

Lis [SAUVEGARDE.md](SAUVEGARDE.md) : sans fichier exporté, une panne d'appareil fait tout perdre.
