# Sauvegarder et transférer mes données

Tes données sont **uniquement sur l'appareil où tu les saisis**. Le téléphone et l'ordinateur ne se mettent pas à jour tout seuls : c'est toi qui transfères un fichier.

## À retenir

- Exporte une sauvegarde **au moins une fois par semaine**. Wardney te le rappelle après 7 jours.
- Garde le fichier ailleurs que sur l'appareil : clé USB, disque externe.
- Le fichier **n'est pas chiffré**. Toute personne qui l'ouvre peut lire tes finances.
- **Ne mets jamais ce fichier sur GitHub.** Ton dépôt est public.

## De l'ordinateur vers le téléphone

**Sur l'ordinateur**
1. Ouvre Wardney, puis **Synchroniser mes appareils**.
2. Clique sur **Exporter ma sauvegarde**.
3. Vérifie que `wardney-backup-AAAA-MM-JJ.json` est dans tes Téléchargements, puis clique sur **Oui, j'ai bien le fichier**.
4. Envoie le fichier sur le téléphone (voir plus bas).

**Sur le téléphone**
1. Ouvre Wardney. Au premier démarrage, touche **Importer une sauvegarde**. Ensuite : **Plus**, puis **Synchroniser mes appareils**.
2. Choisis le fichier. Wardney le vérifie et affiche son contenu.
3. Choisis **Fusionner** (conseillé) ou **Remplacer mes données locales**.

Dans l'autre sens, c'est pareil.

**Pour que les deux appareils soient identiques, fais l'aller-retour** : exporte de A, fusionne sur B, puis exporte de B et fusionne sur A.

## Fusionner ou remplacer ?

| | Fusionner | Remplacer |
|---|---|---|
| Ce qui est seulement ici | Conservé | Retiré |
| Ce qui est seulement dans le fichier | Ajouté | Ajouté |
| À utiliser | Au quotidien | Pour repartir exactement du fichier |

Pendant une fusion, Wardney te demande de choisir quand :
- un élément a été **modifié sur les deux appareils** ;
- un élément a été **supprimé sur l'autre appareil** ;
- la même chose semble **saisie deux fois**, une fois sur chaque appareil.

## Je me suis trompé

Avant chaque importation, Wardney garde une copie. Dans **Synchroniser mes appareils > Copies de sécurité**, touche **Revenir**. Les 5 dernières copies sont gardées, sur cet appareil seulement : elles ne remplacent pas un fichier exporté.

## Comment envoyer le fichier

| Appareils | Moyen simple |
|---|---|
| Android et Windows | Câble USB : sur le téléphone, touche la notification USB, puis « Transfert de fichiers ». Copie le fichier dans `Download`. |
| Android et Windows, sans fil | Quick Share (sur Windows, petit programme gratuit de Google) |
| iPhone, iPad et Mac | **Partager**, puis **AirDrop** |
| iPhone et Windows | AirDrop ne marche pas avec Windows. Envoie-toi le fichier par e-mail, enregistre-le dans Fichiers, puis supprime l'e-mail. |

## Ce qui peut effacer tes données

- Vider les données du navigateur, ou désinstaller Wardney.
- Utiliser la navigation privée : tout disparaît à la fermeture.
- **Sur iPhone, utiliser Wardney dans Safari sans l'installer** : Safari peut effacer les données d'un site non ouvert depuis 7 jours. L'app installée a son propre stockage, séparé de Safari : installe d'abord, saisis ensuite.
- Changer de pseudo GitHub : l'adresse de Wardney change, et les données restent attachées à l'ancienne. Exporte avant.

Une mise à jour de Wardney n'efface rien.
