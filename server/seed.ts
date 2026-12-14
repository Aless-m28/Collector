import { all, db, get, initSchema, now, run, tx } from './db';
import { SEED_WORKS } from './data';
import { cardsForCharacter, cardsForWork, glyphFor, paletteFor, slugify, valueFor } from './catalog';
import { hashPassword } from './auth';
import { applyImageManifest } from './images';
import { levelFromXp } from '../shared/config';
import type { Rarity, Variant, WorkKind } from '../shared/types';

interface BoosterDef {
  slug: string;
  name: string;
  category: string;
  description: string;
  priceCoins: number;
  priceGems: number;
  cardsPerPack: number;
  odds: Record<string, number>;
  art: string;
  featuredSlug?: string;
  eventSlug?: string;
  sort: number;
  /** Opens offered without cost, once per day, when above 0. */
  freePerDay?: number;
  /** Minutes between two free opens. Takes priority over the daily limit. */
  freeCooldownMin?: number;
}

const BASE_ODDS: Record<string, number> = {
  common: 4200, uncommon: 2600, rare: 1600, epic: 780, legendary: 380, mythic: 140, ancient: 45, divine: 14, secret: 4,
};

const CHARACTER_ODDS: Record<string, number> = {
  common: 2900, uncommon: 2400, rare: 1900, epic: 1150, legendary: 650, mythic: 300, ancient: 110, divine: 35, secret: 10,
};

const MULTIVERSE_ODDS: Record<string, number> = {
  common: 3300, uncommon: 2700, rare: 1800, epic: 950, legendary: 500, mythic: 220, ancient: 80, divine: 25, secret: 8,
};

const PREMIUM_ODDS: Record<string, number> = {
  common: 0, uncommon: 0, rare: 2600, epic: 3000, legendary: 1900, mythic: 900, ancient: 380, divine: 120, secret: 35,
};

const EVENT_ODDS: Record<string, number> = {
  common: 2400, uncommon: 2600, rare: 2100, epic: 1400, legendary: 700, mythic: 300, ancient: 110, divine: 40, secret: 12,
};

const BOOSTERS: BoosterDef[] = [
  { slug: 'sceau-aube', name: "Sceau de l'Aube", category: 'free', description: "Cinq cartes offertes, sans dépenser un seul coin. Un sceau gratuit toutes les 10 minutes, jusqu’à 10 en réserve.", priceCoins: 0, priceGems: 0, cardsPerPack: 5, odds: BASE_ODDS, art: 'multiverse', sort: 0, freePerDay: 1, freeCooldownMin: 10 },
  { slug: 'anime-sceau', name: 'Sceau Anime', category: 'anime', description: "L'essence des grands anime, scellée dans cinq cartes. Une porte vers les mondes animés.", priceCoins: 450, priceGems: 12, cardsPerPack: 5, odds: BASE_ODDS, art: 'anime', sort: 1 },
  { slug: 'manga-encre', name: 'Encre & Légende', category: 'manga', description: 'Le trait noir et l’or du manga. Chaque page cache une relique.', priceCoins: 420, priceGems: 12, cardsPerPack: 5, odds: BASE_ODDS, art: 'manga', sort: 2 },
  { slug: 'nexus-gaming', name: 'Nexus Gaming', category: 'gaming', description: 'Des mondes jouables aux réalités infinies. Le pack des univers vidéoludiques.', priceCoins: 480, priceGems: 12, cardsPerPack: 5, odds: BASE_ODDS, art: 'gaming', sort: 3 },
  { slug: 'portraits-multivers', name: 'Portraits du Multivers', category: 'characters', description: 'Uniquement des personnages. Les visages qui font basculer les mondes.', priceCoins: 550, priceGems: 15, cardsPerPack: 5, odds: CHARACTER_ODDS, art: 'character', sort: 4 },
  { slug: 'multivers-eclate', name: 'Multivers Éclaté', category: 'multiverse', description: 'Toutes les dimensions dans un seul sceau. Six cartes, toutes les catégories.', priceCoins: 800, priceGems: 20, cardsPerPack: 6, odds: MULTIVERSE_ODDS, art: 'multiverse', sort: 5 },
  { slug: 'relique-du-vide', name: 'Relique du Vide', category: 'premium', description: 'Sept cartes, aucune commune. Le booster des collectionneurs exigeants.', priceCoins: 0, priceGems: 55, cardsPerPack: 7, odds: PREMIUM_ODDS, art: 'void', sort: 6 },
  { slug: 'eclipse', name: 'Sceau Éclipse', category: 'event', description: "Le booster limité de l'Éclipse du Multivers. Cartes exclusives à série numérotée.", priceCoins: 550, priceGems: 16, cardsPerPack: 5, odds: EVENT_ODDS, art: 'eclipse', eventSlug: 'eclipse-du-multivers', sort: 7 },
  { slug: 'neo-tokyo', name: 'Sceau Néo-Tokyo', category: 'event', description: 'Le booster de l’événement Néon de Néo-Tokyo. Univers cyber et néons.', priceCoins: 500, priceGems: 15, cardsPerPack: 5, odds: EVENT_ODDS, art: 'neon', eventSlug: 'neon-neo-tokyo', sort: 8 },
  { slug: 'lames-crepuscule', name: 'Sceau des Lames', category: 'event', description: 'Le booster de l’événement Lames du Crépuscule. Duel et honneur.', priceCoins: 500, priceGems: 15, cardsPerPack: 5, odds: EVENT_ODDS, art: 'blades', eventSlug: 'lames-du-crepuscule', sort: 9 },
];

