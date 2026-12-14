import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import type { PackBatchResult, PackCardResult } from '@shared/types';
import { RARITIES, RARITY, formatNumber } from '@shared/config';
import { CardTile } from './CardTile';
import { Crest, Icon } from './ui';
import { useApp } from '../store';
import { cardArtSvg } from '../lib/art';
import { ArtImage } from './ArtImage';
import { SKIP_LABEL, nextSkipTarget, skipTargets } from '../lib/reveal';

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
  const stripRef = useRef<HTMLDivElement>(null);

  // Every card of the batch, from the most common to the rarest, whatever the pack.
  const cards = useMemo<SequenceCard[]>(
    () => batch.packs
      .flatMap((pack, packIndex) => pack.cards.map((item, indexInPack) => ({
        item, packIndex, indexInPack, packSize: pack.cards.length,
      })))
      .sort((a, b) => RARITIES.indexOf(a.item.card.rarity) - RARITIES.indexOf(b.item.card.rarity)),
    [batch],
  );
  const total = cards.length;
  const targets = useMemo(
    () => skipTargets(cards.map((entry) => RARITIES.indexOf(entry.item.card.rarity))),
    [cards],
  );
  const skipTarget = nextSkipTarget(targets, cursor);
  // Keep the thumbnail strip the same width until the last card.
  const stripSize = Math.min(61, total);
  const stripStart = Math.max(0, Math.min(cursor - 30, total - stripSize));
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
  // The summary shows the rarest cards first.
  const summaryCards = useMemo(
    () => [...cards].sort((a, b) => RARITIES.indexOf(b.item.card.rarity) - RARITIES.indexOf(a.item.card.rarity)),
    [cards],
  );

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

  /** Jump straight to a rarity tier and show that card. */
  function jumpTo(target: number) {
    setCursor(target);
    setRevealed(true);
  }

  // Keep the active thumbnail visible in the strip, without moving the page.
  useEffect(() => {
    const strip = stripRef.current;
    const active = strip?.querySelector<HTMLElement>('.reveal-mini.active');
    if (!strip || !active) return;
    strip.scrollLeft = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
  }, [cursor]);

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
        <div className="reveal-loot">
          <div className="reveal-loot-inner" style={{ maxWidth: 1120 }}>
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
            <div className="row" style={{ justifyContent: 'center', marginTop: 20, flexWrap: 'wrap', gap: 10 }}>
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
            <span className="tag" style={{ color: 'var(--gold-soft)' }}>Carte {cursor + 1}/{total}</span>
            <span className="tiny dim mono">· de la plus commune à la plus rare · sceau {current.packIndex + 1}/{packCount}</span>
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

      <div className="reveal-strip" ref={stripRef}>
        <div className="reveal-strip-inner">
        {cards.slice(stripStart, stripStart + stripSize).map((entry, offset) => {
          const visibleIndex = stripStart + offset;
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
      </div>

      <div className="row reveal-actions">
        <button className="btn btn-gold btn-lg reveal-main-btn" onClick={advance}>
          {!revealed ? 'Révéler la carte' : cursor >= total - 1 ? 'Voir le butin' : 'Carte suivante'}
          <Icon name="arrowRight" size={16} />
        </button>
        {skipTarget ? (
          <button
            className="btn btn-ghost btn-lg reveal-skip-btn"
            onClick={() => jumpTo(skipTarget.index)}
            style={{ ['--r' as any]: RARITY[skipTarget.rarity].color }}
          >
            Passer au {SKIP_LABEL[skipTarget.rarity] ?? skipTarget.rarity} <Icon name="arrowRight" size={15} />
          </button>
        ) : (
          <button className="btn btn-ghost btn-lg" onClick={() => setPhase('summary')}>
            Tout révéler <Icon name="arrowRight" size={15} />
          </button>
        )}
      </div>
      <p className="center dim tiny reveal-hint">
        Espace, carte ou bouton pour avancer · Échap pour fermer
      </p>
    </div>,
    document.body,
  );
}
