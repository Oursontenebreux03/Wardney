# Wardney — centre de contrôle financier personnel

Application web installable (PWA), en français, **sans compte, sans serveur et sans abonnement**.
Toutes les données restent sur l'appareil. GitHub ne contient que le code.

- **Mettre en ligne et installer** : [GUIDE.md](GUIDE.md)
- **Sauvegarder et transférer entre appareils** : [SAUVEGARDE.md](SAUVEGARDE.md)

## Commandes

| Commande | Effet |
|---|---|
| `npm install` | Installe les outils (une seule fois) |
| `npm run dev` | Ouvre l'app en développement |
| `npm test` | Lance les tests automatiques |
| `npm run build` | Vérifie les types et produit `dist` |
| `npm run preview` | Sert `dist` dans un sous-dossier, comme GitHub Pages |

## Organisation

| Dossier | Contenu |
|---|---|
| `src/domain` | Calculs financiers, sans affichage ni stockage |
| `src/data` | Base IndexedDB, validation, sauvegarde, fusion, CSV |
| `src/pages`, `src/ui` | Écrans et composants |
| `tests` | Tests automatiques |
| `.github/workflows/publier.yml` | Tests, compilation et publication à chaque mise à jour de `main` |

## Principes

- Montants en centimes entiers. Une opération prévue ne devient une transaction qu'après confirmation.
- Chaque élément garde un historique de modification par appareil (`clock`). La fusion distingue ainsi une modification
  faite d'un seul côté d'un vrai conflit, qui est toujours soumis à l'utilisateur.
- Une importation est une opération unique : tout passe, ou rien ne change. Une copie de sécurité est prise juste avant.
- Suppressions marquées (`deleted_at`) et non effacées : elles restent donc dans le fichier de sauvegarde.
- **Migrations** : ne jamais modifier une version publiée dans `src/data/db.ts`, en ajouter une nouvelle à la suite.

## Sécurité : ce qui est garanti et ce qui ne l'est pas

- Une règle de sécurité intégrée à la page (CSP) empêche l'app de contacter un autre site que le sien.
- Les données **ne sont pas chiffrées** : ni dans IndexedDB, ni dans le fichier exporté.
- Le contrôle d'intégrité SHA-256 détecte un fichier abîmé. Il ne prouve pas qui l'a créé.
- Tous les sites publiés sous le même `pseudo.github.io` partagent le même espace de stockage : n'y publie que du code de confiance.
