import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Card, CollectionStats } from '@shared/types';
import { RARITIES, RARITY, formatDate } from '@shared/config';
import { api, useApi, useDebounced, useDocumentTitle } from '../lib/api';
import { useApp } from '../store';
import { CardThumb } from '../components/CardTile';
import { SellModal } from '../components/SellModal';
import { Empty, ErrorBox, Icon, Loading, Pagination, SectionHead, Stat } from '../components/ui';

interface InventoryItem extends Card {
  userCardId: number;
  serial: number | null;
  obtainedAt: string;
  favorite: boolean;
  source: string;
  listing: { id: number; price: number; kind: string; endsAt: string | null } | null;
}

interface InventoryResponse {
  items: InventoryItem[];
  total: number;
  pages: number;
}

export default function InventoryPage() {
  const { refresh, toast, play } = useApp();
  const [q, setQ] = useState('');
  const [rarity, setRarity] = useState('');
  const [state, setState] = useState('');
  const [page, setPage] = useState(1);
  const [sellItem, setSellItem] = useState<InventoryItem | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const debounced = useDebounced(q, 280);
  useDocumentTitle('Inventaire');

  const { data: stats, reload: reloadStats } = useApi<CollectionStats>('/collection/stats');
  const path = `/inventory?q=${encodeURIComponent(debounced)}&rarity=${rarity}&state=${state}&page=${page}&limit=24`;
  const { data, loading, error, reload } = useApi<InventoryResponse>(path, [rarity, state, page, debounced]);

  useEffect(() => { setPage(1); }, [rarity, state, debounced]);

  async function toggleFavorite(item: InventoryItem) {
    try {
      await api.post(`/collection/copy/${item.userCardId}/favorite`);
      reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Action impossible', 'error');
    }
  }

  async function cancel(item: InventoryItem) {
    if (!item.listing) return;
    if (!window.confirm('Retirer cette annonce du marché ?')) return;
    setBusy(item.userCardId);
    try {
      await api.del(`/market/listings/${item.listing.id}`);
      toast('Annonce retirée. La carte est de nouveau disponible.', 'gold');
      reload();
      reloadStats();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Retrait impossible', 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div className="eyebrow">Chaque exemplaire compte</div>
        <h1 className="page-title">Ton <em>inventaire</em></h1>
        <p className="page-sub">Toutes tes cartes, y compris les doublons et les séries numérotées. Vends, protège ou expose tes pièces.</p>
      </div>

      <div className="stat-grid section">
        <Stat label="Exemplaires" value={(stats?.cardsOwned ?? 0).toLocaleString('fr-FR')} sub="Toutes cartes confondues" />
        <Stat label="Valeur totale" value={(stats?.totalValue ?? 0).toLocaleString('fr-FR')} sub="◈ estimation" gold />
        <Stat label="Doublons" value={stats?.duplicates ?? 0} sub="Échangeables" />
        <Stat label="Favoris" value={stats?.favorites ?? 0} sub="Protégés dans ta vitrine" />
      </div>

      <div className="filters">
        <div className="search-input">
          <Icon name="search" size={15} />
          <input className="input" placeholder="Rechercher dans l’inventaire…" value={q} onChange={(event) => setQ(event.target.value)} />
        </div>
        <select className="select" style={{ width: 150 }} value={rarity} onChange={(event) => setRarity(event.target.value)}>
          <option value="">Toutes raretés</option>
          {RARITIES.map((item) => <option key={item} value={item}>{RARITY[item].label}</option>)}
        </select>
        <select className="select" style={{ width: 160 }} value={state} onChange={(event) => setState(event.target.value)}>
          <option value="">Tout état</option>
          <option value="free">Disponibles</option>
          <option value="listed">En vente</option>
        </select>
        <span className="filter-count">{data?.total ?? 0} exemplaires</span>
      </div>

      {loading && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {!loading && !error && (data?.items?.length ?? 0) === 0 && (
        <Empty title="Inventaire vide" text="Aucune carte ne correspond à ces filtres." action={<Link to="/shop" className="btn btn-gold">Ouvrir un booster</Link>} />
      )}

      <div className="stack" style={{ gap: 9 }}>
        {(data?.items ?? []).map((item) => (
          <div key={item.userCardId} className="listing-row" style={{ ['--r' as any]: RARITY[item.rarity].color, gridTemplateColumns: '64px minmax(0,1fr) auto' }}>
            <CardThumb card={item} width={64} />
            <div style={{ minWidth: 0 }}>
              <div className="row wrap" style={{ gap: 8 }}>
                <Link to={`/card/${item.id}`} className="listing-name clamp-1">{item.name}</Link>
                {item.serial && <span className="serial-badge">#{String(item.serial).padStart(3, '0')}{item.serialMax ? `/${item.serialMax}` : ''}</span>}
                {item.favorite && <Icon name="heart" size={12} style={{ color: 'var(--gold)' }} />}
              </div>
              <div className="listing-sub">{item.workName}{item.characterName ? ` · ${item.characterName}` : ''}</div>
              <div className="listing-meta">
                <span className="tag rarity-tag" style={{ ['--r' as any]: RARITY[item.rarity].color }}>{RARITY[item.rarity].label}</span>
                <span>{item.edition}</span>
                <span>Obtenue le {formatDate(item.obtainedAt)}</span>
                {item.listing && <span className="gold">En vente · ◈ {item.listing.price.toLocaleString('fr-FR')}</span>}
              </div>
            </div>
            <div className="listing-price">
              <b>◈ {item.value.toLocaleString('fr-FR')}</b>
              <div className="row" style={{ gap: 5 }}>
                <button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => toggleFavorite(item)} title="Favori">
                  <Icon name="heart" size={13} style={{ color: item.favorite ? 'var(--gold)' : 'var(--muted)' }} />
                </button>
                {item.listing ? (
                  <button className="btn btn-sm btn-danger" onClick={() => cancel(item)} disabled={busy === item.userCardId}>
                    {busy === item.userCardId ? <span className="spinner" /> : 'Retirer'}
                  </button>
                ) : (
                  <button className="btn btn-sm btn-gold" onClick={() => setSellItem(item)}>Vendre</button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      <Pagination page={page} pages={data?.pages ?? 1} onChange={setPage} />

      <SellModal
        open={Boolean(sellItem)}
        onClose={() => setSellItem(null)}
        userCardId={sellItem?.userCardId ?? null}
        cardName={sellItem?.name ?? ''}
        defaultPrice={sellItem?.value ?? 100}
        onDone={() => { reload(); reloadStats(); void refresh(); play('coin'); }}
      />
    </div>
  );
}
