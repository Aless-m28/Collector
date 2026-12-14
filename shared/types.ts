/** Shared domain types used by both the API server and the React client. */

export type Rarity =
  | 'common'
  | 'uncommon'
  | 'rare'
  | 'epic'
  | 'legendary'
  | 'mythic'
  | 'ancient'
  | 'divine'
  | 'secret';

export type Variant =
  | 'standard'
  | 'holo'
  | 'fullart'
  | 'gold'
  | 'rainbow'
  | 'limited'
  | 'special'
  | 'animated';

export type WorkKind = 'anime' | 'manga' | 'game';
export type CharacterCategory = 'anime' | 'game';
export type CharacterRole = 'main' | 'secondary' | 'antagonist' | 'boss' | 'playable';

export interface Palette {
  primary: string;
  secondary: string;
  accent: string;
}

export interface Work {
  id: number;
  slug: string;
  name: string;
  kind: WorkKind;
  franchise: string | null;
  description: string;
  year: number | null;
  genre: string | null;
  popularity: number;
  palette: Palette;
  glyph: string;
  imageUrl: string | null;
  imageCredit?: string | null;
  imageSource?: string | null;
  totalCards: number;
  ownedCards: number;
  characterCount: number;
  favorite?: boolean;
}

export interface Character {
  id: number;
  slug: string;
  name: string;
  role: CharacterRole;
  description: string;
  popularity: number;
  palette: Palette;
  glyph: string;
  imageUrl: string | null;
  imageCredit?: string | null;
  imageSource?: string | null;
  work: {
    id: number;
    slug: string;
    name: string;
    kind: WorkKind;
  };
  cardCount: number;
  ownedCards: number;
  isFavorite?: boolean;
}

export interface Card {
  id: number;
  name: string;
  description: string;
  rarity: Rarity;
  variant: Variant;
  edition: string;
  value: number;
  serialMax: number | null;
  artSeed: string;
  palette: Palette;
  glyph: string;
  characterId: number | null;
  characterName: string | null;
  characterSlug: string | null;
  workId: number;
  workName: string;
  workSlug: string;
  workKind: WorkKind;
  imageUrl: string | null;
  imageCredit?: string | null;
  imageSource?: string | null;
  owned?: number;
  copies?: number;
  favorite?: boolean;
  userCardId?: number;
  serial?: number | null;
  obtainedAt?: string;
}

export interface User {
  id: number;
  username: string;
  email?: string;
  avatar: string;
  avatarColor: string;
  banner: string;
  bio: string;
  title: string;
  coins: number;
  gems: number;
  xp: number;
  level: number;
  xpIntoLevel: number;
  xpForNext: number;
  isAdmin: boolean;
  createdAt: string;
  theme?: string;
  settings?: { reducedMotion?: boolean; sound?: boolean; compact?: boolean };
  favoriteWork?: { slug: string; name: string } | null;
  showcase?: Card[];
  stats?: UserStats;
}

export interface UserStats {
  cardsOwned: number;
  uniqueCards: number;
  totalValue: number;
  completion: number;
  divineCount: number;
  secretCount: number;
  mythicCount: number;
  worksCompleted: number;
  boosterOpens: number;
  marketSales: number;
  marketPurchases: number;
  friends: number;
  achievements: number;
  discoveredCharacters: number;
  discoveredWorks: number;
  joinedAt: string;
}

export interface BoosterOdds {
  [rarity: string]: number;
}

export interface Booster {
  id: number;
  slug: string;
  name: string;
  category: string;
  description: string;
  priceCoins: number;
  priceGems: number;
  cardsPerPack: number;
  odds: BoosterOdds;
  art: string;
  active: boolean;
  limitedUntil: string | null;
  packCount: number;
  /** Daily free opens for this booster, 0 when it is paid only. */
  freePerDay?: number;
  /** Minutes between two free opens. Takes priority over the daily limit. */
  freeCooldownMin?: number;
  freeAvailable?: boolean;
  /** ISO time of the next free open when the cooldown is running. */
  freeNextAt?: string | null;
  /** Free opens stored right now. */
  freeCharges?: number;
  /** Upper bound of the free-open storage. */
  freeMaxCharges?: number;
  featuredWork?: { slug: string; name: string } | null;
}

export interface PackCardResult {
  userCardId: number;
  serial: number | null;
  isNew: boolean;
  card: Card;
}

