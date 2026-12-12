# Déploiement

## Version statique sur GitHub Pages

Le site jouable en solo est disponible **sans serveur** à l'adresse :

<https://aless-m28.github.io/Collector/>

Le workflow `.github/workflows/pages.yml` se lance à chaque push sur `main`. Il :

1. installe les dépendances ;
2. seed la base SQLite dans le runner (elle ne quitte pas l'environnement) ;
3. exporte les univers, personnages et cartes dans `public/static-data.json` ;
4. compile le client avec `VITE_STATIC_DEMO=1` et `VITE_BASE=/Collector/` ;
5. publie `dist/client` sur GitHub Pages.

Aucun serveur Node, aucune base et aucun proxy d'image ne tournent sur Pages. Les images sont chargées directement depuis AniList, Wikipédia et Fandom. Le routeur utilise l'ancre (`/#/catalog`) pour ne pas dépendre d'une règle de réécriture serveur.

Cette édition est un **mode solo** : catalogue, boosters, marché, collection et inventaire. La progression (coins, gems, cartes, annonces) est sauvegardée dans le navigateur (`localStorage`). Il n'y a ni compte réel, ni échange entre joueurs, ni missions ou classements. Le bouton **Réinitialiser** de la barre latérale efface la sauvegarde.

Pour construire le même site en local :

```bash
npm run seed
npm run build:static
npm run preview:static
```

Puis ouvre <http://localhost:4173>.

## Site complet sur Railway

Railway héberge l'application complète avec les comptes, SQLite, les boosters et le marché. Le plan gratuit ne demande pas de carte bancaire.

1. Ouvre <https://railway.com/new/github> et connecte ton compte GitHub.
2. Choisis le dépôt `Aless-m28/Collector`.
3. Dans le service, ouvre **Settings → Volumes → Add Volume**.
4. Monte le volume sur `/data`.
5. Ajoute les variables :
   - `COLLECTOR_DB=/data/collector.db`
   - `NODE_ENV=production`
6. Ouvre **Settings → Networking → Generate Domain**.
7. Ouvre l'URL publique.

Le premier démarrage crée le catalogue : 117 univers, 1 065 personnages et 5 123 cartes. Le serveur peut mettre quelques secondes à répondre.

## Données

Le fichier SQLite est écrit dans `/data/collector.db`. Sans volume, Railway remplace le disque à chaque redéploiement et les comptes sont perdus. Le volume est donc obligatoire pour conserver les collections.

Le volume gratuit de Railway fait 0,5 Go. La base actuelle utilise beaucoup moins. Les images externes sont mises en cache dans `/data/image-cache` quand `COLLECTOR_DB=/data/collector.db`.

## Images

Les portraits et couvertures viennent d'AniList, de Wikipédia et de Fandom. Ils restent la propriété de leurs auteurs. Le site les affiche pour identifier les personnages. Pour un usage commercial, il faut une licence. Le fichier `server/image-manifest.json.gz.b64` contient les URL (JSON compressé) ; `scripts/fetch-art.ts` le régénère.

En statique, le navigateur contacte directement les sites sources. Si une image est bloquée ou absente, la carte garde l'illustration SVG originale.

## Comptes

Le compte de démonstration est créé au premier démarrage du serveur complet :

- `aether@collector.gg`
- mot de passe : `Collector#2026`

Définis `ADMIN_EMAIL` et `ADMIN_PASSWORD` **avant le premier démarrage** pour remplacer le compte administrateur par défaut.

## Mise à jour

Un nouveau commit sur `main` redéploie le site statique et, si le service Railway est connecté, le site complet. La base Railway reste sur le volume `/data`.