const MISSIONS: {
  code: string; title: string; description: string; scope: 'daily' | 'weekly' | 'monthly'; metric: string;
  target: number; coins: number; gems: number; xp: number; difficulty: number; sort: number;
}[] = [
  // Quotidiennes : faciles, récompenses modestes.
  { code: 'd_login', title: 'Rituel quotidien', description: 'Récupérer la récompense journalière.', scope: 'daily', metric: 'daily_claim', target: 1, coins: 120, gems: 0, xp: 20, difficulty: 1, sort: 1 },
  { code: 'd_packs', title: 'Trois sceaux', description: 'Ouvrir 3 boosters.', scope: 'daily', metric: 'open_pack', target: 3, coins: 180, gems: 0, xp: 30, difficulty: 2, sort: 2 },
  { code: 'd_free', title: 'Sceau de l’aube', description: 'Ouvrir un sceau gratuit.', scope: 'daily', metric: 'free_pack', target: 1, coins: 80, gems: 0, xp: 15, difficulty: 1, sort: 3 },
  { code: 'd_epic', title: 'Éclat rare', description: 'Obtenir une carte Epic ou supérieure.', scope: 'daily', metric: 'epic_pull', target: 1, coins: 150, gems: 5, xp: 35, difficulty: 2, sort: 4 },
  { code: 'd_buy', title: 'Marché vivant', description: 'Acheter une carte sur le marché.', scope: 'daily', metric: 'market_buy', target: 1, coins: 220, gems: 0, xp: 30, difficulty: 2, sort: 5 },
  { code: 'd_list', title: 'Offre au monde', description: 'Mettre une carte en vente.', scope: 'daily', metric: 'market_list', target: 1, coins: 120, gems: 2, xp: 20, difficulty: 1, sort: 6 },
  { code: 'd_explore', title: 'Explorateur', description: 'Consulter 5 fiches d’œuvres différentes.', scope: 'daily', metric: 'explore_work', target: 5, coins: 140, gems: 0, xp: 25, difficulty: 2, sort: 7 },
  { code: 'd_fav', title: 'Coup de cœur', description: 'Ajouter 3 cartes aux favoris.', scope: 'daily', metric: 'favorite', target: 3, coins: 100, gems: 0, xp: 15, difficulty: 1, sort: 8 },
  { code: 'd_event', title: 'Voix de l’événement', description: 'Ouvrir un booster d’événement.', scope: 'daily', metric: 'event_pack', target: 1, coins: 160, gems: 2, xp: 25, difficulty: 2, sort: 9 },
  // Hebdomadaires : plus longues, récompenses plus fortes.
  { code: 'w_packs', title: 'Ouverture hebdo', description: 'Ouvrir 20 boosters cette semaine.', scope: 'weekly', metric: 'open_pack', target: 20, coins: 900, gems: 15, xp: 180, difficulty: 3, sort: 10 },
  { code: 'w_new', title: 'Nouvelles pièces', description: 'Obtenir 10 nouvelles cartes uniques.', scope: 'weekly', metric: 'new_card', target: 10, coins: 700, gems: 10, xp: 140, difficulty: 2, sort: 11 },
  { code: 'w_sell', title: 'Courtier', description: 'Vendre 3 cartes sur le marché.', scope: 'weekly', metric: 'market_sell', target: 3, coins: 800, gems: 12, xp: 150, difficulty: 3, sort: 12 },
  { code: 'w_epic', title: 'Chasse aux éclats', description: 'Obtenir 5 cartes Epic ou supérieures.', scope: 'weekly', metric: 'epic_pull', target: 5, coins: 600, gems: 8, xp: 120, difficulty: 2, sort: 13 },
  { code: 'w_trade', title: 'Échange de mondes', description: 'Conclure un échange entre joueurs.', scope: 'weekly', metric: 'trade', target: 1, coins: 500, gems: 8, xp: 100, difficulty: 2, sort: 14 },
  { code: 'w_complete', title: 'Univers complet', description: 'Compléter une collection cette semaine.', scope: 'weekly', metric: 'complete_work', target: 1, coins: 1200, gems: 25, xp: 250, difficulty: 4, sort: 15 },
  { code: 'w_rebirth', title: 'Rebirth hebdomadaire', description: 'Dissoudre 40 cartes via le Rebirth.', scope: 'weekly', metric: 'rebirth_cards', target: 40, coins: 700, gems: 10, xp: 140, difficulty: 2, sort: 16 },
  { code: 'w_free', title: 'Aube régulière', description: 'Ouvrir 5 sceaux gratuits cette semaine.', scope: 'weekly', metric: 'free_pack', target: 5, coins: 500, gems: 8, xp: 100, difficulty: 2, sort: 17 },
  // Mensuelles : les plus dures, les meilleures récompenses.
  { code: 'm_free', title: 'Enfant de l’aube', description: 'Ouvrir 20 sceaux gratuits ce mois.', scope: 'monthly', metric: 'free_pack', target: 20, coins: 3000, gems: 40, xp: 600, difficulty: 2, sort: 18 },
  { code: 'm_packs', title: 'Moisson de sceaux', description: 'Ouvrir 80 boosters ce mois.', scope: 'monthly', metric: 'open_pack', target: 80, coins: 6500, gems: 90, xp: 1400, difficulty: 4, sort: 19 },
  { code: 'm_unique', title: 'Cent nouvelles lames', description: 'Obtenir 60 nouvelles cartes uniques ce mois.', scope: 'monthly', metric: 'new_card', target: 60, coins: 5200, gems: 70, xp: 1100, difficulty: 4, sort: 20 },
  { code: 'm_epic', title: 'Chasse aux éclats', description: 'Obtenir 30 cartes Epic ou supérieures ce mois.', scope: 'monthly', metric: 'epic_pull', target: 30, coins: 4500, gems: 60, xp: 950, difficulty: 3, sort: 21 },
  { code: 'm_complete', title: 'Cartographe du mois', description: 'Compléter 3 collections ce mois.', scope: 'monthly', metric: 'complete_work', target: 3, coins: 8000, gems: 120, xp: 1800, difficulty: 4, sort: 22 },
  { code: 'm_sell', title: 'Le grand marché', description: 'Vendre 15 cartes sur le marché ce mois.', scope: 'monthly', metric: 'market_sell', target: 15, coins: 5200, gems: 65, xp: 1000, difficulty: 3, sort: 23 },
  { code: 'm_rebirth', title: 'Le grand Rebirth', description: 'Dissoudre 150 cartes ce mois.', scope: 'monthly', metric: 'rebirth_cards', target: 150, coins: 4800, gems: 70, xp: 1000, difficulty: 3, sort: 24 },
];

