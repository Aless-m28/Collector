import { memo, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import type { Card } from '@shared/types';
import { RARITY, VARIANT } from '@shared/config';
import { cardArtSvg } from '../lib/art';
import { ArtImage } from './ArtImage';

export interface CardTileProps {
  card: Card;
  count?: number;
  serial?: number | null;
  dim?: boolean;
  onSelect?: (card: Card, event: React.MouseEvent) => void;
  showValue?: boolean;
  className?: string;
  footer?: React.ReactNode;
}

/** A collectible card with a real character image when available, original art otherwise. */
export const CardTile = memo(function CardTile({ card, count, serial, dim, onSelect, showValue = true, className = '', footer }: CardTileProps) {
  const ref = useRef<HTMLAnchorElement>(null);
  const art = useMemo(() => cardArtSvg(card, card.variant === 'fullart'), [card]);
  const rarity = RARITY[card.rarity];

  function handleMove(event: React.PointerEvent) {
    if (event.pointerType === 'touch') return;
    const node = ref.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    node.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    node.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
    node.style.setProperty('--ry', `${((x - 0.5) * 12).toFixed(2)}deg`);
    node.style.setProperty('--rx', `${((0.5 - y) * 12).toFixed(2)}deg`);
  }

  function handleLeave() {
    const node = ref.current;
    if (!node) return;
    node.style.setProperty('--ry', '0deg');
    node.style.setProperty('--rx', '0deg');
  }

  const serialLabel = serial ?? card.serialMax;

  return (
    <Link
      ref={ref}
      to={`/card/${card.id}`}
      className={`tcg ${dim ? 'owned-dim' : ''} ${className}`}
      data-rarity={card.rarity}
      data-variant={card.variant}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      onClick={(event) => {
        if (onSelect) {
          event.preventDefault();
          onSelect(card, event);
        }
      }}
      aria-label={`${card.name}, ${rarity.label}, ${VARIANT[card.variant].label}`}
    >
      <div className="tcg-inner">
        <div className="tcg-art">
          <ArtImage url={card.imageUrl} fallback={art} style={{ objectPosition: 'center top' }} />
        </div>
        <span className="tcg-shine" aria-hidden="true" />
        <div className="tcg-top">
          <span className="tcg-rarity">{rarity.label}</span>
          {serialLabel && <span className="serial-badge">#{String(serialLabel).padStart(3, '0')}{card.serialMax ? `/${card.serialMax}` : ''}</span>}
        </div>
        <div className="tcg-bottom">
          <div className="tcg-name clamp-2">{card.name}</div>
          <div className="tcg-work">{card.workName}</div>
          <div className="tcg-meta">
            <span className="tcg-edition">{VARIANT[card.variant].label}</span>
            {showValue && <span className="tcg-value"><span style={{ color: 'var(--gold)' }}>◈</span>{card.value.toLocaleString('fr-FR')}</span>}
          </div>
        </div>
        {count !== undefined && count > 1 && <span className="tcg-own">×{count}</span>}
        {footer}
      </div>
    </Link>
  );
});

export function CardThumb({ card, width = 74 }: { card: Card; width?: number }) {
  const art = useMemo(() => cardArtSvg(card), [card]);
  return (
    <div className="listing-thumb" style={{ width, ['--r' as any]: RARITY[card.rarity].color }} aria-hidden="true">
      <ArtImage url={card.imageUrl} fallback={art} style={{ objectPosition: 'center top' }} />
    </div>
  );
}
