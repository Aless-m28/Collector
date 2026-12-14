import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import type { PackBatchResult, PackCardResult } from '@shared/types';
import { RARITIES, RARITY, formatNumber } from '@shared/config';
import { CardTile } from './CardTile';
import { Crest, Icon } from './ui';
import { useApp } from '../store';
import { cardArtSvg } from '../lib/art';
import { ArtImage } from './ArtImage';

interface SequenceCard {
  item: PackCardResult;
  packIndex: number;
  indexInPack: number;
  packSize: number;
}

/**
 * Reveal a batch of already-opened packs one card at a time.
 * The cards are saved on the server before this screen appears.
 */
export function BatchReveal({ batch, onClose, onAgain, canRepeat, busy }: {
  batch: PackBatchResult;
  onClose: () => void;
  onAgain: () => void;
  canRepeat: boolean;
  busy: boolean;
}) {
  const { play, setMusicMood } = useApp();
  const [cursor, setCursor] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [phase, setPhase] = useState<'cards' | 'summary'>('cards');

  const cards = useMemo<SequenceCard[]>(
    () => batch.packs.flatMap((pack, packIndex) => pack.cards.map((item, indexInPack) => ({
      item, packIndex, indexInPack, packSize: pack.cards.length,
    }))),
    [batch],
  );
  const total = cards.length;
  const current = cards[cursor];
  const packCount = batch.packs.length;
  const rank = current ? RARITIES.indexOf(current.item.card.rarity) : 0;
  const meta = current ? RARITY[current.item.card.rarity] : RARITY.common;
  const best = useMemo(
    () => cards.reduce((max, entry) => Math.max(max, RARITIES.indexOf(entry.item.card.rarity)), 0),
    [cards],
  );
  const totalValue = useMemo(() => cards.reduce((sum, entry) => sum + entry.item.card.value, 0), [cards]);
  const newCount = cards.filter((entry) => entry.item.isNew).length;
  const summaryCards = useMemo(() => [...cards].sort((a, b) => RARITIES.indexOf(b.item.card.rarity) - RARITIES.indexOf(a.item.card.rarity)), [cards]);

  useEffect(() => {
    if (phase !== 'cards' || !revealed) return;
    if (rank >= 7) play('divine');
    else if (rank >= 5) play('legendary');
    else if (rank >= 3) play('rare');
    else play('reveal');
  }, [cursor, phase, rank, revealed, play]);

  useEffect(() => {
    setMusicMood('epic');
    return () => setMusicMood('menu');
  }, [setMusicMood]);

  function advance() {
    if (!current) return;
    if (!revealed) {
      setRevealed(true);
      return;
    }
    if (cursor >= total - 1) {
      setPhase('summary');
      play('success');
      return;
    }
    setCursor((value) => value + 1);
    setRevealed(false);
  }

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.code === 'Space' && phase === 'cards') {
        event.preventDefault();
        advance();
      }
    };
    document.addEventListener('keydown', handler);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handler);
      document.body.style.overflow = '';
    };
  });

  if (phase === 'summary' || !current) {
    return createPortal(
      <div className="reveal-layer" style={{ ['--r' as any]: RARITY[RARITIES[best]].color }}>
        <div className="reveal-top">
          <div>
            <div className="eyebrow">Butin de {packCount} sceau{packCount > 1 ? 'x' : ''}</div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, marginTop: 4 }}>{batch.booster.name}</div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer"><Icon name="close" size={16} /></button>
        </div>
        <div className="reveal-stage" style={{ flex: 'unset', paddingBottom: 12 }}>
          <div style={{ width: 'min(1080px, 100%)' }}>
            <div className="grid-3" style={{ gap: 12, marginBottom: 20 }}>
              <div className="stat"><div className="k">Sceaux ouverts</div><div className="v">{packCount}</div></div>
              <div className="stat"><div className="k">Cartes obtenues</div><div className="v">{total}</div></div>
              <div className="stat"><div className="k">Valeur indicative</div><div className="v gold">{formatNumber(totalValue)}</div></div>
            </div>
            <div className="grid-cards dense" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(120px, 100%), 1fr))', gap: 10 }}>
              {summaryCards.map((entry) => (
                <CardTile
                  key={entry.item.userCardId}
                  card={entry.item.card}
                  serial={entry.item.serial}
                  footer={entry.item.isNew ? <span className="tcg-own" style={{ color: 'var(--gold-soft)' }}>NOUVELLE</span> : undefined}
                />
              ))}
            </div>
            <p className="center dim small" style={{ marginTop: 14 }}>
              {newCount} nouvelle{newCount > 1 ? 's' : ''} carte{newCount > 1 ? 's' : ''} sur {total}. Tout est déjà enregistré sur ton compte.
            </p>
            <div className="row" style={{ justifyContent: 'center', marginTop: 20, flexWrap: 'wrap' }}>
              <button className="btn btn-gold btn-lg" onClick={onAgain} disabled={busy || !canRepeat}>
                {busy ? <span className="spinner" /> : <Icon name="pack" size={16} />}
                {canRepeat ? 'Ouvrir encore le maximum' : 'Pas assez pour un autre lot'}
              </button>
              <Link to="/collection" className="btn btn-ghost btn-lg" onClick={onClose}>Voir ma collection</Link>
              <button className="btn btn-ghost btn-lg" onClick={onClose}>Fermer</button>
            </div>
          </div>
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div className="reveal-layer" style={{ ['--r' as any]: meta.color }}>
      <div className="reveal-rays show" style={{ ['--r' as any]: meta.color }} />
      <div className="reveal-aura show" />
      {revealed && <div key={`flash-${cursor}`} className="reveal-flash" aria-hidden="true" />}
      <div className="reveal-top">
        <div>
          <div className="eyebrow">{batch.booster.name} · {batch.openedCount} sceaux</div>
          <div className="row" style={{ gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
            <span className="tag" style={{ color: 'var(--gold-soft)' }}>Sceau {current.packIndex + 1}/{packCount}</span>
            <span className="tiny dim mono">Carte {current.indexInPack + 1}/{current.packSize} de ce sceau</span>
            <span className="tiny dim mono">· {cursor + 1}/{total} au total</span>
          </div>
        </div>
        <div className="row">
          <button className="btn btn-sm btn-ghost" onClick={() => setPhase('summary')}>Voir le butin</button>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer"><Icon name="close" size={16} /></button>
        </div>
      </div>

      <div className="reveal-stage">
        <div className="reveal-focus">
          {revealed ? (
            <div key={`face-${cursor}`} className="reveal-card" style={{ ['--r' as any]: meta.color }}>
              <CardTile card={current.item.card} serial={current.item.serial} onSelect={advance} />
            </div>
          ) : (
            <div key={`back-${cursor}`} className="reveal-card" style={{ ['--r' as any]: '#d4af37' }}>
              <div
                className="card-back"
                role="button"
                tabIndex={0}
                aria-label={`Révéler la carte ${cursor + 1} sur ${total}`}
                onClick={advance}
                onKeyDown={(event) => { if (event.key === 'Enter') advance(); }}
              >
                <Crest size={48} />
                <div className="card-back-title">COLLECTOR</div>
                <div className="card-back-sub">Sceau scellé</div>
                <div className="card-back-hint">Clique pour révéler</div>
              </div>
            </div>
          )}
          <div className="reveal-caption" style={{ ['--r' as any]: meta.color }}>
            {!revealed ? (
              <>
                <div className="eyebrow center">Carte {cursor + 1} sur {total}</div>
                <div className="rname">Carte cachée</div>
                <div className="rrarity">Révèle-la pour découvrir sa rareté.</div>
              </>
            ) : (
              <>
                <div className="rname clamp-2">{current.item.card.name}</div>
                <div className="rrarity" style={{ ['--r' as any]: meta.color }}>
                  {meta.label} · {current.item.card.workName}
                  {current.item.serial ? ` · #${String(current.item.serial).padStart(3, '0')}/${current.item.card.serialMax}` : ''}
                </div>
                <div className="row" style={{ justifyContent: 'center', gap: 8, marginTop: 8 }}>
                  {current.item.isNew
                    ? <span className="tag" style={{ color: 'var(--green)', borderColor: 'rgba(95,211,155,.4)' }}>Nouvelle carte</span>
                    : <span className="tag">Doublon</span>}
                  <span className="tag" style={{ color: 'var(--gold-soft)' }}>◈ {formatNumber(current.item.card.value)}</span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="reveal-summary">
        {cards.slice(Math.max(0, cursor - 30), cursor + 31).map((entry, offset) => {
          const visibleIndex = Math.max(0, cursor - 30) + offset;
          const visible = visibleIndex < cursor || (visibleIndex === cursor && revealed);
          const rarity = RARITY[entry.item.card.rarity];
          return (
            <button
              key={entry.item.userCardId}
              className={`reveal-mini ${visibleIndex === cursor ? 'active' : ''} ${visible ? 'done' : ''}`}
              style={{ ['--r' as any]: visible ? rarity.color : 'rgba(212,175,55,.45)', opacity: visible ? 1 : 0.8 }}
              onClick={() => {
                if (visibleIndex > cursor) return;
                setCursor(visibleIndex);
                setRevealed(true);
              }}
              aria-label={visible ? entry.item.card.name : `Carte ${visibleIndex + 1} cachée`}
              aria-disabled={visibleIndex > cursor}
            >
              {visible
                ? <ArtImage url={entry.item.card.imageUrl} fallback={cardArtSvg(entry.item.card, true)} alt={entry.item.card.name} style={{ objectPosition: 'center top' }} />
                : <span className="reveal-mini-back">◈</span>}
            </button>
          );
        })}
      </div>

      <div className="row reveal-actions">
        <button className="btn btn-gold btn-lg" onClick={advance} style={{ minWidth: 240 }}>
          {!revealed ? 'Révéler la carte' : cursor >= total - 1 ? 'Voir le butin' : 'Carte suivante'}
          <Icon name="arrowRight" size={16} />
        </button>
        <button className="btn btn-ghost btn-lg" onClick={() => setPhase('summary')}>
          Tout révéler
        </button>
      </div>
      <p className="center dim tiny reveal-hint">
        Espace, carte ou bouton pour avancer · Échap pour fermer
      </p>
    </div>,
    document.body,
  );
}