const ACHIEVEMENTS: {
  code: string; title: string; description: string; metric: string; target: number;
  coins: number; gems: number; xp: number; hidden?: number; rarity?: Rarity; sort: number;
}[] = [
  { code: 'first_card', title: 'Première lumière', description: 'Obtenir ta première carte.', metric: 'unique_cards', target: 1, coins: 100, gems: 1, xp: 20, sort: 1 },
  { code: 'cards_25', title: 'Apprenti', description: 'Posséder 25 cartes uniques.', metric: 'unique_cards', target: 25, coins: 250, gems: 3, xp: 60, sort: 2 },
  { code: 'cards_100', title: 'Conservateur', description: 'Posséder 100 cartes uniques.', metric: 'unique_cards', target: 100, coins: 800, gems: 10, xp: 200, rarity: 'epic', sort: 3 },
  { code: 'cards_300', title: 'Archiviste', description: 'Posséder 300 cartes uniques.', metric: 'unique_cards', target: 300, coins: 2500, gems: 30, xp: 500, rarity: 'legendary', sort: 4 },
  { code: 'cards_750', title: 'Gardien du Multivers', description: 'Posséder 750 cartes uniques.', metric: 'unique_cards', target: 750, coins: 8000, gems: 80, xp: 1200, rarity: 'divine', sort: 5 },
  { code: 'works_5', title: 'Voyageur', description: 'Posséder des cartes de 5 univers.', metric: 'unique_works', target: 5, coins: 300, gems: 3, xp: 80, sort: 6 },
  { code: 'works_15', title: 'Cartographe', description: 'Posséder des cartes de 15 univers.', metric: 'unique_works', target: 15, coins: 1200, gems: 15, xp: 250, rarity: 'epic', sort: 7 },
  { code: 'works_35', title: 'Explorateur d’univers', description: 'Posséder des cartes de 35 univers.', metric: 'unique_works', target: 35, coins: 3500, gems: 40, xp: 600, rarity: 'legendary', sort: 8 },
  { code: 'mythic_1', title: 'Écho mythique', description: 'Obtenir une carte Mythic ou supérieure.', metric: 'mythic_count', target: 1, coins: 600, gems: 8, xp: 150, rarity: 'mythic', sort: 9 },
  { code: 'divine_1', title: 'Témoin du divin', description: 'Obtenir une carte Divine ou Secret.', metric: 'divine_count', target: 1, coins: 3000, gems: 40, xp: 600, rarity: 'divine', sort: 10 },
  { code: 'secret_1', title: 'Gardien du secret', description: 'Obtenir une carte Secret.', metric: 'secret_count', target: 1, coins: 12000, gems: 120, xp: 1500, hidden: 1, rarity: 'secret', sort: 11 },
  { code: 'level_10', title: 'Collectionneur aguerri', description: 'Atteindre le niveau 10.', metric: 'level', target: 10, coins: 500, gems: 5, xp: 0, sort: 12 },
  { code: 'level_25', title: 'Vétéran du multivers', description: 'Atteindre le niveau 25.', metric: 'level', target: 25, coins: 2000, gems: 25, xp: 0, rarity: 'epic', sort: 13 },
  { code: 'value_10k', title: 'Petite fortune', description: 'Collection d’une valeur de 10 000 coins.', metric: 'total_value', target: 10000, coins: 400, gems: 5, xp: 100, sort: 14 },
  { code: 'value_100k', title: 'Fortune dorée', description: 'Collection d’une valeur de 100 000 coins.', metric: 'total_value', target: 100000, coins: 3000, gems: 30, xp: 400, rarity: 'legendary', sort: 15 },
  { code: 'value_1m', title: 'Trésor du multivers', description: 'Collection d’une valeur de 1 000 000 coins.', metric: 'total_value', target: 1000000, coins: 25000, gems: 250, xp: 2500, rarity: 'divine', sort: 16 },
  { code: 'packs_10', title: 'Rituel', description: 'Ouvrir 10 boosters.', metric: 'packs_opened', target: 10, coins: 300, gems: 4, xp: 80, sort: 17 },
  { code: 'packs_100', title: 'Maître des sceaux', description: 'Ouvrir 100 boosters.', metric: 'packs_opened', target: 100, coins: 1500, gems: 20, xp: 300, rarity: 'epic', sort: 18 },
  { code: 'packs_500', title: 'Briseur de sceaux', description: 'Ouvrir 500 boosters.', metric: 'packs_opened', target: 500, coins: 6000, gems: 60, xp: 900, rarity: 'legendary', sort: 19 },
  { code: 'sale_1', title: 'Première vente', description: 'Vendre une carte sur le marché.', metric: 'market_sales', target: 1, coins: 200, gems: 2, xp: 50, sort: 20 },
  { code: 'sale_10', title: 'Marchand', description: 'Vendre 10 cartes.', metric: 'market_sales', target: 10, coins: 800, gems: 10, xp: 200, sort: 21 },
  { code: 'sale_volume', title: 'Flux d’or', description: 'Vendre pour 50 000 coins au total.', metric: 'market_volume', target: 50000, coins: 3000, gems: 25, xp: 400, rarity: 'legendary', sort: 22 },
  { code: 'buy_1', title: 'Négociateur', description: 'Acheter une carte sur le marché.', metric: 'market_purchases', target: 1, coins: 200, gems: 2, xp: 50, sort: 23 },
  { code: 'complete_1', title: 'Premier univers', description: 'Compléter une collection.', metric: 'works_completed', target: 1, coins: 800, gems: 10, xp: 200, rarity: 'epic', sort: 24 },
  { code: 'complete_5', title: 'Demi-dieu de la collection', description: 'Compléter 5 collections.', metric: 'works_completed', target: 5, coins: 4000, gems: 50, xp: 800, rarity: 'divine', sort: 25 },
  { code: 'complete_15', title: 'Multivers accompli', description: 'Compléter 15 collections.', metric: 'works_completed', target: 15, coins: 15000, gems: 150, xp: 2000, rarity: 'secret', sort: 26 },
  { code: 'friends_1', title: 'Premier lien', description: 'Ajouter un ami.', metric: 'friends', target: 1, coins: 150, gems: 1, xp: 30, sort: 27 },
  { code: 'friends_5', title: 'Cercle de collectionneurs', description: 'Avoir 5 amis.', metric: 'friends', target: 5, coins: 600, gems: 6, xp: 120, sort: 28 },
  { code: 'streak_7', title: 'Semaine parfaite', description: 'Atteindre une série de 7 jours.', metric: 'daily_streak', target: 7, coins: 500, gems: 8, xp: 120, sort: 29 },
  { code: 'streak_30', title: 'Dévotion', description: 'Atteindre une série de 30 jours.', metric: 'daily_streak', target: 30, coins: 3000, gems: 40, xp: 500, rarity: 'mythic', sort: 30 },
  { code: 'bids_10', title: 'Enchérisseur', description: 'Placer 10 enchères.', metric: 'bids_placed', target: 10, coins: 500, gems: 6, xp: 100, sort: 31 },
  { code: 'offers_10', title: 'Fin négociateur', description: 'Proposer 10 offres.', metric: 'offers_made', target: 10, coins: 500, gems: 6, xp: 100, sort: 32 },
  { code: 'free_1', title: 'Cadeau du jour', description: 'Ouvrir ton premier sceau gratuit.', metric: 'free_packs', target: 1, coins: 120, gems: 1, xp: 25, sort: 33 },
  { code: 'free_7', title: 'Aube fidèle', description: 'Ouvrir 7 sceaux gratuits.', metric: 'free_packs', target: 7, coins: 600, gems: 8, xp: 120, rarity: 'rare', sort: 34 },
  { code: 'free_30', title: 'Enfant du soleil', description: 'Ouvrir 30 sceaux gratuits.', metric: 'free_packs', target: 30, coins: 3000, gems: 35, xp: 400, rarity: 'epic', sort: 35 },
  { code: 'rebirth_1', title: 'Premier Rebirth', description: 'Dissoudre 20 cartes via le Rebirth.', metric: 'cards_reborn', target: 20, coins: 400, gems: 4, xp: 80, sort: 36 },
  { code: 'rebirth_100', title: 'Le Rebirth', description: 'Dissoudre 100 cartes via le Rebirth.', metric: 'cards_reborn', target: 100, coins: 1200, gems: 14, xp: 200, rarity: 'rare', sort: 37 },
  { code: 'rebirth_1000', title: 'Cendre et or', description: 'Dissoudre 1 000 cartes via le Rebirth.', metric: 'cards_reborn', target: 1000, coins: 6000, gems: 60, xp: 800, rarity: 'legendary', sort: 38 },
  { code: 'legendary_10', title: 'Or vivant', description: 'Posséder 10 cartes Légendaire ou supérieures.', metric: 'legendary_count', target: 10, coins: 1500, gems: 18, xp: 250, rarity: 'legendary', sort: 39 },
  { code: 'legendary_50', title: 'Collection d’or', description: 'Posséder 50 cartes Légendaire ou supérieures.', metric: 'legendary_count', target: 50, coins: 6000, gems: 70, xp: 900, rarity: 'mythic', sort: 40 },
  { code: 'missions_1', title: 'Premier contrat', description: 'Réclamer ta première mission.', metric: 'missions_claimed', target: 1, coins: 100, gems: 1, xp: 20, sort: 41 },
  { code: 'missions_50', title: 'Chasseur de quêtes', description: 'Réclamer 50 missions.', metric: 'missions_claimed', target: 50, coins: 1500, gems: 18, xp: 300, rarity: 'epic', sort: 42 },
  { code: 'missions_250', title: 'Légende des quêtes', description: 'Réclamer 250 missions.', metric: 'missions_claimed', target: 250, coins: 8000, gems: 90, xp: 1200, rarity: 'divine', sort: 43 },
  { code: 'monthly_1', title: 'Cycle lunaire', description: 'Accomplir une quête mensuelle.', metric: 'monthly_claimed', target: 1, coins: 1000, gems: 12, xp: 200, rarity: 'epic', sort: 44 },
  { code: 'monthly_6', title: 'Maître des cycles', description: 'Accomplir 6 quêtes mensuelles.', metric: 'monthly_claimed', target: 6, coins: 3000, gems: 35, xp: 500, rarity: 'legendary', sort: 45 },
];