export interface PackOpening {
  openingId: number;
  booster: { slug: string; name: string; art: string };
  cards: PackCardResult[];
  pity: { counter: number; threshold: number };
  free?: boolean;
  xpGained: number;
  leveledUp: boolean;
  newLevel?: number;
}

export interface PackBatchOpening {
  openingId: number;
  cards: PackCardResult[];
  pity: { counter: number; threshold: number };
}

export interface PackBatchResult {
  booster: { slug: string; name: string; art: string };
  packs: PackBatchOpening[];
  openedCount: number;
  free?: boolean;
  totalCostCoins?: number;
  totalCostGems?: number;
  xpGained: number;
  leveledUp: boolean;
  newLevel?: number;
}

export type ListingKind = 'fixed' | 'auction';

export interface Listing {
  id: number;
  kind: ListingKind;
  price: number;
  buyout: number | null;
  highestBid: number | null;
  bidsCount: number;
  offersCount: number;
  endsAt: string | null;
  createdAt: string;
  status: 'active' | 'sold' | 'cancelled' | 'expired';
  seller: { id?: number; username: string; avatar: string; avatarColor: string; level?: number };
  card: Card;
  userCardId: number;
  watched?: boolean;
  mine?: boolean;
}

export interface Bid {
  id: number;
  bidder: string;
  avatar: string;
  amount: number;
  createdAt: string;
  status: 'active' | 'refunded' | 'won' | 'outbid';
}

export interface Offer {
  id: number;
  buyer: string;
  avatar: string;
  amount: number;
  createdAt: string;
  status: 'pending' | 'accepted' | 'declined' | 'expired';
  mine?: boolean;
}

export interface MarketSale {
  id: number;
  price: number;
  fee: number;
  createdAt: string;
  buyer: string;
  seller: string;
  card: { id: number; name: string; rarity: Rarity; variant: Variant; workName: string };
}

export interface ForgeGroup {
  cardId: number;
  name: string;
  rarity: Rarity;
  workName: string;
  imageUrl: string | null;
  /** Extra copies that can be melted, beyond the protected first copy. */
  extra: number;
  /** Shards from one melted copy. */
  unit: number;
  /** Shards from every extra copy. */
  total: number;
}

export interface ForgeSummary {
  shards: number;
  meltableCount: number;
  meltableValue: number;
  craftableCount: number;
  forgeCrafts: number;
  groups: ForgeGroup[];
}

export interface ForgeCard extends Card {
  ownedCount: number;
  forgeCost: number;
  affordable: boolean;
}

export interface ForgeCardList {
  items: ForgeCard[];
  total: number;
  page: number;
  pages: number;
}

export interface DailyState {
  available: boolean;
  streak: number;
  day: number;
  rewardCoins: number;
  rewardGems: number;
  lastClaimed: string | null;
  rewards: { coins: number; gems: number }[];
}

export interface Mission {
  id: number;
  code: string;
  title: string;
  description: string;
  scope: 'daily' | 'weekly' | 'monthly';
  difficulty: number;
  target: number;
  progress: number;
  rewardCoins: number;
  rewardGems: number;
  rewardXp: number;
  claimed: boolean;
  completesAt: string;
  readyToClaim?: boolean;
}

export interface Achievement {
  id: number;
  code: string;
  title: string;
  description: string;
  metric: string;
  target: number;
  progress: number;
  rewardCoins: number;
  rewardGems: number;
  rewardXp: number;
  unlockedAt: string | null;
  claimed: boolean;
  hidden: boolean;
  rarity: Rarity;
}

export interface EventObjective {
  id: string;
  label: string;
  target: number;
  rewardGems: number;
  claimed?: boolean;
}

export interface GameEvent {
  id: number;
  slug: string;
  name: string;
  description: string;
  startsAt: string;
  endsAt: string;
  banner: string;
  theme: string;
  rewardTitle: string;
  objectives: EventObjective[];
  active: boolean;
  points: number;
  packsOpened: number;
  cardsFound: number;
  ranking: { username: string; avatar: string; avatarColor: string; points: number }[];
}

export interface ActivityEntry {
  id: number;
  kind: string;
  message: string;
  createdAt: string;
  meta?: Record<string, unknown> | null;
}

