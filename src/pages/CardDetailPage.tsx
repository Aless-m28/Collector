import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Card } from '@shared/types';
import { RARITY, VARIANT, formatDate, timeLeft } from '@shared/config';
import { api, useApi, useDocumentTitle } from '../lib/api';
import { STATIC_DEMO } from '../lib/staticData';
import { useApp } from '../store';
import { Card3D } from '../components/Card3D';
import { SellModal } from '../components/SellModal';
import { shouldUseStaticVisuals } from '../lib/webgl';
import { imageCredit } from '../lib/images';
import { Empty, ErrorBox, Icon, Loading, PriceChart, Progress, SectionHead } from '../components/ui';

interface Copy {
  userCardId: number;
  serial: number | null;
  obtainedAt: string;
  favorite: boolean;
  source: string;
  listing: { id: number; price: number; kind: string; endsAt: string | null } | null;
}

interface CardDetail {
  card: Card;
  owners: number;
  issued: number;
  copies: Copy[];
  priceHistory: { price: number; kind: string; createdAt: string }[];
  listings: { id: number; price: number; kind: string; ends_at: string | null; seller: string }[];
  watched: boolean;
}

export default function CardDetailPage() {
  const { id = '' } = useParams();
  const { refresh, toast, play, user } = useApp();
  const { data, loading, error, reload } = useApi<CardDetail>(id ? `/cards/${id}` : null, [id]);
  const [watched, setWatched] = useState<boolean | null>(null);
  const [sellFor, setSellFor] = useState<Copy | null>(null);
  const [busy, setBusy] = useState(false);
  useDocumentTitle(data?.card.name ?? 'Carte');

  if (loading) return <Loading label="Révélation de la carte" />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Empty title="Carte introuvable" text="Cette carte n’existe pas dans le catalogue." action={<Link to="/catalog" className="btn btn-ghost">Explorer</Link>} />;

  const { card } = data;
  const staticVisuals = STATIC_DEMO || shouldUseStaticVisuals(Boolean(user?.settings?.reducedMotion));
  const rarity = RARITY[card.rarity];
  const isWatched = watched ?? data.watched;
  const freeCopies = data.copies.filter((copy) => !copy.listing);

  async function toggleWatch() {
    try {
      const result = await api.post<{ watched: boolean }>('/market/watch', { targetType: 'card', targetId: card.id });
      setWatched(result.watched);
      toast(result.watched ? 'Carte suivie. Tu verras ses annonces et tendances.' : 'Carte retirée de la veille.', 'gold');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Action impossible', 'error');
    }
  }

  async function toggleCardFavorite() {
    try {
      await api.post(`/collection/favorite-card/${card.id}`);
      reload();
      toast('Favori mis à jour.', 'gold');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Carte non possédée', 'error');
    }
  }

  async function toggleCopyFavorite(copy: Copy) {
    try {
      await api.post(`/collection/copy/${copy.userCardId}/favorite`);
      reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Action impossible', 'error');
    }
  }

  async function buy(listingId: number, price: number) {
    if (!window.confirm(`Acheter cette carte pour ${price.toLocaleString('fr-FR')} coins ?`)) return;
    setBusy(true);
    try {
      await api.post(`/market/listings/${listingId}/buy`);
      toast(`Achat confirmé pour ${price.toLocaleString('fr-FR')} coins.`, 'gold');
      play('coin');
      await refresh();
      reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Achat impossible', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function cancelListing(listingId: number) {
    if (!window.confirm('Retirer cette annonce du marché ?')) return;
    setBusy(true);
    try {
      await api.del(`/market/listings/${listingId}`);
      toast('Annonce retirée.', 'gold');
      reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Retrait impossible', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="row-between wrap" style={{ marginBottom: 16 }}>
        <div className="row" style={{ gap: 8 }}>
          <Link to={STATIC_DEMO ? '/catalog' : '/collection'} className="btn btn-sm btn-ghost"><Icon name="arrowLeft" size={14} /> {STATIC_DEMO ? 'Catalogue' : 'Collection'}</Link>
          <Link to={`/universe/${card.workSlug}`} className="btn btn-sm btn-ghost">{card.workName}</Link>
          {card.characterSlug && <Link to={`/character/${card.characterSlug}`} className="btn btn-sm btn-ghost">{card.characterName}</Link>}
        </div>
        <span className="tag" style={{ color: rarity.color, borderColor: `${rarity.color}55`, background: `${rarity.color}12` }}>{rarity.label}</span>
      </div>

      <div className="detail-grid">
        <div className="card-stage">
          <Card3D card={card} staticArt={staticVisuals} />
          <div className="row-between" style={{ marginTop: 12 }}>
            <span className="stage-hint" style={{ position: 'static' }}>{staticVisuals ? (card.imageUrl ? 'Image libre de droits · édition collector' : 'Illustration originale · édition collector') : 'Glisse pour tourner · vue 3D temps réel'}</span>
            {STATIC_DEMO ? (
              <span className="tag"><Icon name="lock" size={13} /> Lecture seule</span>
            ) : (
              <button className={`btn btn-sm ${isWatched ? 'btn-gold' : 'btn-ghost'}`} onClick={toggleWatch}>
                <Icon name="eye" size={14} /> {isWatched ? 'Suivie' : 'Suivre'}
              </button>
            )}
          </div>
          <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)', marginTop: 16 }}>
            <div className="stat"><div className="k">Possesseurs</div><div className="v">{data.owners}</div></div>
            <div className="stat"><div className="k">Exemplaires</div><div className="v">{data.issued}{card.serialMax ? <span className="small dim">/{card.serialMax}</span> : ''}</div></div>
            <div className="stat"><div className="k">Édition</div><div className="v" style={{ fontSize: 16, paddingTop: 6 }}>{VARIANT[card.variant].label}</div></div>
          </div>
        </div>

        <div>
          <div className="detail-head">
            <div className="eyebrow">{card.workName} · {card.edition}</div>
            <h1>{card.name}</h1>
            <div className="detail-meta">
              <span className="tag" style={{ color: rarity.color, borderColor: `${rarity.color}55` }}>{rarity.label}</span>
              <span className="tag">{VARIANT[card.variant].label}</span>
              {card.serialMax && <span className="tag" style={{ color: 'var(--gold-soft)' }}>Série limitée {card.serialMax}</span>}
              {STATIC_DEMO ? <span className="tag"><Icon name="lock" size={12} /> Démo statique</span> : <span className="tag">{data.copies.length > 0 ? `Possédée ×${data.copies.length}` : 'Non possédée'}</span>}
              {card.imageUrl && (card.imageSource ? (
                <a className="tag" href={card.imageSource} target="_blank" rel="noreferrer" title="Voir la source et la licence de l’image">Image · {card.imageCredit || imageCredit(card.imageUrl)}</a>
              ) : (
                <span className="tag">Image · {card.imageCredit || imageCredit(card.imageUrl)}</span>
              ))}
            </div>
            <p className="muted" style={{ lineHeight: 1.7 }}>{card.description}</p>
          </div>

          <div className="panel panel-pad" style={{ marginTop: 18 }}>
            <div className="row-between wrap" style={{ gap: 12 }}>
              <div>
                <div className="eyebrow">Valeur indicative</div>
                <div className="price-big">◈ {card.value.toLocaleString('fr-FR')}</div>
                <p className="tiny dim">Estimation interne, mise à jour par la rareté, l’édition et la popularité. Les prix du marché sont libres.</p>
              </div>
              {!STATIC_DEMO && (
                <div className="row" style={{ gap: 8 }}>
                  <button className="btn btn-ghost btn-sm" onClick={toggleCardFavorite} disabled={data.copies.length === 0}><Icon name="heart" size={14} /> Favori</button>
                  {freeCopies.length > 0 && <button className="btn btn-gold btn-sm" onClick={() => setSellFor(freeCopies[0])}><Icon name="market" size={14} /> Vendre</button>}
                </div>
              )}
            </div>
            <hr className="divider" />
            <div className="kv"><span className="k">Univers</span><Link to={`/universe/${card.workSlug}`} className="v link">{card.workName}</Link></div>
            {card.characterName && <div className="kv"><span className="k">Personnage</span><Link to={`/character/${card.characterSlug}`} className="v link">{card.characterName}</Link></div>}
            <div className="kv"><span className="k">Date d’obtention</span><span className="v">{data.copies[0]?.obtainedAt ? formatDate(data.copies[0].obtainedAt) : '—'}</span></div>
            <div className="kv"><span className="k">Numéros de série</span><span className="v">{data.copies.filter((copy) => copy.serial).map((copy) => `#${copy.serial}`).join(', ') || 'Non numérotée'}</span></div>
          </div>

          {data.copies.length > 0 && (
            <div className="panel panel-pad" style={{ marginTop: 16 }}>
              <div className="row-between" style={{ marginBottom: 10 }}>
                <div className="eyebrow">Tes exemplaires</div>
                <span className="badge-count">{data.copies.length}</span>
              </div>
              <div className="copy-list">
                {data.copies.map((copy) => (
                  <div key={copy.userCardId} className="copy-row">
                    <div className="row" style={{ gap: 8 }}>
                      <button className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => toggleCopyFavorite(copy)} title="Favori">
                        <Icon name="heart" size={12} style={{ color: copy.favorite ? 'var(--gold)' : 'var(--dim)' }} />
                      </button>
                      <span className="mono">{copy.serial ? `#${String(copy.serial).padStart(3, '0')}` : 'Non numérotée'}</span>
                      <span className="dim tiny">obtenue le {formatDate(copy.obtainedAt)}</span>
                    </div>
                    <div className="row" style={{ gap: 6 }}>
                      {copy.listing ? (
                        <>
                          <span className="tag" style={{ color: 'var(--gold-soft)' }}>En vente · ◈ {copy.listing.price.toLocaleString('fr-FR')}</span>
                          <button className="btn btn-sm btn-danger" onClick={() => cancelListing(copy.listing!.id)} disabled={busy}>Retirer</button>
                        </>
                      ) : (
                        <button className="btn btn-sm btn-ghost" onClick={() => setSellFor(copy)}>Vendre</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {data.listings.length > 0 && (
            <div className="panel panel-pad" style={{ marginTop: 16 }}>
              <div className="eyebrow" style={{ marginBottom: 10 }}>En vente sur le marché</div>
              <div className="copy-list">
                {data.listings.map((listing) => (
                  <div key={listing.id} className="copy-row">
                    <div>
                      <span className="mono gold">◈ {listing.price.toLocaleString('fr-FR')}</span>
                      <span className="dim tiny" style={{ marginLeft: 8 }}>par {listing.seller}{listing.kind === 'auction' ? ` · fin ${timeLeft(listing.ends_at ?? '')}` : ''}</span>
                    </div>
                    {listing.kind === 'fixed'
                      ? <button className="btn btn-sm btn-gold" onClick={() => buy(listing.id, listing.price)} disabled={busy}>Acheter</button>
                      : <Link to="/market" className="btn btn-sm btn-ghost">Enchérir</Link>}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="panel panel-pad" style={{ marginTop: 16 }}>
            <div className="row-between">
              <div className="eyebrow">Historique des prix</div>
              <span className="tiny dim">{data.priceHistory.length} point{data.priceHistory.length > 1 ? 's' : ''}</span>
            </div>
            <PriceChart points={data.priceHistory} color={rarity.color} />
            <div className="row wrap" style={{ gap: 6 }}>
              {data.priceHistory.slice(0, 4).map((point, index) => (
                <span key={index} className="tag">◈ {point.price.toLocaleString('fr-FR')} · {point.kind}</span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <SellModal
        open={Boolean(sellFor)}
        onClose={() => setSellFor(null)}
        userCardId={sellFor?.userCardId ?? null}
        cardName={card.name}
        defaultPrice={card.value}
        onDone={() => { reload(); void refresh(); }}
      />
    </div>
  );
}