const DEMO_USERS = [
  { username: 'Aether', avatar: '◈', color: '#d4af37', level: 18, title: 'Gardien du Seuil', bio: 'Collectionneuse de reliques divine. Toujours ouverte aux échanges.', banner: 'aurora' },
  { username: 'Kitsune', avatar: '狐', color: '#ff7a45', level: 14, title: 'Renard des Brumes', bio: 'Anime & manga avant tout. Chasseuse de Secret.', banner: 'ember' },
  { username: 'Nyx', avatar: '☾', color: '#a678ff', level: 21, title: 'Marcheuse Nocturne', bio: 'Le marché ne dort jamais. Ni moi.', banner: 'void' },
  { username: 'Orion', avatar: '✦', color: '#4fa8ff', level: 11, title: 'Chasseur Céleste', bio: 'Univers gaming. Complétionniste lent mais sûr.', banner: 'nebula' },
  { username: 'Sable', avatar: '砂', color: '#5ff0d0', level: 8, title: 'Veilleur des Sables', bio: 'Nouveau dans le multivers. J’apprends vite.', banner: 'dune' },
  { username: 'Mira', avatar: '◇', color: '#ff5ea8', level: 16, title: 'Éclat de Cristal', bio: 'Full Art et Rainbow uniquement. Le reste est décor.', banner: 'prism' },
];

function seedRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function pick<T>(arr: T[], rand: () => number): T {
  return arr[Math.floor(rand() * arr.length)];
}

function issueCard(userId: number, cardId: number, source: string, obtainedAt: string, rand: () => number): number {
  const card = get<{ serial_max: number | null }>('SELECT serial_max FROM cards WHERE id = ?', cardId);
  let serial: number | null = null;
  if (card?.serial_max) {
    const counter = get<{ issued: number }>('SELECT issued FROM serial_counters WHERE card_id = ?', cardId);
    const issued = counter?.issued ?? 0;
    if (issued >= card.serial_max) return 0;
    serial = issued + 1;
    if (counter) run('UPDATE serial_counters SET issued = issued + 1 WHERE card_id = ?', cardId);
    else run('INSERT INTO serial_counters (card_id, issued) VALUES (?, 1)', cardId);
  }
  const result = run(
    'INSERT INTO user_cards (user_id, card_id, serial, obtained_at, source) VALUES (?,?,?,?,?)',
    userId, cardId, serial, obtainedAt, source,
  );
  return result.lastId;
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86400000).toISOString();
}