export interface Notification {
  id: number;
  kind: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface FriendSummary {
  id: number;
  username: string;
  avatar: string;
  avatarColor: string;
  level: number;
  status: 'pending_in' | 'pending_out' | 'accepted';
  totalValue?: number;
  uniqueCards?: number;
}

export interface LeaderboardRow {
  rank: number;
  username: string;
  avatar: string;
  avatarColor: string;
  level: number;
  value: number;
  label: string;
  isMe?: boolean;
}

export interface CollectionStats {
  cardsOwned: number;
  uniqueCards: number;
  totalValue: number;
  catalogSize: number;
  completion: number;
  duplicates: number;
  divineCount: number;
  secretCount: number;
  mythicCount: number;
  worksCompleted: number;
  byRarity: Record<Rarity, number>;
  byVariant: Record<Variant, number>;
  byKind: Record<WorkKind, number>;
  favorites: number;
  discoveredCharacters: number;
  discoveredWorks: number;
  totalCharacters: number;
  totalWorks: number;
}

export interface WorkCompletion {
  id: number;
  slug: string;
  name: string;
  kind: WorkKind;
  palette: Palette;
  glyph: string;
  owned: number;
  total: number;
  percent: number;
  claimed: boolean;
  rewardGems: number;
  rewardCoins: number;
  rewardTitle: string;
}

export interface PricePoint {
  price: number;
  kind: string;
  createdAt: string;
}

export interface TradeOffer {
  id: number;
  from: { username: string; avatar: string; avatarColor: string };
  to: { username: string; avatar: string; avatarColor: string };
  giveCoins: number;
  requestCoins: number;
  offeredCards: Card[];
  requestedCards: Card[];
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  createdAt: string;
  mine: 'incoming' | 'outgoing';
}

export type SoloTalentCode = 'fortune' | 'alchemy' | 'scholar' | 'scout' | 'hoard' | 'smith';

export interface SoloExpeditionTemplate {
  code: string;
  name: string;
  description: string;
  durationMin: number;
  minPower: number;
  rewardCoins: number;
  rewardGems: number;
  rewardShards: number;
  rewardXp: number;
}

export interface SoloExpeditionTeamCard {
  userCardId: number;
  cardId: number;
  name: string;
  rarity: Rarity;
  variant: Variant;
  workName: string;
  imageUrl: string | null;
  glyph: string;
  palette: Palette;
  artSeed: string;
  workKind: WorkKind;
}

export interface SoloExpedition {
  id: number;
  templateCode: string;
  templateName: string;
  description: string;
  startedAt: string;
  endsAt: string;
  durationMin: number;
  power: number;
  chance: number;
  rewardCoins: number;
  rewardGems: number;
  rewardShards: number;
  rewardXp: number;
  team: SoloExpeditionTeamCard[];
}

export interface SoloExpeditionResult {
  success: boolean;
  coins: number;
  gems: number;
  shards: number;
  xp: number;
  message: string;
}

export interface SoloTalent {
  code: SoloTalentCode;
  name: string;
  description: string;
  icon: string;
  level: number;
  maxLevel: number;
  effect: string;
  nextEffect: string;
  costCoins: number;
  costGems: number;
  maxed: boolean;
}

export interface SoloPassTier {
  id: number;
  code: string;
  title: string;
  description: string;
  metric: string;
  target: number;
  progress: number;
  claimed: boolean;
  rewardCoins: number;
  rewardGems: number;
  rewardShards: number;
  rewardXp: number;
}

export interface SoloHQStats {
  packsOpened: number;
  freePacks: number;
  forgeCrafts: number;
  meltedCards: number;
  shardsEarned: number;
  expeditionsDone: number;
  expeditionsWon: number;
  dailyStreak: number;
  uniqueCards: number;
  completion: number;
  totalValue: number;
  talentLevels: number;
}

export interface SoloHQView {
  coins: number;
  gems: number;
  shards: number;
  level: number;
  xpIntoLevel: number;
  xpForNext: number;
  expedition: SoloExpedition | null;
  templates: SoloExpeditionTemplate[];
  roster: SoloExpeditionTeamCard[];
  talents: SoloTalent[];
  pass: SoloPassTier[];
  stats: SoloHQStats;
}

export interface AdminStats {
  users: number;
  cards: number;
  works: number;
  characters: number;
  listings: number;
  transactions: number;
  volume24h: number;
  activeEvents: number;
  imageCoverage: number;
  missingImages: { id: number; name: string; kind: string }[];
  recentTransactions: MarketSale[];
  coinsInCirculation: number;
  gemsInCirculation: number;
  opensToday: number;
  newUsers7d: number;
}
