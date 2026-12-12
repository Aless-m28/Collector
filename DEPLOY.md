# Déploiement

## Pourquoi pas GitHub Pages ?

GitHub Pages sert seulement des fichiers statiques. COLLECTOR a besoin du serveur Node et de la base SQLite pour les comptes, les boosters, le marché et les transactions. GitHub Pages ne peut pas lancer ce serveur.

Le message « Le script du site n'a pas pu se charger » sur GitHub Pages est normal : Pages sert le fichier source, pas l'application compilée.

## Railway

Railway héberge le site complet avec un volume pour la base SQLite. Le plan gratuit ne demande pas de carte bancaire.

1. Ouvre <https://railway.com/new/github> et connecte ton compte GitHub.
2. Choisis le dépôt `Aless-m28/Collector`.
3. Dans le service, ouvre **Settings → Volumes → Add Volume**.
4. Monte le volume sur `/data`.
5. Ajoute la variable :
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

## Comptes

Le compte de démonstration est créé au premier démarrage :

- `aether@collector.gg`
- mot de passe : `Collector#2026`

Définis `ADMIN_EMAIL` et `ADMIN_PASSWORD` **avant le premier démarrage** pour remplacer le compte administrateur par défaut.

## Mise à jour

Un nouveau commit sur `main` redéploie le service. La base reste sur le volume `/data`.
