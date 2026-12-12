import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { PackOpening } from '@shared/types';
import { RARITIES, RARITY } from '@shared/config';
import { CardTile } from './CardTile';
import { Icon } from './ui';
import { useApp } from '../store';
import { formatNumber } from '@shared/config';
import { cardArtSvg } from '../lib/art';
import { ArtImage } from './ArtImage';
import { shouldUseStaticVisuals } from '../lib/webgl';

type Phase = 'card' | 'summary';

export function PackReveal({ opening, onClose, onAgain, busy }: {
  opening: PackOpening;
  onClose: () => void;
  onAgain: () => void;
  busy: boolean;
}) {
  const { play, toast } = useApp();
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>('card');
  const [leaving, setLeaving] = useState(false);
  const [shake, setShake] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const total = opening.cards.length;
  const current = opening.cards[index];
  const rank = current ? RARITIES.indexOf(current.card.rarity) : 0;
  const meta = current ? RARITY[current.card.rarity] : RARITY.common;
  const best = useMemo(() => opening.cards.reduce((max, item) => Math.max(max, RARITIES.indexOf(item.card.rarity)), 0), [opening]);
  const totalValue = useMemo(() => opening.cards.reduce((sum, item) => sum + item.card.value, 0), [opening]);
  const newCount = opening.cards.filter((item) => item.isNew).length;

  useEffect(() => {
    if (rank >= 7) play('divine');
    else if (rank >= 5) play('legendary');
    else if (rank >= 3) play('rare');
    else play('reveal');
    if (rank >= 5) {
      setShake(true);
      const timer = setTimeout(() => setShake(false), 520);
      return () => clearTimeout(timer);
    }
  }, [index, phase, rank, play]);

  useEffect(() => {
    if (phase !== 'card' || rank < 3 || shouldUseStaticVisuals()) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio, 1.5);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.scale(dpr, dpr);
    const colors = [meta.color, '#f4dea0', '#ffffff', ...(rank >= 6 ? ['#8b6bff', '#4fa8ff'] : [])];
    const count = rank >= 7 ? 190 : rank >= 5 ? 130 : 70;
    const particles = Array.from({ length: count }, () => {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.5 + Math.random() * (rank >= 6 ? 9 : 6);
      return {
        x: window.innerWidth / 2, y: window.innerHeight * 0.42,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 1.5,
        size: 1 + Math.random() * 3.4, life: 1, color: colors[Math.floor(Math.random() * colors.length)],
        spin: (Math.random() - 0.5) * 0.2,
      };
    });
    let frame = 0;
    const started = performance.now();
    const draw = (now: number) => {
      const elapsed = (now - started) / 1000;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      for (const particle of particles) {
        particle.x += particle.vx;
        particle.y += particle.vy;
        particle.vy += 0.075;
        particle.vx *= 0.992;
        particle.life = Math.max(0, 1 - elapsed / 2.2);
        ctx.globalAlpha = particle.life;
        ctx.fillStyle = particle.color;
        ctx.shadowColor = particle.color;
        ctx.shadowBlur = rank >= 6 ? 12 : 5;
        ctx.beginPath();
        if (rank >= 5) {
          ctx.save();
          ctx.translate(particle.x, particle.y);
          ctx.rotate(elapsed * 2 + particle.spin);
          ctx.fillRect(-particle.size / 2, -particle.size, particle.size, particle.size * 2.4);
          ctx.restore();
        } else {
          ctx.arc(particle.x, particle.y, particle.size / 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      if (elapsed < 2.3) frame = requestAnimationFrame(draw);
      else ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [index, phase, rank, meta.color]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.code === 'Space' && phase === 'card') {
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

  function advance() {
    if (index >= total - 1) {
      setPhase('summary');
      play('success');
      return;
    }
    setLeaving(true);
    setTimeout(() => {
      setIndex((value) => value + 1);
      setLeaving(false);
    }, 220);
  }

  if (phase === 'summary') {
    return (
      <div className="reveal-layer" style={{ ['--r' as any]: RARITY[RARITIES[best]].color }}>
        <div className="reveal-top">
          <div>
            <div className="eyebrow">Butin de l'ouverture</div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, marginTop: 4 }}>{opening.booster.name}</div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer"><Icon name="close" size={16} /></button>
        </div>
        <div className="reveal-stage" style={{ flex: 'unset', paddingBottom: 12 }}>
          <div style={{ width: 'min(980px, 94vw)' }}>
            <div className="grid-3" style={{ gap: 12, marginBottom: 20 }}>
              <div className="stat"><div className="k">Cartes obtenues</div><div className="v">{total}</div></div>
              <div className="stat"><div className="k">Valeur indicative</div><div className="v gold">{formatNumber(totalValue)}</div></div>
              <div className="stat"><div className="k">Nouvelles cartes</div><div className="v">{newCount} <span className="small muted">/ {total}</span></div></div>
            </div>
            <div className="grid-cards dense" style={{ gridTemplateColumns: `repeat(${Math.min(total, 6)}, minmax(0, 1fr))`, gap: 10 }}>
              {opening.cards.map((item, cardIndex) => (
                <CardTile key={item.userCardId} card={item.card} serial={item.serial} footer={item.isNew ? <span className="tcg-own" style={{ color: 'var(--gold-soft)' }}>NOUVELLE</span> : undefined} onSelect={() => navigate(`/card/${item.card.id}`)} />
              ))}
            </div>
            <div className="row" style={{ justifyContent: 'center', marginTop: 24, flexWrap: 'wrap' }}>
              <button className="btn btn-gold btn-lg" onClick={onAgain} disabled={busy}>
                {busy ? <span className="spinner" /> : <Icon name="pack" size={16} />} Ouvrir un autre booster
              </button>
              <Link to="/collection" className="btn btn-ghost btn-lg" onClick={onClose}>Voir ma collection</Link>
              <button className="btn btn-ghost btn-lg" onClick={onClose}>Fermer</button>
            </div>
            <p className="center dim tiny" style={{ marginTop: 14 }}>Les cartes sont déjà enregistrées sur ton compte.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`reveal-layer ${shake ? 'shake' : ''}`} style={{ ['--r' as any]: meta.color }}>
      <div className="reveal-rays show" style={{ ['--r' as any]: meta.color }} />
      <div className="reveal-aura show" />
      <div className="reveal-top">
        <div>
          <div className="eyebrow">{opening.booster.name}</div>
          <div className="row" style={{ gap: 8, marginTop: 6 }}>
            <div className="reveal-dots">
              {opening.cards.map((item, dotIndex) => (
                <i key={item.userCardId} className={dotIndex < index ? 'done' : dotIndex === index ? 'now' : ''} />
              ))}
            </div>
            <span className="tiny dim mono">{index + 1} / {total}</span>
          </div>
        </div>
        <div className="row">
          <button className="btn btn-sm btn-ghost" onClick={() => setPhase('summary')}>Tout révéler</button>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer"><Icon name="close" size={16} /></button>
        </div>
      </div>

      <div className="reveal-stage">
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20 }}>
          {current && (
            <div key={`${index}-${leaving}`} className={`reveal-card ${leaving ? 'leaving' : ''}`} style={{ ['--r' as any]: meta.color }}>
              <CardTile card={current.card} serial={current.serial} onSelect={(_card, event) => event.preventDefault()} />
            </div>
          )}
          <div className="reveal-caption" style={{ ['--r' as any]: meta.color }}>
            {rank >= 7 && <div className="eyebrow center" style={{ color: meta.color }}>Révélation divine</div>}
            {rank === 6 && <div className="eyebrow center" style={{ color: meta.color }}>Artefact ancien</div>}
            {rank === 5 && <div className="eyebrow center" style={{ color: meta.color }}>Mythe vivant</div>}
            <div className="rname">{current?.card.name}</div>
            <div className="rrarity" style={{ ['--r' as any]: meta.color }}>
              {meta.label} · {current?.card.workName}
              {current?.serial ? ` · #${String(current.serial).padStart(3, '0')}/${current.card.serialMax}` : ''}
            </div>
            <div className="row" style={{ justifyContent: 'center', gap: 8, marginTop: 8 }}>
              {current?.isNew ? <span className="tag" style={{ color: 'var(--green)', borderColor: 'rgba(95,211,155,.4)' }}>Nouvelle carte</span> : <span className="tag">Doublon</span>}
              <span className="tag" style={{ color: 'var(--gold-soft)' }}>◈ {formatNumber(current?.card.value ?? 0)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="reveal-summary">
        {opening.cards.map((item, cardIndex) => {
          const rarity = RARITY[item.card.rarity];
          return (
            <button
              key={item.userCardId}
              className={`reveal-mini ${cardIndex === index ? 'active' : ''} ${cardIndex < index ? 'done' : ''}`}
              style={{ ['--r' as any]: rarity.color, opacity: cardIndex <= index ? 1 : 0.35 }}
              onClick={() => { if (cardIndex > index) setIndex(cardIndex); }}
              aria-label={item.card.name}
            >
              <ArtImage url={item.card.imageUrl} fallback={cardArtSvg(item.card, true)} alt={item.card.name} style={{ objectPosition: 'center top' }} />
            </button>
          );
        })}
      </div>

      <div className="row" style={{ justifyContent: 'center', padding: '0 20px 26px', position: 'relative', zIndex: 6 }}>
        <button className="btn btn-gold btn-lg" onClick={advance} style={{ minWidth: 220 }}>
          {index >= total - 1 ? 'Voir le butin' : 'Carte suivante'}
          <Icon name="arrowRight" size={16} />
        </button>
        {best >= 6 && (
          <button className="btn btn-ghost btn-lg" onClick={onAgain} disabled={busy}>
            <Icon name="refresh" size={15} /> Encore
          </button>
        )}
      </div>
      <p className="center dim tiny" style={{ paddingBottom: 20, position: 'relative', zIndex: 6 }}>
        Espace ou bouton pour révéler · Échap pour fermer
      </p>
      <canvas ref={canvasRef} className="particle-canvas" />
    </div>
  );
}
