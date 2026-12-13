import { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import type { Character, Work } from '@shared/types';
import { RARITY, VARIANT } from '@shared/config';
import { characterArtSvg, workArtSvg } from '../lib/art';
import { ArtImage } from './ArtImage';

/* ---------------- Icons ---------------- */
const ICONS: Record<string, React.ReactNode> = {
  home: <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M9.5 21v-6h5v6" /></>,
  compass: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></>,
  cards: <><rect x="3" y="6" width="11" height="15" rx="1.6" /><rect x="9" y="3" width="11" height="15" rx="1.6" /></>,
  grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
  shop: <><path d="M4 8h16l-1.4 12H5.4z" /><path d="M8 8V6a4 4 0 0 1 8 0v2" /></>,
  pack: <><path d="M5 3h14v18l-7-3-7 3z" /><path d="M9 8h6" /><path d="M9 12h6" /></>,
  market: <><path d="M3 21h18" /><path d="M5 21V10l7-6 7 6v11" /><path d="M9 21v-6h6v6" /><path d="M9 10h.01M15 10h.01" /></>,
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.2" /></>,
  trophy: <><path d="M8 4h8v5a4 4 0 0 1-8 0z" /><path d="M8 6H4v2a4 4 0 0 0 4 4M16 6h4v2a4 4 0 0 1-4 4" /><path d="M12 13v4M8 21h8M10 21v-2h4v2" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /><path d="M8 14h2M14 14h2M8 17h2" /></>,
  star: <><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.4l6.1-.9z" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></>,
  settings: <><circle cx="12" cy="12" r="3.2" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
  shield: <><path d="M12 3 4.5 6v6c0 5 3.5 8 7.5 9 4-1 7.5-4 7.5-9V6z" /><path d="m9 12 2 2 4-4" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  bell: <><path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
  volume: <><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a9 9 0 0 1 0 12" /></>,
  volumeOff: <><path d="M4 9v6h4l5 4V5L8 9z" /><path d="m17 9 5 6M22 9l-5 6" /></>,
  music: <><path d="M9 18V5l10.5-2v13" /><ellipse cx="6.4" cy="18" rx="2.7" ry="2.4" /><ellipse cx="16.9" cy="16" rx="2.7" ry="2.4" /></>,
  musicOff: <><path d="M9 18V5l10.5-2v13" /><ellipse cx="6.4" cy="18" rx="2.7" ry="2.4" /><ellipse cx="16.9" cy="16" rx="2.7" ry="2.4" /><path d="m3 3 18 18" /></>,
  coin: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5v9M9.5 10h4a1.7 1.7 0 0 1 0 3.4h-3a1.7 1.7 0 0 0 0 3.4h4" /></>,
  gem: <><path d="m12 2.5 7 5.5-7 13.5L5 8z" /><path d="M5 8h14M9.5 8 12 21.5 14.5 8M12 2.5 9.5 8l2.5 13.5L14.5 8z" /></>,
  arrowRight: <><path d="M4 12h16M14 6l6 6-6 6" /></>,
  arrowLeft: <><path d="M20 12H4M10 6l-6 6 6 6" /></>,
  close: <><path d="M6 6l12 12M18 6 6 18" /></>,
  check: <><path d="m5 12 4.5 4.5L19 7" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  minus: <><path d="M5 12h14" /></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /><path d="M12 14v3" /></>,
  heart: <><path d="M12 20s-7-4.4-7-9.5A3.9 3.9 0 0 1 12 7a3.9 3.9 0 0 1 7 3.5C19 15.6 12 20 12 20z" /></>,
  eye: <><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" /><circle cx="12" cy="12" r="2.6" /></>,
  gavel: <><path d="m4 21 8-8M7 12l5-5M10 3l8 8M14 7l3-3M17 10l3-3" /><path d="m14 17 5-5" /></>,
  refresh: <><path d="M20 11a8 8 0 1 0-2.4 6.6" /><path d="M20 4v7h-7" /></>,
  filter: <><path d="M3 5h18l-7 8v6l-4 2v-8z" /></>,
  chevronDown: <><path d="m6 9 6 6 6-6" /></>,
  chevronLeft: <><path d="m15 5-7 7 7 7" /></>,
  chevronRight: <><path d="m9 5 7 7-7 7" /></>,
  sparkle: <><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" /><circle cx="12" cy="12" r="2.4" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  alert: <><path d="M12 3 2.5 20h19z" /><path d="M12 9v5M12 17h.01" /></>,
  trash: <><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14" /><path d="M10 11v6M14 11v6" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5.5l3.5 2" /></>,
  flame: <><path d="M12 22c4 0 7-2.7 7-6.5 0-4.5-4-6.5-4-10.5 0 0-2 1-2 4 0-1.5-2-3-2-3-2.5 2-6 5.5-6 10 0 3.8 3 6 7 6z" /><path d="M12 22c-2 0-3.5-1.4-3.5-3.4 0-2.2 2-3.6 3.5-5.1 1.5 1.5 3.5 2.9 3.5 5.1 0 2-1.5 3.4-3.5 3.4z" /></>,
  edit: <><path d="M4 20h4L20 8l-4-4L4 16z" /><path d="m13 7 4 4" /></>,
  download: <><path d="M12 3v12M7 11l5 5 5-5" /><path d="M4 21h16" /></>,
  menu: <><path d="M3 6h18M3 12h18M3 18h18" /></>,
  users: <><circle cx="9" cy="8" r="3.4" /><path d="M2.5 20c0-3.7 2.9-6 6.5-6s6.5 2.3 6.5 6" /><path d="M16 5.2A3.4 3.4 0 0 1 16 12M18 14.2c2.2.6 3.5 2.5 3.5 5.8" /></>,
  send: <><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z" /></>,
  swap: <><path d="M4 8h13l-3-3M20 16H7l3 3" /></>,
  crown: <><path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z" /><path d="M5 19h14" /></>,
  logout: <><path d="M9 4H4v16h5" /><path d="M16 8l4 4-4 4M20 12H9" /></>,
  external: <><path d="M14 4h6v6M20 4 10 14" /><path d="M19 13v7H4V5h7" /></>,
  chart: <><path d="M4 20V4M4 20h16" /><path d="m7 15 4-5 3 3 5-7" /></>,
  book: <><path d="M4 4h7a3 3 0 0 1 3 3v14a3 3 0 0 0-3-3H4z" /><path d="M20 4h-3a3 3 0 0 0-3 3v14a3 3 0 0 1 3-3h3z" /></>,
};

export function Icon({ name, size = 18, className, style }: { name: keyof typeof ICONS | string; size?: number; className?: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6"
      strokeLinecap="round" strokeLinejoin="round" className={className} style={style} aria-hidden="true">
      {ICONS[name] ?? ICONS.sparkle}
    </svg>
  );
}

export function Crest({ size = 38 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size * 1.14} className="brand-mark" aria-hidden="true">
      <defs>
        <linearGradient id="crestGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe9a8" /><stop offset=".5" stopColor="#d4af37" /><stop offset="1" stopColor="#8a6a1f" />
        </linearGradient>
      </defs>
      <path d="M32 5l20 11v19c0 13-10 20-20 23-10-3-20-10-20-23V16z" fill="#08080b" stroke="url(#crestGold)" strokeWidth="2" />
      <path d="M32 10l15.5 8.6v16.1c0 9.9-7.5 15.9-15.5 18.7-8-2.8-15.5-8.8-15.5-18.7V18.6z" fill="none" stroke="url(#crestGold)" strokeWidth=".7" opacity=".5" />
      <circle cx="32" cy="31" r="8.4" fill="none" stroke="url(#crestGold)" strokeWidth="2" />
      <circle cx="32" cy="31" r="2.2" fill="url(#crestGold)" />
      <path d="M32 17.5v5M32 39.5v5M18.5 31h5M40.5 31h5" stroke="url(#crestGold)" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M22 48.5c3 1.6 6.5 2.6 10 3 3.5-.4 7-1.4 10-3" fill="none" stroke="url(#crestGold)" strokeWidth="1" opacity=".7" />
    </svg>
  );
}

/* ---------------- Small building blocks ---------------- */
export function Avatar({ user, name, color, glyph, size = 'md' }: {
  user?: { avatar: string; avatarColor?: string; username?: string } | null;
  name?: string; color?: string; glyph?: string; size?: 'sm' | 'md' | 'lg' | 'xl' | '';
}) {
  const initial = glyph ?? user?.avatar ?? (name ?? user?.username ?? '?').slice(0, 1).toUpperCase();
  return (
    <span className={`avatar ${size}`} style={{ ['--av' as any]: color ?? user?.avatarColor ?? '#d4af37' }}>
      {initial}
    </span>
  );
}

export function RarityBadge({ rarity }: { rarity: keyof typeof RARITY }) {
  const meta = RARITY[rarity];
  return <span className="tag rarity-tag" style={{ ['--r' as any]: meta.color }}>{meta.label}</span>;
}

export function VariantBadge({ variant }: { variant: keyof typeof VARIANT }) {
  return <span className="tag">{VARIANT[variant].label}</span>;
}

export function Progress({ value, max = 100, tone, size }: { value: number; max?: number; tone?: 'gold' | 'violet' | 'green'; size?: 'lg' }) {
  const percent = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  return (
    <div className={`progress ${tone === 'violet' ? 'violet' : tone === 'green' ? 'green' : ''} ${size === 'lg' ? 'lg' : ''}`}>
      <span style={{ width: `${percent}%` }} />
    </div>
  );
}

export function Stat({ label, value, sub, gold }: { label: string; value: React.ReactNode; sub?: React.ReactNode; gold?: boolean }) {
  return (
    <div className="stat">
      <div className="k">{label}</div>
      <div className={`v ${gold ? 'gold' : ''}`}>{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

export function SectionHead({ eyebrow, title, sub, action }: { eyebrow?: string; title: React.ReactNode; sub?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="section-head">
      <div>
        {eyebrow && <div className="eyebrow" style={{ marginBottom: 7 }}>{eyebrow}</div>}
        <h2>{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Empty({ title, text, action, emblem = '◈' }: { title: string; text?: string; action?: React.ReactNode; emblem?: string }) {
  return (
    <div className="empty">
      <div className="emblem">{emblem}</div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Loading({ label = 'Chargement du multivers' }: { label?: string }) {
  return (
    <div className="loading-block">
      <div className="spinner" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="form-error" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
      <span>{message}</span>
      {onRetry && <button className="btn btn-sm btn-ghost" onClick={onRetry}>Réessayer</button>}
    </div>
  );
}

export function Pagination({ page, pages, onChange }: { page: number; pages: number; onChange: (page: number) => void }) {
  if (pages <= 1) return null;
  const items: number[] = [];
  const start = Math.max(1, page - 2);
  const end = Math.min(pages, start + 4);
  for (let i = start; i <= end; i++) items.push(i);
  return (
    <div className="pagination">
      <button disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Page précédente"><Icon name="chevronLeft" size={14} /></button>
      {items.map((item) => (
        <button key={item} className={item === page ? 'active' : ''} onClick={() => onChange(item)}>{item}</button>
      ))}
      <button disabled={page >= pages} onClick={() => onChange(page + 1)} aria-label="Page suivante"><Icon name="chevronRight" size={14} /></button>
    </div>
  );
}

/* ---------------- Modal ---------------- */
export function Modal({ open, onClose, title, children, footer, width = 'normal' }: {
  open: boolean; onClose: () => void; title?: React.ReactNode; children: React.ReactNode;
  footer?: React.ReactNode; width?: 'normal' | 'wide' | 'xwide';
}) {
  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handler);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className={`modal ${width === 'wide' ? 'wide' : width === 'xwide' ? 'xwide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          <div className="modal-title">{title}</div>
          <button className="modal-close" onClick={onClose} aria-label="Fermer"><Icon name="close" size={15} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/* ---------------- Tabs ---------------- */
export function Tabs({ items, active, onChange }: { items: { key: string; label: React.ReactNode; count?: number }[]; active: string; onChange: (key: string) => void }) {
  return (
    <div className="tabs">
      {items.map((item) => (
        <button key={item.key} className={`tab ${active === item.key ? 'active' : ''}`} onClick={() => onChange(item.key)}>
          {item.label}{item.count !== undefined ? ` · ${item.count}` : ''}
        </button>
      ))}
    </div>
  );
}

/* ---------------- Charts ---------------- */
export function PriceChart({ points, color = '#d4af37', height = 140 }: { points: { price: number; createdAt: string }[]; color?: string; height?: number }) {
  const path = useMemo(() => {
    if (!points.length) return null;
    const values = points.slice(0, 24).reverse().map((p) => p.price);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;
    const width = 100;
    const coords = values.map((value, index) => {
      const x = values.length === 1 ? width / 2 : (index / (values.length - 1)) * width;
      const y = 90 - ((value - min) / range) * 75;
      return [x, y] as const;
    });
    const line = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`).join(' ');
    const area = `${line} L100 100 L0 100 Z`;
    return { line, area, min, max };
  }, [points]);

  if (!path) return null;
  return (
    <div className="chart-box" style={{ height }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ width: '100%', height: '100%' }}>
        <defs>
          <linearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity=".22" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[25, 50, 75].map((y) => <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="rgba(255,255,255,.06)" strokeWidth=".4" />)}
        <path d={path.area} fill="url(#chartFill)" />
        <path d={path.line} fill="none" stroke={color} strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="row-between small muted mono" style={{ marginTop: 4 }}>
        <span>{path.min.toLocaleString('fr-FR')}</span>
        <span>{path.max.toLocaleString('fr-FR')}</span>
      </div>
    </div>
  );
}

/* ---------------- Universe & character tiles ---------------- */
export function WorkTile({ work, percent, dense }: { work: Work; percent?: number; dense?: boolean }) {
  const art = useMemo(() => workArtSvg(work.slug, work.palette, work.glyph, work.kind), [work]);
  const completion = percent ?? (work.totalCards ? (work.ownedCards / work.totalCards) * 100 : 0);
  return (
    <Link to={`/universe/${work.slug}`} className="work-tile" style={{ ['--wc' as any]: work.palette.primary }}>
      <div className="art"><ArtImage url={work.imageUrl} fallback={art} alt={work.name} /></div>
      <div className="glyph">{work.glyph}</div>
      {work.favorite && <span className="fav on"><Icon name="star" size={13} /></span>}
      <div className="info">
        <div className="kind">{work.kind === 'game' ? 'Jeu vidéo' : work.kind}</div>
        <h3 className="clamp-1">{work.name}</h3>
        {!dense && (
          <div className="work-progress">
            <Progress value={completion} />
            <span>{Math.round(completion)}%</span>
          </div>
        )}
      </div>
    </Link>
  );
}

export function CharacterTile({ character }: { character: Character }) {
  const art = useMemo(() => characterArtSvg(character.slug, character.palette, character.glyph, character.work.kind), [character]);
  return (
    <Link to={`/character/${character.slug}`} className="character-tile">
      <div className="character-orb"><ArtImage url={character.imageUrl} fallback={art} alt={character.name} style={{ objectPosition: 'center 20%' }} /></div>
      <div>
        <div className="name">{character.name}</div>
        <div className="origin">{character.work.name}</div>
      </div>
      <div className="count">{character.ownedCards}/{character.cardCount} cartes</div>
    </Link>
  );
}

export function RarityLegend({ odds }: { odds: Record<string, number> }) {
  const total = Object.values(odds).reduce((sum, value) => sum + value, 0) || 1;
  return (
    <div className="odds-row">
      {Object.entries(odds).filter(([, value]) => value > 0).map(([rarity, value]) => (
        <span key={rarity} className="odds-chip" style={{ ['--r' as any]: (RARITY as any)[rarity]?.color }}>
          {(RARITY as any)[rarity]?.short ?? '?'} {((value / total) * 100).toFixed(value / total < 0.01 ? 2 : 1)}%
        </span>
      ))}
    </div>
  );
}

export function CoinAmount({ value }: { value: number }) {
  return <span className="price-pill"><span className="coin">◈</span>{Math.round(value).toLocaleString('fr-FR')}</span>;
}

export function GemAmount({ value }: { value: number }) {
  return <span className="price-pill"><span className="gem">◇</span>{Math.round(value).toLocaleString('fr-FR')}</span>;
}

export function KeyHint({ children }: { children: React.ReactNode }) {
  return <span className="kbd">{children}</span>;
}

export function SkeletonCards({ count = 12 }: { count?: number }) {
  return <div className="grid-cards">{Array.from({ length: count }).map((_, index) => <div key={index} className="card-skeleton" />)}</div>;
}
