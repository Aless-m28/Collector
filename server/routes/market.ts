import { Router } from 'express';
import { z } from 'zod';
import { all, get, now, run, tx } from '../db';
import { requireAuth } from '../auth';
import { addXp, bumpMissions, checkAchievements, credit, debit, logActivity, notify, rarityRank } from '../economy';
import { attachOwned, cardsByIds, LISTING_SELECT, mapListing } from '../queries';

export const marketRouter = Router();

const FEE_RATE = 0.05;
const feeFor = (price: number) => Math.max(1, Math.round(price * FEE_RATE));

function watchedIds(userId: number | undefined, type: string): Set<number> {
  if (!userId) return new Set();
  return new Set(all<{ target_id: number }>(
    'SELECT target_id FROM watchlist WHERE user_id = ? AND target_type = ?', userId, type,
  ).map((r) => r.target_id));
}

function settleAuction(listingId: number): void {
  const summary = tx(() => {
    const listing = get<any>("SELECT * FROM market_listings WHERE id = ? AND status = 'active' AND kind = 'auction'", listingId);
    if (!listing) return null;
    if (new Date(listing.ends_at).getTime() > Date.now()) return null;
    if (!listing.highest_bidder_id) {
      run("UPDATE market_listings SET status = 'expired' WHERE id = ?", listingId);
      return { expired: true, sellerId: listing.seller_id, listing };
    }
    const buyerId = listing.highest_bidder_id;
    const price = listing.highest_bid;
    const fee = feeFor(price);
    const userCard = get<{ card_id: number }>('SELECT card_id FROM user_cards WHERE id = ?', listing.user_card_id);
    run("UPDATE market_listings SET status = 'sold' WHERE id = ?", listingId);
    run("UPDATE user_cards SET user_id = ?, source = 'market' WHERE id = ?", buyerId, listing.user_card_id);
    run('UPDATE users SET coins = coins + ? WHERE id = ?', price - fee, listing.seller_id);
    run('INSERT INTO transactions (kind, buyer_id, seller_id, card_id, listing_id, price, fee, created_at) VALUES (?,?,?,?,?,?,?,?)',
      'auction', buyerId, listing.seller_id, userCard?.card_id ?? null, listingId, price, fee, now());
    if (userCard) run('INSERT INTO price_history (card_id, price, kind, created_at) VALUES (?,?,?,?)', userCard.card_id, price, 'auction', now());
    run("UPDATE bids SET status = 'won' WHERE listing_id = ? AND bidder_id = ? AND status = 'active'", listingId, buyerId);
    run("UPDATE bids SET status = 'refunded' WHERE listing_id = ? AND status = 'active'", listingId);
    return { expired: false, sellerId: listing.seller_id, buyerId, price, listing, cardId: userCard?.card_id };
  });
  if (!summary) return;
  if (summary.expired) {
    notify(summary.sellerId, 'auction', 'Ton enchère est terminée sans offre.');
    return;
  }
  notify(summary.buyerId!, 'auction', `Tu as remporté l’enchère pour ${summary.price!.toLocaleString('fr-FR')} coins.`);
  notify(summary.sellerId, 'auction', `Ton enchère est terminée : ${summary.price!.toLocaleString('fr-FR')} coins crédités (frais 5 %).`);
  logActivity(summary.buyerId!, 'market_win', `a remporté une enchère pour ${summary.price!.toLocaleString('fr-FR')} coins`, { listingId });
  addXp(summary.buyerId!, 25);
  bumpMissions(summary.buyerId!, 'market_buy', 1);
  bumpMissions(summary.sellerId, 'market_sell', 1);
  checkAchievements(summary.buyerId!);
  checkAchievements(summary.sellerId);
}

function settleExpiredAuctions(): void {
  const expired = all<{ id: number }>(
    "SELECT id FROM market_listings WHERE status = 'active' AND kind = 'auction' AND ends_at IS NOT NULL AND ends_at <= ?", now(),
  );
  for (const row of expired) settleAuction(row.id);
}

function refundOffers(listingId: number, exceptOfferId?: number): void {
  const offers = all<any>(
    `SELECT * FROM offers WHERE listing_id = ? AND status = 'pending' ${exceptOfferId ? 'AND id != ?' : ''}`,
    ...(exceptOfferId ? [listingId, exceptOfferId] : [listingId]),
  );
  for (const offer of offers) {
    credit(offer.buyer_id, offer.amount, 0, 'offer_refund', 'Offre annulée ou marché clos');
    run("UPDATE offers SET status = 'expired' WHERE id = ?", offer.id);
    notify(offer.buyer_id, 'offer', 'Ton offre a été annulée. Tes coins sont de retour.');
  }
}

marketRouter.post('/market/settle', (_req, res) => {
  settleExpiredAuctions();
  res.json({ ok: true });
});

