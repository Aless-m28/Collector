import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Card, Listing, Rarity, TradeOffer, Variant } from '@shared/types';
import { RARITIES, RARITY, VARIANTS, VARIANT, WORK_KIND_LABEL, formatDate, timeLeft } from '@shared/config';
import { api, useApi, useDebounced, useDocumentTitle } from '../lib/api';
import { useApp } from '../store';
import { CardThumb } from '../components/CardTile';
import { STATIC_DEMO } from '../lib/staticData';
import { Avatar, Empty, ErrorBox, Icon, Loading, Modal, Pagination, RarityBadge, Stat, Tabs } from '../components/ui';

type Tab = 'explore' | 'mine' | 'history' | 'trades';

interface MarketResponse {
  listings: Listing[];
  total: number;
  pages: number;
}

interface DetailBid {
  id: number;
  bidder: string;
  avatar: string;
  avatarColor?: string;
  amount: number;
  status: 'active' | 'refunded' | 'won' | 'outbid';
  createdAt: string;
}

interface DetailOffer {
  id: number;
  buyer: string;
  avatar: string;
  avatarColor?: string;
  amount: number;
  status: 'pending' | 'accepted' | 'declined' | 'expired';
  createdAt: string;
  mine?: boolean;
}

interface ListingDetail {
  listing: Listing;
  bids: DetailBid[];
  offers: DetailOffer[];
  sellerStats: { sales: number; revenue: number };
}

interface ReceivedOffer {
  id: number;
  listingId: number;
  amount: number;
  cardName: string;
  listingPrice: number;
  createdAt: string;
  buyer: { username: string; avatar: string; avatarColor: string };
}

interface MineBid {
  id: number;
  listingId: number;
  amount: number;
  createdAt: string;
  cardName: string;
  bidder: { username: string; avatar: string; avatarColor: string };
}

interface SentOffer {
  id: number;
  listingId: number;
  amount: number;
  status: string;
  cardName: string;
  listingPrice: number;
  createdAt: string;
}

interface ActiveBid {
  amount: number;
  status: string;
  created_at: string;
  listing_id: number;
  kind: string;
  ends_at: string | null;
  card_name: string;
  rarity: Rarity;
  variant: Variant;
  value: number;
  work_slug: string;
  work_name: string;
  card_id: number;
  character_name: string | null;
  seller: string;
}

interface MineResponse {
  listings: Listing[];
  sold: Listing[];
  offers: ReceivedOffer[];
  bids: MineBid[];
  myBids: ActiveBid[];
  offersSent: SentOffer[];
}

interface HistoryResponse {
  sales: {
    id: number;
    price: number;
    fee: number;
    createdAt: string;
    buyer: string;
    seller: string;
    card: { id: number; name: string; rarity: Rarity; variant: Variant; workName: string } | null;
  }[];
  total: number;
  pages: number;
}

interface ConfirmState {
  title: string;
  text: string;
  label: string;
  action: () => Promise<void>;
}

const SORT_OPTIONS = [
  { value: 'recent', label: 'Plus récentes' },
  { value: 'price_asc', label: 'Prix croissant' },
  { value: 'price_desc', label: 'Prix décroissant' },
  { value: 'value', label: 'Valeur de carte' },
  { value: 'ending', label: 'Fin d’enchère proche' },
];

const TRADE_STATUS: Record<string, string> = {
  pending: 'En attente',
  accepted: 'Accepté',
  declined: 'Refusé',
  cancelled: 'Annulé',
};

function nextMinimumBid(listing: Listing): number {
  if (!listing.highestBid) return listing.price;
  return listing.highestBid + Math.max(5, Math.ceil(listing.price * 0.05));
}

