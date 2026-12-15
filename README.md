# COLLECTOR — Ultimate Multiverse Collection

Plateforme full-stack de collection virtuelle consacrée aux anime, mangas et jeux vidéo. Comptes persistants, catalogue relié œuvres ↔ personnages ↔ cartes, boosters tirés côté serveur, marché entre joueurs, économie à deux monnaies, progression, événements, classements et administration.

Le projet est en état de démonstration complète : il se lance, se seed et fonctionne sans service externe.

## Sommaire

- [Aperçu](#aperçu)
- [Stack](#stack)
- [Démarrage](#démarrage)
- [Comptes de démonstration](#comptes-de-démonstration)
- [Fonctionnalités](#fonctionnalités)
- [Architecture](#architecture)
- [Modèle de données et extensibilité](#modèle-de-données-et-extensibilité)
- [Illustrations et droits](#illustrations-et-droits)
- [Sécurité et intégrité](#sécurité-et-intégrité)
- [Vérifications](#vérifications)
- [Limites connues](#limites-connues)

## Aperçu

- **146 univers** : 67 anime, 10 mangas, 69 jeux vidéo.
- **6 493 personnages** reliés à leur œuvre, chacun avec **une seule carte de base**.
- **6 639 cartes** : une seule par personnage, plus un key visual par univers.
- **7 comptes** seedés : 1 administrateur et 6 collectionneurs de démonstration.
- Marché pré-rempli par les comptes de démonstration ; chaque transaction de démonstration est une vraie écriture en base.

## Stack

| Couche | Technologies |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, React Router, Three.js |
| Styles | CSS design system maison : noir profond, anthracite, or, violet, cartes holographiques, responsive |
| Backend | Node.js, Express 4, TypeScript |
| Base de données | SQLite natif via `node:sqlite` (aucune dépendance native à compiler), WAL, transactions |
| Auth | Sessions en base, cookies `httpOnly`, hachage `scrypt` |
| Validation | Zod sur les entrées sensibles |

Node.js **≥ 22.5** est requis (`node:sqlite`).

## Démarrage

```bash
npm install
npm run dev
```

`npm run dev` lance le **mode solo principal** sur http://localhost:3000. Il exporte le catalogue statique si besoin, puis démarre Vite sans API.

Pour le mode comptes (API + web) :

```bash
npm run dev:server
```

- Application web : http://localhost:3000 (Vite)
- API : http://localhost:3001 (proxy `/api` depuis Vite)

### Version locale complète (boosters + marché)

```bash
npm run local
```

Cette commande seed la base, compile le client complet, puis démarre le serveur sur http://localhost:3000. Les comptes, les boosters, le marché, les missions et la progression sont actifs.

`npm start` sert le dernier build présent dans `dist/client`. Si ce build vient de `npm run build:static`, l’application est en lecture seule. Utilise `npm run local` pour retrouver les boosters et le marché en local.

La base est créée et seedée automatiquement au premier démarrage si elle est vide. Le catalogue peut être régénéré avec :

```bash
npm run seed    # seed si la base est vide
npm run reset   # supprime la base locale puis re-seed
```

### Production

```bash
npm run build
npm start
```

`npm start` sert l'API et le client compilé sur http://localhost:3000. Vérification rapide : `GET /api/health` renvoie `{"ok":true,...}`.

### Version statique jouable, sans serveur

Le site public est un **mode solo entièrement statique** : aucun serveur Node ni SQLite ne tourne à l'exécution. Les données du catalogue sont exportées dans `public/static-data.json` (généré, non versionné), puis le site est servi par GitHub Pages.

```bash
npm run seed           # crée la base locale si besoin
npm run build:static   # exporte les données + build dans dist/client
npm run preview:static # vérifie le build sur http://localhost:4173
```

- **Le mode solo est le mode principal** du site public : accueil, QG, boosters, Forge, Marché, Collection, Inventaire et toute la Sphère.
- Le **Quartier Général** ajoute les expéditions, six talents permanents, douze paliers de progression et un journal de statistiques.
- Les boosters sont tirés localement avec les mêmes probabilités, la garantie Rare et le pity. Le marché propose des annonces de collectionneurs, des achats directs et des enchères ; les cartes de l'inventaire peuvent être mises en vente.
- La progression est sauvegardée dans le `localStorage` du navigateur : coins, gems, cartes, numéros de série, annonces et historique. Le bouton **Réinitialiser** de la barre latérale efface la sauvegarde.
- Cette édition est solo : pas de compte réel, pas d'échange entre joueurs ni de classements. Les missions, succès, rituel quotidien, la Forge et le QG fonctionnent localement. Le mode compte/serveur reste disponible en local avec `npm run local` ou `npm run dev:server`.
- L'accueil rassemble le rituel du jour, le QG, les missions prêtes, les univers presque complets, le sceau gratuit et la Forge.
- Les images externes sont chargées directement par le navigateur ; il n'y a pas de proxy `/api/image`.
- GitHub Pages est déployé par `.github/workflows/pages.yml` après chaque push sur `main`, à l'adresse `https://aless-m28.github.io/Collector/`. Le build utilise `VITE_BASE=/Collector/` et un routeur à ancre (`#/shop`) pour fonctionner sans règle de réécriture serveur.

### Variables d'environnement

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `PORT` | `3001` en dev, `3000` en production | Port du serveur Express |
| `COLLECTOR_DB` | `./data/collector.db` | Chemin du fichier SQLite |
| `ADMIN_EMAIL` | `admin@collector.gg` | E-mail de l'administrateur créé au seed |
| `ADMIN_PASSWORD` | mot de passe de démo | Mot de passe de l'administrateur créé au seed |

Copiez `.env.example` vers `.env` (le fichier `.env` est ignoré par Git) et définissez **vos propres identifiants admin avant le premier seed** en production.

## Comptes de démonstration

| Rôle | Identifiant | Mot de passe |
| --- | --- | --- |
| Administrateur | `admin@collector.gg` | défini par `ADMIN_PASSWORD`, sinon `Collector#2026` |
| Collectionneur | `aether@collector.gg` | `Collector#2026` |

Les autres collectionneurs de démonstration (`Orion`, `Nyx`, `Kitsune`, `Sable`, `Mira`) utilisent le même mot de passe de démonstration. Tous les comptes de démonstration sont clairement identifiés comme tels dans le README ; changez ou supprimez-les avant une mise en ligne publique.

## Fonctionnalités

### Comptes et profil

- Inscription, connexion, déconnexion, sessions persistantes côté serveur.
- Profil personnalisable : pseudo, avatar, couleur d'avatar, bannière, bio, titre, œuvre favorite.
- Niveau, XP, statistiques détaillées, historique d'activité, notifications.
- Thèmes et préférences d'affichage, son activable/désactivable.

### Catalogue et encyclopédie

- Navigation par catégories : Anime & Manga, Personnages d'anime, Jeux vidéo, Personnages de jeux vidéo.
- Fiches univers et personnages consultables **même sans posséder les cartes**.
- Recherche globale (⌘K / `/`), filtres par catégorie, rareté, variante, univers, tri par popularité ou nom.
- Progression de collection par univers (% de complétion, cartes manquantes, récompenses de complétion).
- Favoris sur les œuvres, personnages et cartes.

### Cartes

- 9 raretés : Common, Uncommon, Rare, Epic, Legendary, Mythic, Ancient, Divine, Secret.
- 8 variantes : Standard, Holographic, Full Art, Gold, Rainbow, Limited, Special, Animated.
- Chaque carte possède un identifiant, un nom, une description, une œuvre, un personnage associé, une rareté, une édition, une valeur indicative et un numéro de série si limité.
- Effets de cadre, reflets, brillance holographique et animations différentes selon la rareté/l'édition.
- Vue 3D interactive (Three.js) sur la fiche carte : rotation au glisser, éclairage, foil, particules.

### Boosters

- Boosters Anime, Manga, Gaming, Multivers et boosters d'événement.
- **Sceau de l'Aube** gratuit toutes les 10 minutes et par compte, sans coins ni gems.
- Probabilités affichées, pity Légendaire+/Mythic+, prix en coins ou gems.
- Résultat **calculé, débité et enregistré côté serveur avant l'animation**.
- Ouverture 3D du paquet, déchirure, particules, lumières, sons WebAudio.
- Révélation carte par carte, séquences renforcées pour Mythic, Ancient, Divine et Secret, résumé du butin et relance directe.
- Fermer l'onglet pendant l'animation ne change pas le contenu du booster.

### La Forge

- Les doublons se fondent en **éclats** : de 8 éclats pour une Common à 6 000 pour une Secret.
- Les éclats forgent n'importe quelle carte de base du catalogue : de 60 éclats pour une Common à 45 000 pour une Secret.
- La première copie de chaque carte, les favoris, les cartes en vente et les éditions numérotées sont toujours protégés.
- Fonte à l'unité ou en masse, recherche et filtres par rareté et par univers, missions et succès dédiés.

### Quartier Général (mode solo principal)

- **Expéditions** : quatre terrains de 15 minutes à 8 heures, une équipe de 1 à 3 cartes, une puissance minimale, une chance de réussite et des récompenses en coins, gems, éclats et XP. Une expédition à la fois, avec compte à rebours et réclamation au retour.
- **Talents permanents** : six pistes de cinq niveaux (chance épique, rendement de fonte, XP, durée d'expédition, réserve de sceaux gratuits, coût de forge). Les bonus s'appliquent réellement aux tirages, à la Forge et aux expéditions.
- **Paliers** : douze jalons de collection (cartes uniques, boosters, forges, fontes, univers complets, niveau, expéditions) avec récompenses réclamables.
- **Journal solo** : boosters ouverts, sceaux gratuits, cartes forgées, doublons fondus, éclats gagnés, expéditions réussies, série quotidienne, complétion et valeur.
- Nouvelles missions et nouveaux succès liés aux expéditions, aux talents et aux paliers.

### Collection et inventaire

- Galerie complète, filtres rareté/édition/catégorie/univers, recherche et tri.
- Mode « cartes manquantes » pour visualiser les trous d'un univers.
- Doublons, favoris, valeur totale, complétion globale et par univers.
- Inventaire dédié : quantités, numéros de série, obtention, actions de vente.
- **Le Rebirth** : dissout les doublons sous Légendaire, ou toutes les cartes sous Légendaire en mode total.
  Les cartes Légendaire+, les favoris et les cartes en vente sont toujours conservés ; chaque carte dissoute paie des coins.
- Vitrines publiques sur les profils.

### Marché

- Annonces à prix fixe, enchères, offres directes, échanges de cartes/coins.
- Achat, vente, retrait d'annonce, suivi d'annonces, acceptation/refus d'offres et d'échanges.
- Frais de vente de 5 %, historique des transactions et historique des prix.
- Filtres par univers, rareté, édition, type d'annonce et vendeur.
- Toutes les opérations passent par des transactions SQLite atomiques : pas de double achat, pas de duplication de carte.

### Économie et progression

- Deux monnaies : **coins** (principale) et **gems** (premium).
- Rituel quotidien sur 7 jours : série croissante, 25 gems au jour 7, puis le cycle recommence.
- Missions journalières, hebdomadaires et mensuelles, succès, récompenses de niveau et de collection.
- Chaque mission porte un palier de difficulté (Facile, Moyenne, Difficile, Extrême) et plus la quête est dure, plus les coins, gems et XP sont élevés.
- XP, niveaux, titres, objectifs de collection.
- Événements temporaires avec boosters dédiés, objectifs, classement et récompenses.
- Classements : valeur, nombre de cartes, Divines & Secrets, collections terminées, niveau, activité marché, anime, gaming.

### Social et administration

- Profils publics, amis/demandes d'amitié, comparaison de collections, fil d'activité, notifications.
- Administration sécurisée côté serveur : gestion des univers, personnages, cartes, boosters, événements, comptes ; consultation des statistiques et transactions ; réglages du catalogue.
- Toutes les routes admin vérifient le rôle côté serveur, jamais côté client.

### Expérience visuelle

- Interface sombre premium avec accents or/violet/bleu, typographies Cormorant Garamond + Space Grotesk + JetBrains Mono.
- Navigation PC (barre latérale) et mobile (barre inférieure), pages responsive.
- Cartes holographiques, transitions, halos, particules, animations de récompense.
- Bande originale synthétisée en WebAudio (nappes, basse, cloches) : aucune ambiance téléchargée, l’intensité suit l’écran (accueil, boosters, révélations).
- Cinématique d’introduction au premier passage, cartes-titres plein écran pour les révélations Mythic et plus, transitions de page et fond animé.
- Illustrations procédurales uniques pour chaque carte et chaque personnage.
- Transitions de portail entre les pages, arrivée animée des cartes, halo animé sur les hautes raretés et cinématique plein écran quand un univers est complété.

### Performance

- Chaque page est chargée à la demande : le shell reste petit et three.js n’arrive que sur les écrans qui dessinent un booster ou une carte.
- Le rendu 3D s’arrête quand l’élément sort de l’écran ou quand l’onglet est masqué ; les animations d’ambiance sont allégées sur téléphone.
- Le serveur compresse en gzip le HTML, le CSS, le JS et le JSON (environ 70 % de moins), et les fichiers hachés du build sont mis en cache un an.

## Architecture

```text
server/
  index.ts              API Express, statique du build, fallback SPA
  db.ts                 schéma SQLite, helpers, transactions
  auth.ts               scrypt, sessions, middlewares, rate limit
  catalog.ts            génération des cartes, raretés, valeurs, palettes
  economy.ts            XP, monnaies, missions, succès, complétion
  seed.ts               seed complet (univers, personnages, cartes, comptes, marché)
  queries.ts            requêtes partagées et mapping des cartes
  data/                 catalogue factuel (anime, manga, jeux) + types
  routes/               auth, catalog, collection, economy, booster, market, social, admin

shared/
  types.ts              contrats TypeScript partagés
  config.ts             raretés, variantes, XP, helpers de formatage

src/
  App.tsx, main.tsx     routes et bootstrap
  store.tsx             session, monnaie, notifications, recherche, sons
  lib/                  API cliente, générateur d'illustrations SVG, audio, formatage
  components/           Layout, UI, CardTile, Card3D, BoosterPack, PackReveal, SellModal
  pages/                19 pages (dashboard, catalogue, collection, boosters, marché, etc.)
  styles.css            design system complet

public/
  art/                  5 illustrations originales (héros + boosters)
  favicon.svg
```

## Modèle de données et extensibilité

Les entités principales sont reliées en base : `works` → `characters` → `cards` → `user_cards`, avec `users`, `sessions`, `boosters`, `events`, `listings`, `bids`, `offers`, `trades`, `transactions`, `missions`, `achievements` et `notifications`.

- Ajouter un univers ou un personnage via l'administration crée les relations nécessaires.
- Chaque personnage donne **une seule carte**. La rareté découle de sa popularité éditoriale (Common pour un PNJ mineur, Secret pour une icône), et la finition (Standard, Holo, Full Art, Gold, Rainbow, Special, Animated) découle de la rareté. Aucune variante supplémentaire n'est générée.
- Chaque univers donne aussi un key visual unique. Ajouter des personnages dans `server/data/` ne demande aucune modification du frontend.
- Le catalogue de départ est factuel : noms d'œuvres, personnages, formes et descriptions issus de sources publiques ; aucune donnée n'est inventée pour gonfler artificiellement les compteurs.
- Au démarrage, `syncCatalog()` ajoute uniquement les œuvres absentes de la base. Il ne supprime ni les comptes ni les collections existantes, et ne duplique pas les cartes déjà présentes.
- Les probabilités et les prix sont stockés en base et modifiables côté admin.

## Illustrations et droits

- Les cartes affichent une **image réelle du personnage ou de l'œuvre** quand elle existe. Les portraits et couvertures viennent d'**AniList** (anime et manga), de **Wikipédia**, de **Fandom** (dont Hunterpedia et One Piece Wiki ES), d'**Inkipedia** et de **MyAnimeList**. Les URL sont stockées dans `server/image-manifest.json.gz.b64` (JSON compressé ; le script écrit aussi une version lisible en local).
- Le serveur récupère les images à la demande via `/api/image` et les met en cache dans `data/image-cache`. Le navigateur ne contacte pas directement les sites sources.
- Si une image manque ou ne charge pas, la carte garde l'**illustration SVG originale** générée procéduralement. Le rendu ne casse donc jamais.
- Les 5 visuels de boosters et de héros dans `public/art/` sont des créations originales générées pour ce projet.
- Les images, noms d'œuvres, personnages et marques appartiennent à leurs détenteurs respectifs. COLLECTOR est un projet de démonstration indépendant, **sans affiliation** avec ces ayants droit. Les images sont affichées pour identifier les personnages.
- Pour un usage commercial, il faut obtenir une licence auprès des ayants droit. Remplacez au besoin le manifeste par vos propres fichiers sous licence.

## Sécurité et intégrité

- Mots de passe hachés avec `scrypt` et sel unique ; comparaison à temps constant.
- Sessions stockées en base, cookie `httpOnly`, `SameSite=Lax`, expiration et révocation.
- Aucune confiance accordée au client pour les monnaies, les probabilités, les raretés ou les transactions.
- Tirages, achats, ventes, enchères, offres, échanges, récompenses et claim de missions s'exécutent dans des transactions serveur atomiques.
- Contrôles d'appartenance des cartes, verrous de statut d'annonce et vérification des soldes avant débit.
- Rate limiting sur l'API, en-têtes de sécurité, validation Zod, erreurs serveur génériques.
- Routes admin protégées par un middleware de rôle.

En production : servez l'application derrière HTTPS, utilisez un secret de session fort, définissez `ADMIN_PASSWORD`, sauvegardez la base SQLite et adaptez le rate limiting à votre hébergement.

## Vérifications

- `npm run typecheck` : client et serveur sans erreur.
- `npm run build` : build de production réussi, avec une page par fichier (environ 250 kB de JS au premier écran contre 950 kB avant le découpage).
- `npm run build:static` : export des 6 639 cartes, 6 493 personnages et 146 univers, puis build statique réussi.
- API vérifiée : `/api/health`, seed, auth, catalogue, boosters, collection, marché, missions, événements, classements, administration.
- Parcours navigateur vérifiés manuellement : connexion, dashboard, collection, fiche carte avec 3D, boutique, ouverture de booster et révélation, achat sur le marché.
- Les captures et scripts de prévisualisation temporaires ne sont pas versionnés.

Il n'existe pas de suite de tests automatisés : les vérifications ci-dessus sont manuelles et ciblées. Les scénarios les plus sensibles (enchères, offres, échanges, claims de missions/succès, actions admin) s'appuient sur les mêmes primitives transactionnelles et doivent être re-testés après toute modification.

## Limites connues

- La carte de démonstration est fournie par le seed : les annonces, ventes et notifications initiales proviennent des comptes de démonstration, pas d'utilisateurs réels.
- Les images externes couvrent les personnages trouvés sur AniList et Wikipédia. Les autres gardent l'illustration générative. Ce ne sont pas des fichiers achetés ou sous licence ; pour un usage commercial, remplacez-les par des visuels autorisés.
- La monnaie n'a aucune valeur réelle.
- Le seed et l'administration sont pensés pour un déploiement mono-instance SQLite. Pour un trafic important, prévoir un vrai service de base de données, un stockage d'images et une politique de sauvegarde.