marketRouter.get('/market', (req, res) => {
  settleExpiredAuctions();
  const q = String(req.query.q ?? '').trim();
  const rarity = String(req.query.rarity ?? '');
  const variant = String(req.query.variant ?? '');
  const kind = String(req.query.kind ?? '');
  const work = String(req.query.work ?? '');
  const listingKind = String(req.query.listingKind ?? '');
  const sort = String(req.query.sort ?? 'recent');
  const page = Math.max(1, Number(req.query.page ?? 1) || 1);
  const limit = Math.min(48, Math.max(6, Number(req.query.limit ?? 24) || 24));
  const where: string[] = ["l.status = 'active'"];
  const params: unknown[] = [];
  if (q) { where.push('(c.name LIKE ? OR w.name LIKE ? OR ch.name LIKE ? OR u.username LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`); }
  if (rarity) { where.push('c.rarity = ?'); params.push(rarity); }
  if (variant) { where.push('c.variant = ?'); params.push(variant); }
  if (kind) { where.push('w.kind = ?'); params.push(kind); }
  if (work) { where.push('w.slug = ?'); params.push(work); }
  if (listingKind === 'auction') where.push("l.kind = 'auction'");
  if (listingKind === 'fixed') where.push("l.kind = 'fixed'");
  const order = sort === 'price_asc' ? 'l.price ASC'
    : sort === 'price_desc' ? 'l.price DESC'
    : sort === 'value' ? 'c.value DESC'
    : sort === 'ending' ? 'l.ends_at IS NULL, l.ends_at ASC'
    : 'l.id DESC';
  const total = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM market_listings l JOIN users u ON u.id = l.seller_id
     JOIN user_cards uc ON uc.id = l.user_card_id JOIN cards c ON c.id = uc.card_id
     LEFT JOIN characters ch ON ch.id = c.character_id JOIN works w ON w.id = c.work_id
     WHERE ${where.join(' AND ')}`, ...params,
  )?.n ?? 0;
  const rows = all<any>(`${LISTING_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`,
    ...params, limit, (page - 1) * limit);
  const watched = watchedIds(req.user?.id, 'listing');
  res.json({
    listings: rows.map((row) => ({ ...mapListing(row, req.user?.id), watched: watched.has(row.id) })),
    total, page, limit, pages: Math.max(1, Math.ceil(total / limit)),
  });
});

marketRouter.get('/market/mine', requireAuth, (req, res) => {
  settleExpiredAuctions();
  const userId = req.user!.id;
  const listings = all<any>(`${LISTING_SELECT} WHERE l.seller_id = ? AND l.status = 'active' ORDER BY l.id DESC`, userId)
    .map((row) => mapListing(row, userId));
  const sold = all<any>(`${LISTING_SELECT} WHERE l.seller_id = ? AND l.status = 'sold' ORDER BY l.id DESC LIMIT 10`, userId)
    .map((row) => ({ ...mapListing(row, userId), status: 'sold' }));
  const offers = all<any>(
    `SELECT o.*, u.username, u.avatar, u.avatar_color, c.name AS card_name, l.price AS listing_price, l.id AS listing_id
     FROM offers o JOIN users u ON u.id = o.buyer_id JOIN market_listings l ON l.id = o.listing_id
     JOIN user_cards uc ON uc.id = l.user_card_id JOIN cards c ON c.id = uc.card_id
     WHERE l.seller_id = ? AND o.status = 'pending' ORDER BY o.id DESC`, userId,
  ).map((o) => ({
    id: o.id, listingId: o.listing_id, amount: o.amount, cardName: o.card_name, listingPrice: o.listing_price,
    createdAt: o.created_at, buyer: { username: o.username, avatar: o.avatar, avatarColor: o.avatar_color },
  }));
  const bids = all<any>(
    `SELECT b.*, u.username, u.avatar, u.avatar_color, l.price AS listing_price, c.name AS card_name, l.id AS listing_id
     FROM bids b JOIN users u ON u.id = b.bidder_id JOIN market_listings l ON l.id = b.listing_id
     JOIN user_cards uc ON uc.id = l.user_card_id JOIN cards c ON c.id = uc.card_id
     WHERE l.seller_id = ? AND b.status = 'active' ORDER BY b.id DESC`, userId,
  ).map((b) => ({ id: b.id, listingId: b.listing_id, amount: b.amount, createdAt: b.created_at, cardName: b.card_name, bidder: { username: b.username, avatar: b.avatar, avatarColor: b.avatar_color } }));
  const myBids = all<any>(
    `SELECT b.amount, b.status, b.created_at, l.id AS listing_id, l.kind, l.ends_at, c.name AS card_name, c.rarity, c.variant, c.value,
      w.slug AS work_slug, w.name AS work_name, c.id AS card_id, ch.name AS character_name, u.username AS seller
     FROM bids b JOIN market_listings l ON l.id = b.listing_id JOIN user_cards uc ON uc.id = l.user_card_id
     JOIN cards c ON c.id = uc.card_id JOIN works w ON w.id = c.work_id LEFT JOIN characters ch ON ch.id = c.character_id
     JOIN users u ON u.id = l.seller_id
     WHERE b.bidder_id = ? AND l.status = 'active' AND b.status = 'active' ORDER BY b.id DESC`, userId,
  );
  const offersSent = all<any>(
    `SELECT o.*, l.price AS listing_price, l.status AS listing_status, c.name AS card_name
     FROM offers o JOIN market_listings l ON l.id = o.listing_id JOIN user_cards uc ON uc.id = l.user_card_id
     JOIN cards c ON c.id = uc.card_id
     WHERE o.buyer_id = ? ORDER BY o.id DESC LIMIT 20`, userId,
  );
  res.json({
    listings, sold, offers, bids, myBids,
    offersSent: offersSent.map((o) => ({
      id: o.id, listingId: o.listing_id, amount: o.amount, status: o.status, cardName: o.card_name,
      listingPrice: o.listing_price, createdAt: o.created_at,
    })),
  });
});

const listSchema = z.object({
  userCardId: z.number().int().positive(),
  kind: z.enum(['fixed', 'auction']),
  price: z.number().int().min(1).max(100_000_000),
  hours: z.number().int().min(1).max(168).optional(),
});

marketRouter.post('/market/list', requireAuth, (req, res) => {
  const parsed = listSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Annonce invalide' });
    return;
  }
  const userId = req.user!.id;
  const { userCardId, kind, price, hours } = parsed.data;
  const card = get<any>(
    `SELECT uc.*, c.name FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.id = ? AND uc.user_id = ?`,
    userCardId, userId,
  );
  if (!card) {
    res.status(404).json({ error: 'Carte introuvable dans ton inventaire' });
    return;
  }
  const existing = get("SELECT 1 AS x FROM market_listings WHERE user_card_id = ? AND status = 'active'", userCardId);
  if (existing) {
    res.status(409).json({ error: 'Cette carte est déjà en vente' });
    return;
  }
  const endsAt = kind === 'auction' ? new Date(Date.now() + (hours ?? 24) * 3600000).toISOString() : null;
  const listingId = run(
    `INSERT INTO market_listings (seller_id, user_card_id, kind, price, buyout, min_increment, created_at, ends_at, status)
     VALUES (?,?,?,?,NULL,?,?,?, 'active')`,
    userId, userCardId, kind, price, Math.max(5, Math.round(price * 0.05)), now(), endsAt,
  ).lastId;
  bumpMissions(userId, 'market_list', 1);
  logActivity(userId, 'market_list', `a mis en vente ${card.name} pour ${price.toLocaleString('fr-FR')} coins`, { listingId });
  res.status(201).json({ id: listingId });
});

marketRouter.delete('/market/listings/:id', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const listing = get<any>('SELECT * FROM market_listings WHERE id = ?', Number(req.params.id));
  if (!listing || listing.seller_id !== userId) {
    res.status(404).json({ error: 'Annonce introuvable' });
    return;
  }
  if (listing.status !== 'active') {
    res.status(400).json({ error: 'Annonce déjà clôturée' });
    return;
  }
  if (listing.kind === 'auction' && listing.highest_bidder_id) {
    res.status(400).json({ error: 'Des enchères sont en cours. Attends la fin de l’enchère.' });
    return;
  }
  tx(() => {
    run("UPDATE market_listings SET status = 'cancelled' WHERE id = ?", listing.id);
    refundOffers(listing.id);
  });
  res.json({ ok: true });
});

marketRouter.post('/market/listings/:id/buy', requireAuth, (req, res) => {
  const buyerId = req.user!.id;
  const listingId = Number(req.params.id);
  const outcome = tx(() => {
    const listing = get<any>('SELECT * FROM market_listings WHERE id = ?', listingId);
    if (!listing || listing.status !== 'active') throw Object.assign(new Error('Annonce introuvable ou clôturée'), { status: 404 });
    if (listing.seller_id === buyerId) throw Object.assign(new Error('Tu ne peux pas acheter ta propre carte'), { status: 400 });
    if (listing.kind === 'auction') throw Object.assign(new Error('Cette annonce est une enchère. Place une offre d’enchère.'), { status: 400 });
    const buyer = get<{ coins: number }>('SELECT coins FROM users WHERE id = ?', buyerId);
    if (!buyer || buyer.coins < listing.price) throw Object.assign(new Error('Coins insuffisants'), { status: 400 });
    const update = run("UPDATE market_listings SET status = 'sold' WHERE id = ? AND status = 'active'", listingId);
    if (update.changes !== 1) throw Object.assign(new Error('Annonce déjà achetée'), { status: 409 });
    if (!debit(buyerId, listing.price, 0, 'market_buy', 'Achat marketplace')) throw Object.assign(new Error('Paiement refusé'), { status: 400 });
    run("UPDATE user_cards SET user_id = ?, source = 'market' WHERE id = ?", buyerId, listing.user_card_id);
    const fee = feeFor(listing.price);
    credit(listing.seller_id, listing.price - fee, 0, 'market_sale', 'Vente marketplace (frais 5 %)');
    const cardRow = get<{ card_id: number; name: string }>(
      'SELECT c.id AS card_id, c.name FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.id = ?', listing.user_card_id,
    );
    run('INSERT INTO transactions (kind, buyer_id, seller_id, card_id, listing_id, price, fee, created_at) VALUES (?,?,?,?,?,?,?,?)',
      'sale', buyerId, listing.seller_id, cardRow?.card_id ?? null, listingId, listing.price, fee, now());
    if (cardRow) run('INSERT INTO price_history (card_id, price, kind, created_at) VALUES (?,?,?,?)', cardRow.card_id, listing.price, 'sale', now());
    refundOffers(listingId);
    return { sellerId: listing.seller_id, price: listing.price, cardName: cardRow?.name ?? 'Carte', cardId: cardRow?.card_id };
  });
  notify(buyerId, 'purchase', `Achat confirmé : ${outcome.cardName} pour ${outcome.price.toLocaleString('fr-FR')} coins.`);
  notify(outcome.sellerId, 'sale', `${outcome.cardName} vendu pour ${outcome.price.toLocaleString('fr-FR')} coins (frais 5 %).`);
  logActivity(buyerId, 'market_buy', `a acheté ${outcome.cardName} pour ${outcome.price.toLocaleString('fr-FR')} coins`, { cardId: outcome.cardId });
  logActivity(outcome.sellerId, 'market_sell', `a vendu ${outcome.cardName} pour ${outcome.price.toLocaleString('fr-FR')} coins`, { cardId: outcome.cardId });
  addXp(buyerId, 20);
  addXp(outcome.sellerId, 20);
  bumpMissions(buyerId, 'market_buy', 1);
  bumpMissions(outcome.sellerId, 'market_sell', 1);
  checkAchievements(buyerId);
  checkAchievements(outcome.sellerId);
  res.json({ ok: true, price: outcome.price });
});

const bidSchema = z.object({ amount: z.number().int().min(1).max(100_000_000) });

marketRouter.post('/market/listings/:id/bids', requireAuth, (req, res) => {
  const parsed = bidSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Montant invalide' });
    return;
  }
  const bidderId = req.user!.id;
  const listingId = Number(req.params.id);
  const outcome = tx(() => {
    const listing = get<any>('SELECT * FROM market_listings WHERE id = ?', listingId);
    if (!listing || listing.status !== 'active' || listing.kind !== 'auction') throw Object.assign(new Error('Enchère introuvable'), { status: 404 });
    if (new Date(listing.ends_at).getTime() <= Date.now()) throw Object.assign(new Error('Enchère terminée'), { status: 400 });
    if (listing.seller_id === bidderId) throw Object.assign(new Error('Tu ne peux pas enchérir sur ta propre carte'), { status: 400 });
    if (listing.highest_bidder_id === bidderId) throw Object.assign(new Error('Tu es déjà le meilleur enchérisseur'), { status: 400 });
    const minimum = listing.highest_bid ? listing.highest_bid + Math.max(1, listing.min_increment) : listing.price;
    if (parsed.data.amount < minimum) throw Object.assign(new Error(`Enchère minimale : ${minimum.toLocaleString('fr-FR')} coins`), { status: 400 });
    const balance = get<{ coins: number }>('SELECT coins FROM users WHERE id = ?', bidderId);
    if (!balance || balance.coins < parsed.data.amount) throw Object.assign(new Error('Coins insuffisants'), { status: 400 });
    const previousBidder = listing.highest_bidder_id;
    const previousAmount = listing.highest_bid;
    if (!debit(bidderId, parsed.data.amount, 0, 'bid_escrow', 'Enchère marketplace')) throw Object.assign(new Error('Paiement refusé'), { status: 400 });
    if (previousBidder) {
      run("UPDATE bids SET status = 'refunded' WHERE listing_id = ? AND status = 'active'", listingId);
      credit(previousBidder, previousAmount, 0, 'bid_refund', 'Enchère surenchérie');
    }
    run('UPDATE market_listings SET highest_bid = ?, highest_bidder_id = ? WHERE id = ?', parsed.data.amount, bidderId, listingId);
    run('INSERT INTO bids (listing_id, bidder_id, amount, status, created_at) VALUES (?,?,?,?,?)', listingId, bidderId, parsed.data.amount, 'active', now());
    const cardRow = get<{ name: string }>(
      'SELECT c.name FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.id = ?', listing.user_card_id,
    );
    return { sellerId: listing.seller_id, previousBidder, previousAmount, cardName: cardRow?.name ?? 'Carte' };
  });
  if (outcome.previousBidder) {
    notify(outcome.previousBidder, 'auction', `Tu as été surenchéri. ${outcome.previousAmount.toLocaleString('fr-FR')} coins remboursés.`);
  }
  notify(outcome.sellerId, 'auction', `Nouvelle enchère sur ${outcome.cardName}.`);
  bumpMissions(bidderId, 'bid', 1);
  checkAchievements(bidderId);
  res.status(201).json({ ok: true });
});

const offerSchema = z.object({ amount: z.number().int().min(1).max(100_000_000) });

marketRouter.post('/market/listings/:id/offers', requireAuth, (req, res) => {
  const parsed = offerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Montant invalide' });
    return;
  }
  const buyerId = req.user!.id;
  const listingId = Number(req.params.id);
  const outcome = tx(() => {
    const listing = get<any>('SELECT * FROM market_listings WHERE id = ?', listingId);
    if (!listing || listing.status !== 'active') throw Object.assign(new Error('Annonce introuvable'), { status: 404 });
    if (listing.seller_id === buyerId) throw Object.assign(new Error('Annonce personnelle'), { status: 400 });
    const pending = get("SELECT 1 AS x FROM offers WHERE listing_id = ? AND buyer_id = ? AND status = 'pending'", listingId, buyerId);
    if (pending) throw Object.assign(new Error('Tu as déjà une offre en attente.'), { status: 409 });
    const balance = get<{ coins: number }>('SELECT coins FROM users WHERE id = ?', buyerId);
    if (!balance || balance.coins < parsed.data.amount) throw Object.assign(new Error('Coins insuffisants'), { status: 400 });
    if (!debit(buyerId, parsed.data.amount, 0, 'offer_escrow', 'Offre marketplace')) throw Object.assign(new Error('Paiement refusé'), { status: 400 });
    const offerId = run('INSERT INTO offers (listing_id, buyer_id, amount, status, created_at) VALUES (?,?,?,?,?)',
      listingId, buyerId, parsed.data.amount, 'pending', now()).lastId;
    const cardRow = get<{ name: string }>('SELECT c.name FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.id = ?', listing.user_card_id);
    return { offerId, sellerId: listing.seller_id, cardName: cardRow?.name ?? 'Carte' };
  });
  notify(outcome.sellerId, 'offer', `Nouvelle offre sur ${outcome.cardName} : ${parsed.data.amount.toLocaleString('fr-FR')} coins.`);
  bumpMissions(buyerId, 'offer', 1);
  checkAchievements(buyerId);
  res.status(201).json({ id: outcome.offerId });
});

marketRouter.post('/market/offers/:id/:action(accept|decline)', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const offerId = Number(req.params.id);
  const action = req.params.action;
  const outcome = tx(() => {
    const offer = get<any>('SELECT * FROM offers WHERE id = ?', offerId);
    if (!offer) throw Object.assign(new Error('Offre introuvable'), { status: 404 });
    const listing = get<any>('SELECT * FROM market_listings WHERE id = ?', offer.listing_id);
    if (!listing) throw Object.assign(new Error('Annonce introuvable'), { status: 404 });
    if (listing.seller_id !== userId && offer.buyer_id !== userId) throw Object.assign(new Error('Action non autorisée'), { status: 403 });
    if (offer.status !== 'pending') throw Object.assign(new Error('Offre déjà traitée'), { status: 400 });
    if (action === 'decline') {
      credit(offer.buyer_id, offer.amount, 0, 'offer_refund', 'Offre déclinée');
      run("UPDATE offers SET status = 'declined' WHERE id = ?", offerId);
      return { declined: true, buyerId: offer.buyer_id, sellerId: listing.seller_id, amount: offer.amount };
    }
    if (listing.seller_id !== userId) throw Object.assign(new Error('Seul le vendeur peut accepter.'), { status: 403 });
    if (listing.status !== 'active') throw Object.assign(new Error('Annonce clôturée.'), { status: 400 });
    const update = run("UPDATE market_listings SET status = 'sold' WHERE id = ? AND status = 'active'", listing.id);
    if (update.changes !== 1) throw Object.assign(new Error('Annonce déjà vendue.'), { status: 409 });
    run("UPDATE user_cards SET user_id = ?, source = 'market' WHERE id = ?", offer.buyer_id, listing.user_card_id);
    const fee = feeFor(offer.amount);
    credit(listing.seller_id, offer.amount - fee, 0, 'market_sale', 'Vente sur offre (frais 5 %)');
    run("UPDATE offers SET status = 'accepted' WHERE id = ?", offerId);
    refundOffers(listing.id, offerId);
    const cardRow = get<{ card_id: number; name: string }>(
      'SELECT c.id AS card_id, c.name FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.id = ?', listing.user_card_id,
    );
    run('INSERT INTO transactions (kind, buyer_id, seller_id, card_id, listing_id, price, fee, created_at) VALUES (?,?,?,?,?,?,?,?)',
      'offer', offer.buyer_id, listing.seller_id, cardRow?.card_id ?? null, listing.id, offer.amount, fee, now());
    if (cardRow) run('INSERT INTO price_history (card_id, price, kind, created_at) VALUES (?,?,?,?)', cardRow.card_id, offer.amount, 'offer', now());
    return { declined: false, buyerId: offer.buyer_id, sellerId: listing.seller_id, amount: offer.amount, cardName: cardRow?.name ?? 'Carte', cardId: cardRow?.card_id };
  });
  if (outcome.declined) {
    notify(outcome.buyerId, 'offer', 'Ton offre a été déclinée. Coins remboursés.');
  } else {
    notify(outcome.buyerId, 'offer', `Offre acceptée : ${outcome.cardName}.`);
    notify(outcome.sellerId, 'offer', `Offre acceptée : ${outcome.amount.toLocaleString('fr-FR')} coins (frais 5 %).`);
    logActivity(outcome.buyerId, 'market_buy', `a acheté ${outcome.cardName} par offre`, { cardId: outcome.cardId });
    addXp(outcome.buyerId, 20);
    addXp(outcome.sellerId, 20);
    bumpMissions(outcome.buyerId, 'market_buy', 1);
    bumpMissions(outcome.sellerId, 'market_sell', 1);
    checkAchievements(outcome.buyerId);
    checkAchievements(outcome.sellerId);
  }
  res.json({ ok: true });
});

marketRouter.get('/market/listings/:id', (req, res) => {
  settleExpiredAuctions();
  const listingId = Number(req.params.id);
  const row = get<any>(`${LISTING_SELECT} WHERE l.id = ?`, listingId);
  if (!row) {
    res.status(404).json({ error: 'Annonce introuvable' });
    return;
  }
  const bids = all<any>(
    `SELECT b.*, u.username, u.avatar, u.avatar_color FROM bids b JOIN users u ON u.id = b.bidder_id
     WHERE b.listing_id = ? ORDER BY b.id DESC LIMIT 30`, listingId,
  ).map((b) => ({
    id: b.id, bidder: b.username, avatar: b.avatar, avatarColor: b.avatar_color, amount: b.amount,
    status: b.status, createdAt: b.created_at,
  }));
  const offers = all<any>(
    `SELECT o.*, u.username, u.avatar, u.avatar_color FROM offers o JOIN users u ON u.id = o.buyer_id
     WHERE o.listing_id = ? ORDER BY o.id DESC`, listingId,
  ).map((o) => ({
    id: o.id, buyer: o.username, avatar: o.avatar, avatarColor: o.avatar_color, amount: o.amount,
    status: o.status, createdAt: o.created_at, mine: o.buyer_id === req.user?.id,
  }));
  const seller = get<any>(
    `SELECT COUNT(*) AS sales, COALESCE(SUM(price), 0) AS revenue FROM transactions WHERE seller_id = ?`, row.seller_id,
  );
  const watched = watchedIds(req.user?.id, 'listing');
  res.json({
    listing: { ...mapListing(row, req.user?.id), watched: watched.has(row.id) },
    bids,
    offers,
    sellerStats: { sales: Number(seller.sales), revenue: Number(seller.revenue) },
  });
});

marketRouter.post('/market/watch', requireAuth, (req, res) => {
  const targetType = req.body?.targetType === 'card' ? 'card' : 'listing';
  const targetId = Number(req.body?.targetId);
  if (!Number.isFinite(targetId)) {
    res.status(400).json({ error: 'Cible invalide' });
    return;
  }
  const existing = get('SELECT 1 AS x FROM watchlist WHERE user_id = ? AND target_type = ? AND target_id = ?', req.user!.id, targetType, targetId);
  if (existing) {
    run('DELETE FROM watchlist WHERE user_id = ? AND target_type = ? AND target_id = ?', req.user!.id, targetType, targetId);
    res.json({ watched: false });
  } else {
    run('INSERT INTO watchlist (user_id, target_type, target_id, created_at) VALUES (?,?,?,?)', req.user!.id, targetType, targetId, now());
    res.json({ watched: true });
  }
});

marketRouter.get('/market/history', (req, res) => {
  const page = Math.max(1, Number(req.query.page ?? 1) || 1);
  const limit = 20;
  const totalRow = get<{ n: number }>('SELECT COUNT(*) AS n FROM transactions');
  const total = totalRow?.n ?? 0;
  const rows = all<any>(
    `SELECT t.*, b.username AS buyer, s.username AS seller, c.name AS card_name, c.rarity, c.variant,
      w.name AS work_name, c.id AS card_id
     FROM transactions t LEFT JOIN users b ON b.id = t.buyer_id LEFT JOIN users s ON s.id = t.seller_id
     LEFT JOIN cards c ON c.id = t.card_id LEFT JOIN works w ON w.id = c.work_id
     ORDER BY t.id DESC LIMIT ? OFFSET ?`, limit, (page - 1) * limit,
  );
  res.json({
    sales: rows.map((r) => ({
      id: r.id, price: r.price, fee: r.fee, createdAt: r.created_at, buyer: r.buyer ?? '—', seller: r.seller ?? '—',
      card: r.card_id ? { id: r.card_id, name: r.card_name, rarity: r.rarity, variant: r.variant, workName: r.work_name } : null,
    })),
    total, page, pages: Math.max(1, Math.ceil(total / limit)),
  });
});

marketRouter.get('/market/trending', (req, res) => {
  const cards = all<any>(
    `SELECT c.id, c.name, c.rarity, c.variant, c.value, c.serial_max, w.name AS work_name, w.slug AS work_slug,
      ch.name AS character_name,
      (SELECT COUNT(*) FROM watchlist wl WHERE wl.target_type = 'card' AND wl.target_id = c.id) AS watchers,
      (SELECT COUNT(*) FROM user_cards uc WHERE uc.card_id = c.id) AS owners
     FROM cards c JOIN works w ON w.id = c.work_id LEFT JOIN characters ch ON ch.id = c.character_id
     ORDER BY watchers DESC, owners ASC, c.value DESC LIMIT 8`,
  );
  const sales = all<any>(
    `SELECT c.name, c.rarity, ph.price, ph.created_at, c.id AS card_id FROM price_history ph
     JOIN cards c ON c.id = ph.card_id WHERE ph.kind IN ('sale','auction','offer') ORDER BY ph.id DESC LIMIT 6`,
  );
  res.json({ cards, sales });
});

marketRouter.get('/market/price/:cardId', (req, res) => {
  const cardId = Number(req.params.cardId);
  const history = all<any>(
    'SELECT price, kind, created_at FROM price_history WHERE card_id = ? ORDER BY id DESC LIMIT 40', cardId,
  ).map((h) => ({ price: h.price, kind: h.kind, createdAt: h.created_at }));
  const estimate = get<{ value: number }>('SELECT value FROM cards WHERE id = ?', cardId);
  res.json({ history, estimate: estimate?.value ?? 0 });
});

// ---- Player-to-player trades ----

const tradeSchema = z.object({
  toUsername: z.string().min(1),
  offeredUserCardIds: z.array(z.number().int().positive()).max(10),
  requestedUserCardIds: z.array(z.number().int().positive()).max(10),
  giveCoins: z.number().int().min(0).max(10_000_000).default(0),
  requestCoins: z.number().int().min(0).max(10_000_000).default(0),
});

function tradeCards(userCardIds: number[]): { id: number; cardId: number }[] {
  if (!userCardIds.length) return [];
  return all<any>(
    `SELECT id, card_id AS cardId FROM user_cards WHERE id IN (${userCardIds.map(() => '?').join(',')})`, ...userCardIds,
  );
}

marketRouter.post('/trades', requireAuth, (req, res) => {
  const parsed = tradeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Échange invalide' });
    return;
  }
  const fromId = req.user!.id;
  const target = get<{ id: number; username: string }>('SELECT id, username FROM users WHERE username = ? COLLATE NOCASE', parsed.data.toUsername);
  if (!target) {
    res.status(404).json({ error: 'Utilisateur introuvable' });
    return;
  }
  if (target.id === fromId) {
    res.status(400).json({ error: 'Impossible de s’échanger une carte à soi-même' });
    return;
  }
  const offered = tradeCards(parsed.data.offeredUserCardIds);
  const requested = tradeCards(parsed.data.requestedUserCardIds);
  if (offered.length !== parsed.data.offeredUserCardIds.length || requested.length !== parsed.data.requestedUserCardIds.length) {
    res.status(400).json({ error: 'Carte introuvable' });
    return;
  }
  const ownedOffered = all<{ n: number }>(
    `SELECT COUNT(*) AS n FROM user_cards WHERE user_id = ? AND id IN (${parsed.data.offeredUserCardIds.map(() => '?').join(',') || 'NULL'})`,
    fromId, ...parsed.data.offeredUserCardIds,
  )[0].n;
  const ownedRequested = all<{ n: number }>(
    `SELECT COUNT(*) AS n FROM user_cards WHERE user_id = ? AND id IN (${parsed.data.requestedUserCardIds.map(() => '?').join(',') || 'NULL'})`,
    target.id, ...parsed.data.requestedUserCardIds,
  )[0].n;
  if (ownedOffered !== parsed.data.offeredUserCardIds.length || ownedRequested !== parsed.data.requestedUserCardIds.length) {
    res.status(400).json({ error: 'Ces cartes ne sont plus disponibles' });
    return;
  }
  const allIds = [...parsed.data.offeredUserCardIds, ...parsed.data.requestedUserCardIds];
  const listed = all<{ n: number }>(
    `SELECT COUNT(*) AS n FROM market_listings WHERE status = 'active' AND user_card_id IN (${allIds.map(() => '?').join(',') || 'NULL'})`,
    ...allIds,
  )[0].n;
  if (Number(listed) > 0) {
    res.status(400).json({ error: 'Une carte est déjà en vente.' });
    return;
  }
  const tradeId = run(
    `INSERT INTO trades (from_id, to_id, offer_json, request_json, give_coins, request_coins, status, created_at)
     VALUES (?,?,?,?,?,?, 'pending', ?)`,
    fromId, target.id, JSON.stringify(parsed.data.offeredUserCardIds), JSON.stringify(parsed.data.requestedUserCardIds),
    parsed.data.giveCoins, parsed.data.requestCoins, now(),
  ).lastId;
  notify(target.id, 'trade', `${req.user!.username} te propose un échange.`);
  logActivity(fromId, 'trade_offer', `a proposé un échange à ${target.username}`);
  res.status(201).json({ id: tradeId });
});

marketRouter.get('/trades', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const rows = all<any>(
    `SELECT t.*, f.username AS from_name, f.avatar AS from_avatar, f.avatar_color AS from_color,
      o.username AS to_name, o.avatar AS to_avatar, o.avatar_color AS to_color
     FROM trades t JOIN users f ON f.id = t.from_id JOIN users o ON o.id = t.to_id
     WHERE t.from_id = ? OR t.to_id = ? ORDER BY t.id DESC LIMIT 40`, userId, userId,
  );
  res.json(rows.map((row) => ({
    id: row.id,
    from: { username: row.from_name, avatar: row.from_avatar, avatarColor: row.from_color },
    to: { username: row.to_name, avatar: row.to_avatar, avatarColor: row.to_color },
    giveCoins: row.give_coins,
    requestCoins: row.request_coins,
    offeredCards: cardsByIds(JSON.parse(row.offer_json)),
    requestedCards: cardsByIds(JSON.parse(row.request_json)),
    status: row.status,
    createdAt: row.created_at,
    mine: row.from_id === userId ? 'outgoing' : 'incoming',
  })));
});

marketRouter.post('/trades/:id/:action(accept|decline|cancel)', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const tradeId = Number(req.params.id);
  const action = req.params.action;
  const trade = get<any>('SELECT * FROM trades WHERE id = ?', tradeId);
  if (!trade) {
    res.status(404).json({ error: 'Échange introuvable' });
    return;
  }
  if (trade.status !== 'pending') {
    res.status(400).json({ error: 'Échange déjà traité' });
    return;
  }
  if (action === 'cancel') {
    if (trade.from_id !== userId) {
      res.status(403).json({ error: 'Action non autorisée' });
      return;
    }
    run("UPDATE trades SET status = 'cancelled' WHERE id = ?", tradeId);
    notify(trade.to_id, 'trade', 'Un échange a été annulé.');
    res.json({ ok: true });
    return;
  }
  if (trade.to_id !== userId) {
    res.status(403).json({ error: 'Seul le destinataire peut répondre' });
    return;
  }
  if (action === 'decline') {
    run("UPDATE trades SET status = 'declined' WHERE id = ?", tradeId);
    notify(trade.from_id, 'trade', 'Ton échange a été refusé.');
    res.json({ ok: true });
    return;
  }
  const offeredIds = JSON.parse(trade.offer_json) as number[];
  const requestedIds = JSON.parse(trade.request_json) as number[];
  const outcome = tx(() => {
    const fromBalance = get<{ coins: number }>('SELECT coins FROM users WHERE id = ?', trade.from_id);
    const toBalance = get<{ coins: number }>('SELECT coins FROM users WHERE id = ?', trade.to_id);
    if (!fromBalance || !toBalance) throw Object.assign(new Error('Compte introuvable'), { status: 404 });
    if (fromBalance.coins < trade.give_coins || toBalance.coins < trade.request_coins) {
      throw Object.assign(new Error('Coins insuffisants pour cet échange'), { status: 400 });
    }
    for (const [ids, owner] of [[offeredIds, trade.from_id], [requestedIds, trade.to_id]] as [number[], number][]) {
      for (const id of ids) {
        const row = get<{ user_id: number }>('SELECT user_id FROM user_cards WHERE id = ?', id);
        if (!row || row.user_id !== owner) throw Object.assign(new Error('Une carte n’est plus disponible'), { status: 409 });
        const listed = get("SELECT 1 AS x FROM market_listings WHERE user_card_id = ? AND status = 'active'", id);
        if (listed) throw Object.assign(new Error('Une carte est en vente'), { status: 409 });
      }
    }
    for (const id of offeredIds) run('UPDATE user_cards SET user_id = ?, favorite = 0, source = ? WHERE id = ?', trade.to_id, 'trade', id);
    for (const id of requestedIds) run('UPDATE user_cards SET user_id = ?, favorite = 0, source = ? WHERE id = ?', trade.from_id, 'trade', id);
    if (trade.give_coins > 0) {
      run('UPDATE users SET coins = coins - ? WHERE id = ?', trade.give_coins, trade.from_id);
      run('UPDATE users SET coins = coins + ? WHERE id = ?', trade.give_coins, trade.to_id);
    }
    if (trade.request_coins > 0) {
      run('UPDATE users SET coins = coins - ? WHERE id = ?', trade.request_coins, trade.to_id);
      run('UPDATE users SET coins = coins + ? WHERE id = ?', trade.request_coins, trade.from_id);
    }
    run('INSERT INTO transactions (kind, buyer_id, seller_id, card_id, price, fee, created_at) VALUES (?,?,?,?,?,?,?)',
      'trade', trade.to_id, trade.from_id, null, 0, 0, now());
    run("UPDATE trades SET status = 'accepted' WHERE id = ?", tradeId);
    return { fromId: trade.from_id, toId: trade.to_id };
  });
  notify(outcome.fromId, 'trade', 'Ton échange a été accepté.');
  notify(outcome.toId, 'trade', 'Échange conclu. Les cartes ont été transférées.');
  logActivity(outcome.fromId, 'trade', 'a conclu un échange');
  logActivity(outcome.toId, 'trade', 'a conclu un échange');
  bumpMissions(outcome.fromId, 'trade', 1);
  bumpMissions(outcome.toId, 'trade', 1);
  addXp(outcome.fromId, 30);
  addXp(outcome.toId, 30);
  checkAchievements(outcome.fromId);
  checkAchievements(outcome.toId);
  res.json({ ok: true });
});