export default function MarketPage() {
  useDocumentTitle('Marketplace');
  const { user, refresh, toast, play } = useApp();

  const [tab, setTab] = useState<Tab>('explore');
  const [page, setPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounced(query, 300);
  const [rarity, setRarity] = useState('');
  const [variant, setVariant] = useState('');
  const [kind, setKind] = useState('');
  const [listingKind, setListingKind] = useState('');
  const [sort, setSort] = useState('recent');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [bidInput, setBidInput] = useState('');
  const [offerInput, setOfferInput] = useState('');

  const [, setClock] = useState(0);
  useEffect(() => {
    const interval = window.setInterval(() => setClock((value) => value + 1), 30000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, rarity, variant, kind, listingKind, sort]);

  const params = new URLSearchParams();
  if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
  if (rarity) params.set('rarity', rarity);
  if (variant) params.set('variant', variant);
  if (kind) params.set('kind', kind);
  if (listingKind) params.set('listingKind', listingKind);
  params.set('sort', sort);
  params.set('page', String(page));
  params.set('limit', '20');

  const explorer = useApi<MarketResponse>(`/market?${params.toString()}`, [tab]);
  const auctions = useApi<MarketResponse>('/market?listingKind=auction&sort=ending&limit=4');
  const detail = useApi<ListingDetail>(selectedId ? `/market/listings/${selectedId}` : null, [selectedId]);
  const mine = useApi<MineResponse>(tab === 'mine' ? '/market/mine' : null, [tab]);
  const history = useApi<HistoryResponse>(tab === 'history' ? `/market/history?page=${historyPage}` : null, [tab, historyPage]);
  const trades = useApi<TradeOffer[]>(tab === 'trades' ? '/trades' : null, [tab]);

  const activeFilterCount = [debouncedQuery.trim(), rarity, variant, kind, listingKind].filter(Boolean).length;
  const pendingTrades = (trades.data ?? []).filter((trade) => trade.status === 'pending').length;

  function reloadAll() {
    explorer.reload();
    auctions.reload();
    mine.reload();
    trades.reload();
    if (selectedId) detail.reload();
  }

  async function mutate(action: () => Promise<unknown>, successMessage: string, closeDetail = false) {
    setBusy(true);
    try {
      await action();
      toast(successMessage, 'gold');
      play('coin');
      await refresh();
      if (closeDetail) setSelectedId(null);
      reloadAll();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Action impossible.', 'error');
      play('error');
    } finally {
      setBusy(false);
    }
  }

  async function toggleWatch(listing: Listing) {
    try {
      const result = await api.post<{ watched: boolean }>('/market/watch', { targetType: 'listing', targetId: listing.id });
      toast(result.watched ? 'Annonce suivie dans ta liste.' : 'Annonce retirée de ta liste.', result.watched ? 'gold' : 'info');
      explorer.reload();
      detail.reload();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Veille impossible.', 'error');
    }
  }

  function askConfirm(title: string, text: string, label: string, action: () => Promise<void>) {
    setConfirm({ title, text, label, action });
  }

  function resetFilters() {
    setQuery('');
    setRarity('');
    setVariant('');
    setKind('');
    setListingKind('');
    setSort('recent');
    setPage(1);
  }

  function openListing(listing: Listing) {
    setSelectedId(listing.id);
  }

  useEffect(() => {
    const listing = detail.data?.listing;
    if (!listing) return;
    setBidInput(String(nextMinimumBid(listing)));
    setOfferInput(String(Math.max(1, Math.round(listing.price * 0.9))));
  }, [detail.data?.listing.id]);

  const detailListing = detail.data?.listing;
  const canBuy = detailListing?.kind === 'fixed' && !detailListing.mine;
  const canBid = detailListing?.kind === 'auction' && !detailListing.mine;
  const canOffer = detailListing?.kind === 'fixed' && !detailListing.mine && !STATIC_DEMO;

  async function submitBid() {
    if (!detailListing) return;
    const amount = Number(bidInput);
    const minimum = nextMinimumBid(detailListing);
    if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount < minimum) {
      toast(`Enchère minimale : ${minimum.toLocaleString('fr-FR')} coins.`, 'error');
      return;
    }
    await mutate(
      () => api.post(`/market/listings/${detailListing.id}/bids`, { amount }),
      `Enchère de ${amount.toLocaleString('fr-FR')} coins placée.`,
    );
  }

  async function submitOffer() {
    if (!detailListing) return;
    const amount = Number(offerInput);
    if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount < 1) {
      toast('Montant d’offre invalide.', 'error');
      return;
    }
    await mutate(
      () => api.post(`/market/listings/${detailListing.id}/offers`, { amount }),
      `Offre de ${amount.toLocaleString('fr-FR')} coins envoyée.`,
    );
  }

  function buyListing(listing: Listing) {
    askConfirm(
      'Confirmer l’achat',
      `Acheter « ${listing.card.name} » pour ${listing.price.toLocaleString('fr-FR')} coins ? Les coins seront débités immédiatement et la carte transférée dans ton inventaire.`,
      'Acheter la carte',
      async () => mutate(() => api.post(`/market/listings/${listing.id}/buy`), 'Carte achetée. Elle est dans ton inventaire.', true),
    );
  }

  function cancelListing(listing: Listing) {
    askConfirm(
      'Retirer l’annonce',
      `Retirer « ${listing.card.name} » du marché ? Elle restera dans ton inventaire.`,
      'Retirer l’annonce',
      async () => mutate(() => api.del(`/market/listings/${listing.id}`), 'Annonce retirée.', true),
    );
  }

  function acceptOffer(offer: ReceivedOffer) {
    askConfirm(
      'Accepter l’offre',
      `Accepter ${offer.amount.toLocaleString('fr-FR')} coins pour « ${offer.cardName} » ? La carte sera transférée à ${offer.buyer.username} et les frais de 5 % seront déduits.`,
      'Accepter l’offre',
      async () => mutate(() => api.post(`/market/offers/${offer.id}/accept`), 'Offre acceptée. Coins crédités.'),
    );
  }

  function acceptTrade(trade: TradeOffer) {
    askConfirm(
      'Accepter l’échange',
      'Les cartes et les coins listés seront échangés immédiatement. Cette action est définitive.',
      'Accepter l’échange',
      async () => mutate(() => api.post(`/trades/${trade.id}/accept`), 'Échange conclu.'),
    );
  }

  return (
    <div>
      <div className="page-head">
        <div className="row-between wrap">
          <div>
            <div className="eyebrow">Le marché des collectionneurs</div>
            <h1 className="page-title">Marketplace <em>vivante</em></h1>
            <p className="page-sub">
              {STATIC_DEMO
                ? 'Achète et enchéris sur les cartes du marché. Tes achats, tes ventes et tes coins sont sauvegardés dans ce navigateur. Frais de vente : 5 %.'
                : 'Achète, enchéris et négocie avec de vrais collectionneurs. Chaque transaction est atomique et protégée côté serveur. Frais de vente : 5 %.'}
            </p>
          </div>
          <button className="btn btn-ghost" onClick={() => { reloadAll(); toast('Marché actualisé.'); }} disabled={busy}>
            <Icon name="refresh" size={14} /> Actualiser
          </button>
        </div>
      </div>

      <div className="stat-grid" style={{ marginBottom: 24 }}>
        <Stat label="Annonces actives" value={explorer.data ? explorer.data.total.toLocaleString('fr-FR') : '—'} sub="Cartes mises en vente" gold />
        <Stat label="Enchères en cours" value={auctions.data ? auctions.data.total.toLocaleString('fr-FR') : '—'} sub="Offres ouvertes aux collectionneurs" />
        <Stat label="Tes coins" value={(user?.coins ?? 0).toLocaleString('fr-FR')} sub={`${(user?.gems ?? 0)} gems disponibles`} gold />
      </div>

      <Tabs
        items={[
          { key: 'explore', label: 'Explorer', count: explorer.data?.total },
          { key: 'mine', label: 'Mon activité' },
          { key: 'history', label: 'Historique' },
          ...(STATIC_DEMO ? [] : [{ key: 'trades', label: 'Échanges', count: pendingTrades || undefined }]),
        ]}
        active={tab}
        onChange={(key) => setTab(key as Tab)}
      />

      <div style={{ marginTop: 22 }}>
        {tab === 'explore' && (
          <>
            <div className="filters">
              <div className="search-input">
                <Icon name="search" size={15} />
                <input
                  className="input"
                  placeholder="Carte, personnage, univers, vendeur…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <select className="select" style={{ width: 150 }} value={rarity} onChange={(event) => setRarity(event.target.value)} aria-label="Rareté">
                <option value="">Toutes raretés</option>
                {RARITIES.map((item) => <option key={item} value={item}>{RARITY[item].label}</option>)}
              </select>
              <select className="select" style={{ width: 155 }} value={variant} onChange={(event) => setVariant(event.target.value)} aria-label="Édition">
                <option value="">Toutes éditions</option>
                {VARIANTS.map((item) => <option key={item} value={item}>{VARIANT[item].label}</option>)}
              </select>
              <select className="select" style={{ width: 135 }} value={kind} onChange={(event) => setKind(event.target.value)} aria-label="Univers">
                <option value="">Tous univers</option>
                <option value="anime">Anime</option>
                <option value="manga">Manga</option>
                <option value="game">Jeux vidéo</option>
              </select>
              <div className="segmented" role="group" aria-label="Type d’annonce">
                <button className={listingKind === '' ? 'active' : ''} onClick={() => setListingKind('')}>Tout</button>
                <button className={listingKind === 'fixed' ? 'active' : ''} onClick={() => setListingKind('fixed')}>Achat direct</button>
                <button className={listingKind === 'auction' ? 'active' : ''} onClick={() => setListingKind('auction')}>Enchères</button>
              </div>
              <select className="select" style={{ width: 170 }} value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Tri">
                {SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              {activeFilterCount > 0 && (
                <button className="btn btn-sm btn-ghost" onClick={resetFilters}>
                  <Icon name="close" size={12} /> Effacer ({activeFilterCount})
                </button>
              )}
              <span className="filter-count">{explorer.data ? `${explorer.data.total.toLocaleString('fr-FR')} annonce${explorer.data.total > 1 ? 's' : ''}` : ''}</span>
            </div>

            {explorer.loading && !explorer.data && <Loading label="Chargement du marché" />}
            {explorer.error && <ErrorBox message={explorer.error} onRetry={explorer.reload} />}

            {explorer.data && explorer.data.listings.length === 0 && (
              <Empty
                title="Aucune annonce ne correspond"
                text="Élargis tes filtres ou reviens plus tard : le marché change à chaque ouverture de booster."
                action={<button className="btn btn-gold" onClick={resetFilters}>Réinitialiser les filtres</button>}
              />
            )}

            {explorer.data && explorer.data.listings.length > 0 && (
              <div className="market-layout">
                {explorer.data.listings.map((listing) => (
                  <ListingRow
                    key={listing.id}
                    listing={listing}
                    onOpen={() => openListing(listing)}
                    onWatch={() => void toggleWatch(listing)}
                    busy={busy}
                  />
                ))}
              </div>
            )}

            {explorer.data && <Pagination page={explorer.data.pages > 0 ? page : 1} pages={explorer.data.pages} onChange={setPage} />}
          </>
        )}

        {tab === 'mine' && (
          <>
            {mine.loading && !mine.data && <Loading label="Chargement de ton activité" />}
            {mine.error && <ErrorBox message={mine.error} onRetry={mine.reload} />}
            {mine.data && (
              <div className="stack" style={{ gap: 26 }}>
                <section>
                  <div className="row-between" style={{ marginBottom: 12 }}>
                    <h3 className="display" style={{ fontSize: 24 }}>Mes annonces actives</h3>
                    <Link to="/inventory" className="btn btn-sm btn-ghost">Gérer mon inventaire <Icon name="arrowRight" size={13} /></Link>
                  </div>
                  {mine.data.listings.length === 0 ? (
                    <Empty
                      title="Aucune carte en vente"
                      text="Mets une carte de ton inventaire en vente ou aux enchères pour alimenter le marché."
                      action={<Link to="/inventory" className="btn btn-gold">Choisir une carte</Link>}
                    />
                  ) : mine.data.listings.map((listing) => (
                    <ListingRow
                      key={listing.id}
                      listing={listing}
                      onOpen={() => openListing(listing)}
                      onWatch={() => void toggleWatch(listing)}
                      busy={busy}
                      actions={<button className="btn btn-sm btn-danger" disabled={busy} onClick={(event) => { event.stopPropagation(); cancelListing(listing); }}>Retirer</button>}
                    />
                  ))}
                </section>

                <section hidden={STATIC_DEMO}>
                  <h3 className="display" style={{ fontSize: 24, marginBottom: 12 }}>Offres reçues</h3>
                  {mine.data.offers.length === 0 ? (
                    <div className="notice"><Icon name="info" size={15} /> Aucune offre en attente pour le moment.</div>
                  ) : (
                    <div className="stack" style={{ gap: 8 }}>
                      {mine.data.offers.map((offer) => (
                        <div key={offer.id} className="listing-row" style={{ gridTemplateColumns: '36px minmax(0,1fr) auto' }}>
                          <Avatar glyph={offer.buyer.avatar} color={offer.buyer.avatarColor} size="sm" />
                          <div>
                            <div className="listing-name" style={{ fontSize: 16 }}>{offer.cardName}</div>
                            <div className="listing-meta">
                              <span>{offer.buyer.username} propose {offer.amount.toLocaleString('fr-FR')} coins</span>
                              <span className="dim">Prix affiché : {offer.listingPrice.toLocaleString('fr-FR')} · {formatDate(offer.createdAt)}</span>
                            </div>
                          </div>
                          <div className="row" style={{ gap: 6 }}>
                            <button className="btn btn-sm btn-gold" disabled={busy} onClick={() => acceptOffer(offer)}>Accepter</button>
                            <button
                              className="btn btn-sm btn-ghost"
                              disabled={busy}
                              onClick={() => void mutate(() => api.post(`/market/offers/${offer.id}/decline`), 'Offre refusée. Coins remboursés.')}
                            >
                              Refuser
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <div className="grid-2">
                  <section>
                    <h3 className="display" style={{ fontSize: 22, marginBottom: 12 }}>Mes enchères en cours</h3>
                    {mine.data.myBids.length === 0 ? (
                      <div className="notice"><Icon name="gavel" size={15} /> Tu ne mènes aucune enchère.</div>
                    ) : mine.data.myBids.map((bid) => (
                      <div key={`${bid.listing_id}-${bid.amount}`} className="panel panel-pad" style={{ marginBottom: 8 }}>
                        <div className="row-between">
                          <Link to={`/card/${bid.card_id}`} className="strong" style={{ color: RARITY[bid.rarity].color }}>{bid.card_name}</Link>
                          <span className="mono gold">{bid.amount.toLocaleString('fr-FR')} coins</span>
                        </div>
                        <div className="listing-meta">
                          <span>{bid.work_name}</span>
                          <span>{bid.kind === 'auction' ? 'Enchère' : 'Annonce'}</span>
                          <span>{bid.ends_at ? `Se termine dans ${timeLeft(bid.ends_at)}` : 'Sans limite'}</span>
                          <span>Vendeur : {bid.seller}</span>
                        </div>
                      </div>
                    ))}
                  </section>

                  <section>
                    <h3 className="display" style={{ fontSize: 22, marginBottom: 12 }}>Ventes récentes</h3>
                    {mine.data.sold.length === 0 ? (
                      <div className="notice"><Icon name="coin" size={15} /> Aucune vente conclue.</div>
                    ) : mine.data.sold.map((listing) => (
                      <div key={listing.id} className="panel panel-pad" style={{ marginBottom: 8 }}>
                        <div className="row-between">
                          <span className="strong">{listing.card.name}</span>
                          <span className="mono gold">{listing.price.toLocaleString('fr-FR')} coins</span>
                        </div>
                        <div className="listing-meta">
                          <span>Vente conclue — carte transférée à l’acheteur</span>
                          <span>Frais 5 %</span>
                        </div>
                      </div>
                    ))}
                  </section>
                </div>

                <section hidden={STATIC_DEMO}>
                  <h3 className="display" style={{ fontSize: 22, marginBottom: 12 }}>Offres envoyées</h3>
                  {mine.data.offersSent.length === 0 ? (
                    <div className="notice"><Icon name="send" size={15} /> Aucune offre envoyée.</div>
                  ) : (
                    <div className="table-wrap">
                      <table className="data">
                        <thead><tr><th>Carte</th><th>Ton offre</th><th>Prix affiché</th><th>Statut</th><th>Date</th></tr></thead>
                        <tbody>
                          {mine.data.offersSent.map((offer) => (
                            <tr key={offer.id}>
                              <td>{offer.cardName}</td>
                              <td className="mono gold">{offer.amount.toLocaleString('fr-FR')} ◈</td>
                              <td className="mono">{offer.listingPrice.toLocaleString('fr-FR')} ◈</td>
                              <td><span className="tag">{offer.status === 'pending' ? 'En attente' : offer.status === 'accepted' ? 'Acceptée' : offer.status === 'declined' ? 'Refusée' : 'Expirée'}</span></td>
                              <td className="dim">{formatDate(offer.createdAt)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            )}
          </>
        )}

        {tab === 'history' && (
          <>
            {history.loading && !history.data && <Loading label="Chargement des transactions" />}
            {history.error && <ErrorBox message={history.error} onRetry={history.reload} />}
            {history.data && history.data.sales.length === 0 && (
              <Empty title="Aucune vente enregistrée" text="Les transactions réelles du marché apparaîtront ici." />
            )}
            {history.data && history.data.sales.length > 0 && (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr><th>Carte</th><th>Univers</th><th>Acheteur</th><th>Vendeur</th><th>Prix</th><th>Frais</th><th>Date</th></tr>
                  </thead>
                  <tbody>
                    {history.data.sales.map((sale) => (
                      <tr key={sale.id}>
                        <td>
                          {sale.card ? (
                            <Link to={`/card/${sale.card.id}`} style={{ color: sale.card.rarity ? RARITY[sale.card.rarity].color : undefined }}>
                              {sale.card.name}
                            </Link>
                          ) : '—'}
                        </td>
                        <td className="dim">{sale.card?.workName ?? '—'}</td>
                        <td>{sale.buyer}</td>
                        <td>{sale.seller}</td>
                        <td className="mono gold">{sale.price.toLocaleString('fr-FR')} ◈</td>
                        <td className="mono dim">{sale.fee.toLocaleString('fr-FR')} ◈</td>
                        <td className="dim">{formatDate(sale.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {history.data && <Pagination page={historyPage} pages={history.data.pages} onChange={setHistoryPage} />}
          </>
        )}

        {tab === 'trades' && (
          <>
            <div className="notice" style={{ marginBottom: 16 }}>
              <Icon name="swap" size={16} />
              <span>Les échanges sont des propositions directes entre collectionneurs : cartes et coins des deux côtés, validés de façon atomique.</span>
            </div>
            {trades.loading && !trades.data && <Loading label="Chargement des échanges" />}
            {trades.error && <ErrorBox message={trades.error} onRetry={trades.reload} />}
            {trades.data && trades.data.length === 0 && (
              <Empty title="Aucun échange en cours" text="Les propositions d’échange reçues et envoyées apparaîtront ici." />
            )}
            {trades.data && trades.data.map((trade) => (
              <div key={trade.id} className="panel panel-pad panel-corner" style={{ marginBottom: 12 }}>
                <div className="row-between wrap" style={{ marginBottom: 12 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <Avatar glyph={trade.from.avatar} color={trade.from.avatarColor} size="sm" />
                    <Link to={`/u/${trade.from.username}`} className="strong">{trade.from.username}</Link>
                    <Icon name="arrowRight" size={13} style={{ color: 'var(--dim)' }} />
                    <Avatar glyph={trade.to.avatar} color={trade.to.avatarColor} size="sm" />
                    <Link to={`/u/${trade.to.username}`} className="strong">{trade.to.username}</Link>
                    <span className={`tag ${trade.status === 'pending' ? 'rarity-tag' : ''}`} style={{ ['--r' as any]: trade.status === 'pending' ? 'var(--gold)' : 'var(--dim)' }}>
                      {TRADE_STATUS[trade.status] ?? trade.status}
                    </span>
                    <span className="tiny dim">{formatDate(trade.createdAt)}</span>
                  </div>
                  <span className="tiny muted">{trade.mine === 'incoming' ? 'Reçu' : 'Envoyé'}</span>
                </div>

                <div className="grid-2">
                  <div>
                    <div className="tiny dim" style={{ marginBottom: 6 }}>{trade.mine === 'incoming' ? `Proposé par ${trade.from.username}` : 'Tu proposes'}</div>
                    <div className="row wrap" style={{ gap: 6 }}>
                      {trade.offeredCards.map((card) => <TradeCardChip key={card.id} card={card} />)}
                      {trade.offeredCards.length === 0 && <span className="muted small">Aucune carte</span>}
                    </div>
                    {trade.giveCoins > 0 && <div className="small gold" style={{ marginTop: 8 }}>+ {trade.giveCoins.toLocaleString('fr-FR')} coins</div>}
                  </div>
                  <div>
                    <div className="tiny dim" style={{ marginBottom: 6 }}>{trade.mine === 'incoming' ? 'Tu donnes' : `Demandé à ${trade.to.username}`}</div>
                    <div className="row wrap" style={{ gap: 6 }}>
                      {trade.requestedCards.map((card) => <TradeCardChip key={card.id} card={card} />)}
                      {trade.requestedCards.length === 0 && <span className="muted small">Aucune carte</span>}
                    </div>
                    {trade.requestCoins > 0 && <div className="small gold" style={{ marginTop: 8 }}>+ {trade.requestCoins.toLocaleString('fr-FR')} coins</div>}
                  </div>
                </div>

                {trade.status === 'pending' && (
                  <div className="row" style={{ gap: 8, marginTop: 14, justifyContent: 'flex-end' }}>
                    {trade.mine === 'incoming' ? (
                      <>
                        <button className="btn btn-sm btn-gold" disabled={busy} onClick={() => acceptTrade(trade)}>Accepter</button>
                        <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => void mutate(() => api.post(`/trades/${trade.id}/decline`), 'Échange refusé.')}>Refuser</button>
                      </>
                    ) : (
                      <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => void mutate(() => api.post(`/trades/${trade.id}/cancel`), 'Échange annulé.')}>Annuler l’échange</button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </>
        )}
      </div>

      <Modal
        open={selectedId !== null}
        onClose={() => setSelectedId(null)}
        title={detailListing?.card.name ?? 'Annonce'}
        width="wide"
      >
        {detail.loading && !detail.data && <Loading label="Chargement de l’annonce" />}
        {detail.error && <ErrorBox message={detail.error} onRetry={detail.reload} />}
        {detail.data && detailListing && (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'flex-start' }}>
              <div style={{ flex: '0 0 160px' }}>
                <CardThumb card={detailListing.card} width={160} />
              </div>
              <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                <div className="row wrap" style={{ gap: 6, marginBottom: 8 }}>
                  <RarityBadge rarity={detailListing.card.rarity} />
                  <span className="tag">{VARIANT[detailListing.card.variant].label}</span>
                  <span className="tag">{WORK_KIND_LABEL[detailListing.card.workKind]}</span>
                  {detailListing.card.serialMax && <span className="serial-badge">Série limitée / {detailListing.card.serialMax}</span>}
                </div>
                <Link to={`/universe/${detailListing.card.workSlug}`} className="link small">{detailListing.card.workName}</Link>
                {detailListing.card.characterName && (
                  <div className="small muted" style={{ marginTop: 3 }}>
                    <Link to={`/character/${detailListing.card.characterSlug}`} className="link">{detailListing.card.characterName}</Link>
                  </div>
                )}
                <div className="row-between" style={{ marginTop: 14, gap: 12 }}>
                  <div>
                    <div className="tiny dim">Prix demandé</div>
                    <div className="price-big">{detailListing.price.toLocaleString('fr-FR')} ◈</div>
                    <div className="tiny dim">Valeur indicative : {detailListing.card.value.toLocaleString('fr-FR')} coins</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="tiny dim">{detailListing.kind === 'auction' ? 'Enchère actuelle' : 'Vente directe'}</div>
                    <div className="mono" style={{ fontSize: 15, color: 'var(--gold-soft)' }}>
                      {detailListing.kind === 'auction'
                        ? `${(detailListing.highestBid ?? detailListing.price).toLocaleString('fr-FR')} ◈`
                        : 'Immédiate'}
                    </div>
                    <div className="tiny dim">
                      {detailListing.endsAt && detailListing.kind === 'auction' ? `Fin dans ${timeLeft(detailListing.endsAt)}` : `${detailListing.bidsCount} enchère(s)`}
                    </div>
                  </div>
                </div>

                <div className="seller-row">
                  <Avatar glyph={detailListing.seller.avatar} color={detailListing.seller.avatarColor} size="sm" />
                  <div className="grow">
                    <div className="small">
                      Vendeur <Link to={`/u/${detailListing.seller.username}`} className="link">{detailListing.seller.username}</Link>
                      <span className="dim"> · Niveau {detailListing.seller.level ?? '—'}</span>
                    </div>
                    <div className="tiny dim">{detail.data.sellerStats.sales} ventes · {detail.data.sellerStats.revenue.toLocaleString('fr-FR')} coins générés</div>
                  </div>
                  <button className="icon-btn" onClick={() => void toggleWatch(detailListing)} aria-label="Suivre l’annonce" style={{ color: detailListing.watched ? 'var(--gold)' : undefined }}>
                    <Icon name="eye" size={15} />
                  </button>
                </div>
              </div>
            </div>

            <hr className="hairline" />

            <div className="row-between wrap" style={{ gap: 12 }}>
              <div className="row wrap" style={{ gap: 8 }}>
                {!detailListing.mine && (
                  <button className="btn btn-ghost" onClick={() => void toggleWatch(detailListing)}>
                    <Icon name="eye" size={14} /> {detailListing.watched ? 'Ne plus suivre' : 'Suivre'}
                  </button>
                )}
                {detailListing.mine && (
                  <button className="btn btn-danger" disabled={busy} onClick={() => cancelListing(detailListing)}>Retirer l’annonce</button>
                )}
              </div>
              {canBuy && (
                <button className="btn btn-gold btn-lg" disabled={busy} onClick={() => buyListing(detailListing)}>
                  <Icon name="coin" size={15} /> Acheter pour {detailListing.price.toLocaleString('fr-FR')} ◈
                </button>
              )}
            </div>

            {canBid && (
              <div className="panel panel-pad" style={{ marginTop: 14 }}>
                <div className="label" style={{ marginBottom: 8 }}>Placer une enchère</div>
                <div className="row" style={{ gap: 8 }}>
                  <input
                    className="input"
                    type="number"
                    min={nextMinimumBid(detailListing)}
                    step={1}
                    value={bidInput}
                    onChange={(event) => setBidInput(event.target.value)}
                  />
                  <button className="btn btn-gold" disabled={busy} onClick={() => void submitBid()}>Enchérir</button>
                </div>
                <div className="form-hint" style={{ marginTop: 6 }}>
                  Offre minimale : {nextMinimumBid(detailListing).toLocaleString('fr-FR')} coins. Ton offre est mise sous séquestre jusqu’à la fin de l’enchère.
                </div>
              </div>
            )}

            {canOffer && (
              <div className="panel panel-pad" style={{ marginTop: 14 }}>
                <div className="label" style={{ marginBottom: 8 }}>Faire une offre au vendeur</div>
                <div className="row" style={{ gap: 8 }}>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    step={1}
                    value={offerInput}
                    onChange={(event) => setOfferInput(event.target.value)}
                  />
                  <button className="btn btn-ghost" disabled={busy} onClick={() => void submitOffer()}>Envoyer l’offre</button>
                </div>
                <div className="form-hint" style={{ marginTop: 6 }}>L’offre est payée d’avance et remboursée si elle est refusée.</div>
              </div>
            )}

            <hr className="divider" />

            <div className="grid-2">
              <div>
                <div className="label" style={{ marginBottom: 8 }}>Enchères ({detail.data.bids.length})</div>
                {detail.data.bids.length === 0 ? (
                  <div className="small dim">Aucune enchère pour le moment.</div>
                ) : (
                  <div className="stack" style={{ gap: 5 }}>
                    {detail.data.bids.slice(0, 8).map((bid) => (
                      <div key={bid.id} className="row-between" style={{ fontSize: 12 }}>
                        <span className="row" style={{ gap: 7 }}>
                          <Avatar glyph={bid.avatar} color={bid.avatarColor} size="sm" />
                          {bid.bidder}
                          <span className={`tag ${bid.status === 'active' ? 'rarity-tag' : ''}`} style={{ ['--r' as any]: bid.status === 'active' ? 'var(--green)' : 'var(--dim)' }}>{bid.status}</span>
                        </span>
                        <span className="mono gold">{bid.amount.toLocaleString('fr-FR')} ◈</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div hidden={STATIC_DEMO}>
                <div className="label" style={{ marginBottom: 8 }}>Offres ({detail.data.offers.length})</div>
                {detail.data.offers.length === 0 ? (
                  <div className="small dim">Aucune offre reçue.</div>
                ) : (
                  <div className="stack" style={{ gap: 5 }}>
                    {detail.data.offers.slice(0, 8).map((offer) => (
                      <div key={offer.id} className="row-between" style={{ fontSize: 12 }}>
                        <span className="row" style={{ gap: 7 }}>
                          <Avatar glyph={offer.avatar} color={offer.avatarColor} size="sm" />
                          {offer.buyer}
                          <span className="tag">{offer.status}</span>
                        </span>
                        <span className="row" style={{ gap: 8 }}>
                          <span className="mono gold">{offer.amount.toLocaleString('fr-FR')} ◈</span>
                          {detailListing.mine && detailListing.kind === 'fixed' && offer.status === 'pending' && (
                            <button
                              className="btn btn-sm btn-ghost"
                              disabled={busy}
                              onClick={() => askConfirm(
                                'Accepter l’offre',
                                `Accepter ${offer.amount.toLocaleString('fr-FR')} coins pour « ${detailListing.card.name} » ? Les frais de vente de 5 % seront déduits.`,
                                'Accepter',
                                async () => mutate(() => api.post(`/market/offers/${offer.id}/accept`), 'Offre acceptée.'),
                              )}
                            >
                              Accepter
                            </button>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </Modal>

      <Modal open={Boolean(confirm)} onClose={() => setConfirm(null)} title={confirm?.title}>
        <p className="muted" style={{ fontSize: 13, lineHeight: 1.6 }}>{confirm?.text}</p>
        <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 20 }}>
          <button className="btn btn-ghost" onClick={() => setConfirm(null)}>Annuler</button>
          <button
            className="btn btn-gold"
            disabled={busy}
            onClick={() => {
              const action = confirm?.action;
              setConfirm(null);
              if (action) void action();
            }}
          >
            {busy ? 'Traitement…' : (confirm?.label ?? 'Confirmer')}
          </button>
        </div>
      </Modal>
    </div>
  );
}

function ListingRow({ listing, onOpen, onWatch, busy, actions }: {
  listing: Listing;
  onOpen: () => void;
  onWatch: () => void;
  busy: boolean;
  actions?: ReactNode;
}) {
  const currentPrice = listing.kind === 'auction' ? (listing.highestBid ?? listing.price) : listing.price;
  return (
    <div
      className="listing-row"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen();
        }
      }}
      style={{ cursor: 'pointer' }}
    >
      <CardThumb card={listing.card} />
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="listing-name clamp-1">{listing.card.name}</div>
        <div className="listing-sub clamp-1">
          {listing.card.workName}
          {listing.card.characterName ? ` · ${listing.card.characterName}` : ''}
        </div>
        <div className="listing-meta">
          <span className="tag rarity-tag" style={{ ['--r' as any]: RARITY[listing.card.rarity].color }}>{RARITY[listing.card.rarity].label}</span>
          <span>{VARIANT[listing.card.variant].label}</span>
          <span className="row" style={{ gap: 4 }}><Avatar glyph={listing.seller.avatar} color={listing.seller.avatarColor} size="sm" /> {listing.seller.username}</span>
          {listing.kind === 'auction' && (
            <span className="row" style={{ gap: 4 }}><Icon name="clock" size={11} /> {listing.endsAt ? timeLeft(listing.endsAt) : 'Enchère ouverte'}</span>
          )}
          {listing.kind === 'auction' && <span>{listing.bidsCount} enchère{listing.bidsCount > 1 ? 's' : ''}</span>}
          {listing.offersCount > 0 && <span>{listing.offersCount} offre{listing.offersCount > 1 ? 's' : ''}</span>}
          {listing.mine && <span className="gold">Ton annonce</span>}
        </div>
      </div>
      <div className="listing-price">
        <div style={{ textAlign: 'right' }}>
          <div className="tiny dim">{listing.kind === 'auction' ? (listing.highestBid ? 'Meilleure enchère' : 'Mise à prix') : 'Prix direct'}</div>
          <b>{currentPrice.toLocaleString('fr-FR')} ◈</b>
          <div className="tiny dim">valeur {listing.card.value.toLocaleString('fr-FR')}</div>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button
            className="icon-btn"
            style={{ width: 30, height: 30, color: listing.watched ? 'var(--gold)' : undefined }}
            onClick={(event) => { event.stopPropagation(); onWatch(); }}
            disabled={busy}
            aria-label={listing.watched ? 'Ne plus suivre' : 'Suivre l’annonce'}
            title={listing.watched ? 'Ne plus suivre' : 'Suivre'}
          >
            <Icon name="eye" size={14} />
          </button>
          {actions ?? (
            <button
              className="btn btn-sm btn-gold"
              onClick={(event) => { event.stopPropagation(); onOpen(); }}
              disabled={busy}
            >
              {listing.kind === 'auction' ? 'Enchérir' : 'Examiner'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function TradeCardChip({ card }: { card: Card }) {
  return (
    <Link
      to={`/card/${card.id}`}
      className="chip"
      style={{ color: RARITY[card.rarity].color, borderColor: `${RARITY[card.rarity].color}55` }}
      title={`${card.name} · ${RARITY[card.rarity].label}`}
    >
      {card.name}
    </Link>
  );
}