function resolveSeedWorks(): { work: (typeof SEED_WORKS)[number]; slug: string }[] {
  const used = new Set<string>();
  return SEED_WORKS.map((work) => {
    let slug = work.slug;
    if (used.has(slug)) {
      slug = `${work.slug}-${work.kind}`;
      let suffix = 2;
      while (used.has(slug)) slug = `${work.slug}-${work.kind}-${suffix++}`;
    }
    used.add(slug);
    return { work, slug };
  });
}

function insertSeedWork(work: (typeof SEED_WORKS)[number], workSlug: string, createdAt: string): number {
  const workData = { ...work, slug: workSlug };
  const palette = paletteFor(work.slug, work.palette);
  const workId = run(
    `INSERT INTO works (slug, name, kind, franchise, description, year, genre, popularity,
      palette_primary, palette_secondary, palette_accent, glyph, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    workSlug, work.name, work.kind, work.franchise ?? null, work.description, work.year ?? null,
    work.genre, work.popularity, palette.primary, palette.secondary, palette.accent,
    glyphFor(work.name, work.glyph), createdAt,
  ).lastId;

  let cardCount = 0;
  work.characters.forEach((character, index) => {
    const characterPalette = paletteFor(workData.slug + character.name, work.palette && index % 3 === 0 ? work.palette : undefined);
    const characterId = run(
      `INSERT INTO characters (slug, name, work_id, role, description, popularity,
        palette_primary, palette_secondary, palette_accent, glyph, sort_order, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      slugify(`${workData.slug}-${character.name}`), character.name, workId, character.role,
      character.description, character.popularity, characterPalette.primary, characterPalette.secondary,
      characterPalette.accent, glyphFor(character.name), index, createdAt,
    ).lastId;

    for (const generated of cardsForCharacter(workData, character)) {
      run(
        `INSERT INTO cards (work_id, character_id, name, description, rarity, variant, edition, serial_max,
          base_value, value, art_seed, template, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        workId, characterId, generated.name, generated.description, generated.rarity, generated.variant,
        generated.edition, generated.serialMax, generated.baseValue, generated.value, generated.artSeed,
        generated.template, createdAt,
      );
      cardCount += 1;
    }
  });

  for (const generated of cardsForWork(workData)) {
    run(
      `INSERT INTO cards (work_id, character_id, name, description, rarity, variant, edition, serial_max,
        base_value, value, art_seed, template, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      workId, null, generated.name, generated.description, generated.rarity, generated.variant,
      generated.edition, generated.serialMax, generated.baseValue, generated.value, generated.artSeed,
      generated.template, createdAt,
    );
    cardCount += 1;
  }

  return cardCount;
}

function insertBooster(booster: BoosterDef, featuredId: number | null, eventId: number | null): void {
  run(
    `INSERT INTO boosters (slug, name, category, description, price_coins, price_gems, cards_per_pack,
      odds_json, art, active, limited_until, featured_work_id, event_id, sort_order, free_per_day, free_cooldown_min)
     VALUES (?,?,?,?,?,?,?,?,?,1,?,?,?,?,?,?)`,
    booster.slug, booster.name, booster.category, booster.description, booster.priceCoins, booster.priceGems,
    booster.cardsPerPack, JSON.stringify(booster.odds), booster.art,
    eventId ? new Date(Date.now() + 14 * 86400000).toISOString() : null,
    featuredId, eventId, booster.sort, booster.freePerDay ?? 0, booster.freeCooldownMin ?? 0,
  );
}

/**
 * Keep missions, achievements and boosters in step with the code, also on a database created earlier.
 * Existing rows are updated by code, missing rows are added. Player progress is kept.
 */
export function syncProgression(): void {
  initSchema();
  tx(() => {
    for (const mission of MISSIONS) {
      const existing = get<{ id: number }>('SELECT id FROM missions WHERE code = ?', mission.code);
      if (existing) {
        run(
          `UPDATE missions SET title = ?, description = ?, scope = ?, metric = ?, target = ?, reward_coins = ?,
            reward_gems = ?, reward_xp = ?, difficulty = ?, active = 1, sort_order = ? WHERE id = ?`,
          mission.title, mission.description, mission.scope, mission.metric, mission.target,
          mission.coins, mission.gems, mission.xp, mission.difficulty, mission.sort, existing.id,
        );
      } else {
        run(
          `INSERT INTO missions (code, title, description, scope, metric, target, reward_coins, reward_gems, reward_xp, difficulty, active, sort_order)
           VALUES (?,?,?,?,?,?,?,?,?,?,1,?)`,
          mission.code, mission.title, mission.description, mission.scope, mission.metric, mission.target,
          mission.coins, mission.gems, mission.xp, mission.difficulty, mission.sort,
        );
      }
    }
    for (const achievement of ACHIEVEMENTS) {
      const existing = get<{ id: number }>('SELECT id FROM achievements WHERE code = ?', achievement.code);
      if (existing) {
        run(
          `UPDATE achievements SET title = ?, description = ?, metric = ?, target = ?, reward_coins = ?,
            reward_gems = ?, reward_xp = ?, hidden = ?, rarity = ?, sort_order = ? WHERE id = ?`,
          achievement.title, achievement.description, achievement.metric, achievement.target,
          achievement.coins, achievement.gems, achievement.xp, achievement.hidden ?? 0,
          achievement.rarity ?? 'rare', achievement.sort, existing.id,
        );
      } else {
        run(
          `INSERT INTO achievements (code, title, description, metric, target, reward_coins, reward_gems, reward_xp, hidden, rarity, sort_order)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          achievement.code, achievement.title, achievement.description, achievement.metric, achievement.target,
          achievement.coins, achievement.gems, achievement.xp, achievement.hidden ?? 0,
          achievement.rarity ?? 'rare', achievement.sort,
        );
      }
    }
    for (const booster of BOOSTERS) {
      const existing = get<{ id: number }>('SELECT id FROM boosters WHERE slug = ?', booster.slug);
      if (existing) {
        run(
          'UPDATE boosters SET description = ?, free_per_day = ?, free_cooldown_min = ? WHERE id = ?',
          booster.description, booster.freePerDay ?? 0, booster.freeCooldownMin ?? 0, existing.id,
        );
        continue;
      }
      const eventId = booster.eventSlug
        ? get<{ id: number }>('SELECT id FROM events WHERE slug = ?', booster.eventSlug)?.id ?? null
        : null;
      const featuredId = booster.featuredSlug
        ? get<{ id: number }>('SELECT id FROM works WHERE slug = ?', booster.featuredSlug)?.id ?? null
        : null;
      insertBooster(booster, featuredId, eventId);
    }
  });
}

/** Add catalogue entries that do not exist yet, without touching accounts or collections. */
export function syncCatalog(): { worksAdded: number; cardsAdded: number } {
  initSchema();
  const createdAt = now();
  let worksAdded = 0;
  let cardsAdded = 0;
  tx(() => {
    for (const entry of resolveSeedWorks()) {
      const exists = get('SELECT 1 AS x FROM works WHERE slug = ?', entry.slug);
      if (exists) continue;
      cardsAdded += insertSeedWork(entry.work, entry.slug, createdAt);
      worksAdded += 1;
    }
  });
  applyImageManifest();
  return { worksAdded, cardsAdded };
}

export function seedDatabase(force = false): void {
  initSchema();
  const workCount = get<{ n: number }>('SELECT COUNT(*) AS n FROM works')?.n ?? 0;
  if (workCount > 0 && !force) return;
  if (force) {
    for (const table of [
      'event_progress', 'work_completions', 'work_views', 'watchlist', 'bids', 'offers', 'market_listings',
      'price_history', 'transactions', 'trades', 'offers', 'mission_refs', 'user_missions', 'user_achievements',
      'free_claims', 'free_banks', 'rebirths', 'notifications', 'activity', 'friends', 'sessions', 'booster_opens', 'pity', 'user_cards',
      'serial_counters', 'cards', 'characters', 'works', 'boosters', 'events', 'missions', 'achievements',
      'ledger', 'users',
    ]) {
      try { db.exec(`DELETE FROM ${table}`); } catch { /* table may not exist yet */ }
    }
  }

  tx(() => {
    const createdAt = now();
    for (const entry of resolveSeedWorks()) insertSeedWork(entry.work, entry.slug, createdAt);

    // ---- Events + exclusive cards ----
    const anime = all<{ id: number; slug: string; name: string; popularity: number; palette_primary: string; palette_secondary: string; palette_accent: string }>(
      "SELECT id, slug, name, popularity, palette_primary, palette_secondary, palette_accent FROM works WHERE kind = 'anime' ORDER BY popularity DESC LIMIT 8",
    );
    const games = all<any>("SELECT id, slug, name, popularity, palette_primary, palette_secondary, palette_accent FROM works WHERE kind = 'game' ORDER BY popularity DESC LIMIT 8");
    const allWorks = all<any>('SELECT id, slug, name, popularity, palette_primary, palette_secondary, palette_accent FROM works');

    const events = [
      {
        slug: 'eclipse-du-multivers', name: 'Éclipse du Multivers', banner: 'eclipse', theme: '#7c5cff',
        description: "Une éclipse traverse chaque dimension. Des cartes exclusives apparaissent, numérotées et éphémères. Ouvre les Sceaux Éclipse avant la fin du cycle.",
        works: [...allWorks].sort((a, b) => b.popularity - a.popularity).slice(0, 3),
        rewardTitle: 'Ombre Éclipsée', days: 14, objectives: [
          { id: 'open5', label: 'Ouvrir 5 Sceaux Éclipse', target: 5, rewardGems: 12 },
          { id: 'find8', label: 'Trouver 8 cartes Éclipse', target: 8, rewardGems: 20 },
          { id: 'epic2', label: 'Trouver 2 cartes Epic+ Éclipse', target: 2, rewardGems: 30 },
        ],
      },
      {
        slug: 'neon-neo-tokyo', name: 'Néon de Néo-Tokyo', banner: 'neon', theme: '#3aa0ff',
        description: "Les néons d'une mégalopole numérique percent la nuit. Un événement gaming dédié aux villes de demain et aux héros augmentés.",
        works: [...games].slice(0, 3),
        rewardTitle: 'Fantôme de Néo-Tokyo', days: 9, objectives: [
          { id: 'open5', label: 'Ouvrir 5 Sceaux Néo-Tokyo', target: 5, rewardGems: 12 },
          { id: 'find8', label: 'Trouver 8 cartes du Néon', target: 8, rewardGems: 20 },
          { id: 'epic2', label: 'Trouver 2 cartes Epic+ Néon', target: 2, rewardGems: 25 },
        ],
      },
      {
        slug: 'lames-du-crepuscule', name: 'Lames du Crépuscule', banner: 'blades', theme: '#ff7a45',
        description: "Quand le soleil tombe, les lames chantent. Un hommage aux duels, aux serments et aux héros d'anime.",
        works: [...anime].slice(0, 3),
        rewardTitle: 'Lame du Crépuscule', days: 11, objectives: [
          { id: 'open5', label: 'Ouvrir 5 Sceaux des Lames', target: 5, rewardGems: 12 },
          { id: 'find8', label: 'Trouver 8 cartes des Lames', target: 8, rewardGems: 20 },
          { id: 'epic2', label: 'Trouver 2 cartes Epic+ des Lames', target: 2, rewardGems: 25 },
        ],
      },
    ];

    const eventIds: Record<string, number> = {};
    const rarities: Rarity[] = ['rare', 'rare', 'epic', 'epic', 'epic', 'legendary', 'legendary', 'mythic', 'mythic', 'ancient', 'divine', 'secret'];
    const variants: Variant[] = ['limited', 'gold', 'limited', 'rainbow', 'special', 'limited', 'gold', 'rainbow', 'special', 'limited', 'rainbow', 'animated'];
    let rarityIndex = 0;

    for (const event of events) {
      const eventId = run(
        `INSERT INTO events (slug, name, description, starts_at, ends_at, banner, theme, reward_title, objectives_json, active)
         VALUES (?,?,?,?,?,?,?,?,?,1)`,
        event.slug, event.name, event.description, daysAgo(2), new Date(Date.now() + event.days * 86400000).toISOString(),
        event.banner, event.theme, event.rewardTitle, JSON.stringify(event.objectives),
      ).lastId;
      eventIds[event.slug] = eventId;
      for (const work of event.works) {
        const characters = all<any>('SELECT id, name, description, popularity FROM characters WHERE work_id = ? ORDER BY popularity DESC LIMIT 5', work.id);
        for (const character of characters) {
          const rarity = rarities[rarityIndex % rarities.length];
          const variant = variants[rarityIndex % variants.length];
          rarityIndex += 1;
          const artSeed = `event:${event.slug}:${work.slug}:${character.name}`;
          const value = valueFor(rarity, variant, character.popularity + 5, artSeed);
          run(
            `INSERT INTO cards (work_id, character_id, name, description, rarity, variant, edition, serial_max,
              base_value, value, art_seed, template, event_id, created_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            work.id, character.id, `${character.name} · ${event.name.split(' ')[0]}`, character.description,
            rarity, variant, `${event.name} — Édition limitée`, 150, value, value, artSeed, 'event', eventId, createdAt,
          );
        }
      }
    }

    // ---- Boosters ----
    for (const booster of BOOSTERS) {
      const featured = booster.slug === 'anime-sceau' ? anime[0]?.id : booster.slug === 'nexus-gaming' ? games[0]?.id : null;
      insertBooster(booster, featured ?? null, booster.eventSlug ? eventIds[booster.eventSlug] : null);
    }

    // ---- Missions ----
    for (const mission of MISSIONS) {
      run(
        `INSERT INTO missions (code, title, description, scope, metric, target, reward_coins, reward_gems, reward_xp, difficulty, active, sort_order)
         VALUES (?,?,?,?,?,?,?,?,?,?,1,?)`,
        mission.code, mission.title, mission.description, mission.scope, mission.metric, mission.target,
        mission.coins, mission.gems, mission.xp, mission.difficulty, mission.sort,
      );
    }

    // ---- Achievements ----
    for (const achievement of ACHIEVEMENTS) {
      run(
        `INSERT INTO achievements (code, title, description, metric, target, reward_coins, reward_gems, reward_xp, hidden, rarity, sort_order)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        achievement.code, achievement.title, achievement.description, achievement.metric, achievement.target,
        achievement.coins, achievement.gems, achievement.xp, achievement.hidden ?? 0, achievement.rarity ?? 'rare', achievement.sort,
      );
    }

    // ---- Accounts ----
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@collector.gg';
    const adminPassword = process.env.ADMIN_PASSWORD || 'Collector#2026';
    const admin = hashPassword(adminPassword);
    const adminId = run(
      `INSERT INTO users (username, email, password_hash, password_salt, avatar, avatar_color, banner, bio, title,
        coins, gems, xp, level, is_admin, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`,
      'Archiviste', adminEmail, admin.hash, admin.salt, '☩', '#d4af37', 'aurora',
      'Administrateur de COLLECTOR. Gardien du catalogue et du marché.', 'Archiviste du Multivers',
      50000, 800, 60000, levelFromXp(60000).level, daysAgo(120), now(),
    ).lastId;

    const userIds: number[] = [adminId];
    for (const demo of DEMO_USERS) {
      const creds = hashPassword('Collector#2026');
      const xp = Math.round(120 * Math.pow(demo.level, 2.35));
      const id = run(
        `INSERT INTO users (username, email, password_hash, password_salt, avatar, avatar_color, banner, bio, title,
          coins, gems, xp, level, is_admin, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?)`,
        demo.username, `${demo.username.toLowerCase()}@collector.gg`, creds.hash, creds.salt, demo.avatar,
        demo.color, demo.banner, demo.bio, demo.title,
        2000 + demo.level * 320, 40 + demo.level * 5, xp, levelFromXp(xp).level, daysAgo(60 + demo.level), now(),
      ).lastId;
      userIds.push(id);
      run("UPDATE users SET favorite_work_id = ? WHERE id = ?", pick(allWorks, Math.random).id, id);
    }

    // ---- Inventories ----
    const allCards = all<{ id: number; rarity: string; value: number; serial_max: number | null }>(
      'SELECT id, rarity, value, serial_max FROM cards',
    );
    const baseCards = allCards.filter((c) => !c.serial_max);
    const rand = seedRandom(20261211);

    const rarityBucket: Record<string, typeof allCards> = {};
    for (const card of allCards) (rarityBucket[card.rarity] ??= []).push(card);
    const commonPool = [...(rarityBucket.common ?? []), ...(rarityBucket.uncommon ?? []), ...(rarityBucket.rare ?? [])];

    for (const [index, userId] of userIds.entries()) {
      const isAdmin = index === 0;
      const count = isAdmin ? 160 : 45 + Math.floor(rand() * 60);
      const used = new Set<number>();
      for (let i = 0; i < count; i++) {
        const roll = rand();
        let pool = commonPool;
        if (roll > 0.965) pool = rarityBucket.secret ?? commonPool;
        else if (roll > 0.93) pool = rarityBucket.divine ?? commonPool;
        else if (roll > 0.86) pool = rarityBucket.ancient ?? commonPool;
        else if (roll > 0.75) pool = rarityBucket.mythic ?? commonPool;
        else if (roll > 0.6) pool = rarityBucket.legendary ?? commonPool;
        else if (roll > 0.42) pool = rarityBucket.epic ?? commonPool;
        const card = pick(pool, rand);
        if (!card || used.has(card.id)) continue;
        used.add(card.id);
        issueCard(userId, card.id, 'seed', daysAgo(Math.floor(rand() * 45)), rand);
      }
      // Guarantee a showcase + favorites.
      const owned = all<{ id: number }>('SELECT id FROM user_cards WHERE user_id = ? ORDER BY id DESC LIMIT 6', userId);
      if (owned.length) {
        run('UPDATE user_cards SET favorite = 1 WHERE id = ?', owned[0].id);
        run('UPDATE users SET showcase_json = ? WHERE id = ?', JSON.stringify(owned.slice(0, 3).map((o) => o.id)), userId);
      }
    }

    // ---- Historical sales (real card transfers between demo accounts) ----
    for (let i = 0; i < 14; i++) {
      const sellerId = pick(userIds, rand);
      const buyerId = pick(userIds.filter((id) => id !== sellerId), rand);
      const cardRow = get<any>(
        `SELECT uc.id AS user_card_id, uc.card_id, c.value FROM user_cards uc JOIN cards c ON c.id = uc.card_id
         WHERE uc.user_id = ? AND uc.favorite = 0 ORDER BY RANDOM() LIMIT 1`, sellerId,
      );
      if (!cardRow) continue;
      const price = Math.max(10, Math.round(cardRow.value * (0.85 + rand() * 0.4) / 5) * 5);
      const fee = Math.max(1, Math.round(price * 0.05));
      run('UPDATE user_cards SET user_id = ?, source = ? WHERE id = ?', buyerId, 'market', cardRow.user_card_id);
      run('UPDATE users SET coins = coins - ? WHERE id = ?', price, buyerId);
      run('UPDATE users SET coins = coins + ? WHERE id = ?', price - fee, sellerId);
      run(
        'INSERT INTO transactions (kind, buyer_id, seller_id, card_id, price, fee, created_at) VALUES (?,?,?,?,?,?,?)',
        'sale', buyerId, sellerId, cardRow.card_id, price, fee, daysAgo(rand() * 12),
      );
      run('INSERT INTO price_history (card_id, price, kind, created_at) VALUES (?,?,?,?)', cardRow.card_id, price, 'sale', daysAgo(rand() * 12));
    }

    // ---- Active listings ----
    const sellers = userIds.slice(1);
    let created = 0;
    for (const sellerId of sellers) {
      const cards = all<any>(
        `SELECT uc.id AS user_card_id, uc.card_id, c.value, c.name FROM user_cards uc JOIN cards c ON c.id = uc.card_id
         WHERE uc.user_id = ? AND uc.favorite = 0 LIMIT 8`, sellerId,
      );
      for (const row of cards.slice(0, 3)) {
        if (created >= 17) break;
        const price = Math.max(15, Math.round(row.value * (0.9 + rand() * 0.45) / 5) * 5);
        const isAuction = created % 6 === 0;
        run(
          `INSERT INTO market_listings (seller_id, user_card_id, kind, price, buyout, min_increment, highest_bid,
            highest_bidder_id, created_at, ends_at, status)
           VALUES (?,?,?,?,NULL,?,NULL,NULL,?,?, 'active')`,
          sellerId, row.user_card_id, isAuction ? 'auction' : 'fixed', price, Math.max(10, Math.round(price * 0.05)),
          daysAgo(rand() * 2), isAuction ? new Date(Date.now() + (4 + Math.floor(rand() * 40)) * 3600000).toISOString() : null,
        );
        created += 1;
      }
    }

    // ---- A pending offer on one fixed listing ----
    const firstFixed = get<any>("SELECT * FROM market_listings WHERE kind = 'fixed' AND status = 'active' LIMIT 1");
    if (firstFixed) {
      const buyerId = userIds.find((id) => id !== firstFixed.seller_id)!;
      const amount = Math.max(20, Math.round(firstFixed.price * 0.85));
      const balance = get<{ coins: number }>('SELECT coins FROM users WHERE id = ?', buyerId)?.coins ?? 0;
      if (balance > amount) {
        run('UPDATE users SET coins = coins - ? WHERE id = ?', amount, buyerId);
        run('INSERT INTO offers (listing_id, buyer_id, amount, status, created_at) VALUES (?,?,?,?,?)', firstFixed.id, buyerId, amount, 'pending', now());
      }
    }

    // ---- Friends, activity, event progress, achievements ----
    for (let i = 1; i < userIds.length; i++) {
      for (let j = i + 1; j < userIds.length; j++) {
        if ((i + j) % 3 !== 0) continue;
        const [a, b] = [userIds[i], userIds[j]];
        run('INSERT OR IGNORE INTO friends (requester_id, addressee_id, status, created_at) VALUES (?,?,?,?)', a, b, 'accepted', daysAgo(20));
      }
    }

    for (const [index, userId] of userIds.entries()) {
      if (index === 0) continue;
      for (const eventId of Object.values(eventIds)) {
        run(
          'INSERT OR IGNORE INTO event_progress (user_id, event_id, points, packs_opened, cards_found, claimed_json) VALUES (?,?,?,?,?,?)',
          userId, eventId, 10 + Math.floor(rand() * 120), Math.floor(rand() * 6), Math.floor(rand() * 10), '[]',
        );
      }
      const achievements = all<any>('SELECT * FROM achievements ORDER BY RANDOM() LIMIT 3');
      for (const achievement of achievements) {
        run('INSERT OR IGNORE INTO user_achievements (user_id, achievement_id, unlocked_at, claimed) VALUES (?,?,?,?)', userId, achievement.id, daysAgo(5), 1);
      }
      run(
        'INSERT INTO activity (user_id, kind, message, created_at) VALUES (?,?,?,?)',
        userId, 'join', 'a rejoint le multivers COLLECTOR', daysAgo(60),
      );
    }

    for (const [slug, eventId] of Object.entries(eventIds)) {
      const booster = get<{ id: number }>('SELECT id FROM boosters WHERE event_id = ?', eventId);
      if (!booster) continue;
      logSeedActivity(slug, booster.id);
    }
  });

  run('UPDATE users SET level = 1 WHERE level IS NULL');
  applyImageManifest();
}

function logSeedActivity(_slug: string, _boosterId: number): void {
  /* reserved for future seeded activity detail */
}

if (process.argv[1] && process.argv[1].endsWith('seed.ts')) {
  seedDatabase(process.argv.includes('--force'));
  const counts = {
    works: get<{ n: number }>('SELECT COUNT(*) AS n FROM works')?.n,
    characters: get<{ n: number }>('SELECT COUNT(*) AS n FROM characters')?.n,
    cards: get<{ n: number }>('SELECT COUNT(*) AS n FROM cards')?.n,
    users: get<{ n: number }>('SELECT COUNT(*) AS n FROM users')?.n,
  };
  console.log('COLLECTOR catalogue seeded:', counts);
}
