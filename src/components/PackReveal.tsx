import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import type { PackOpening } from '@shared/types';
import { RARITIES, RARITY } from '@shared/config';
import { CardTile } from './CardTile';
import { Crest, Icon } from './ui';
import { useApp } from '../store';
import { formatNumber } from '@shared/config';
import { cardArtSvg } from '../lib/art';
import { ArtImage } from './ArtImage';
import { shouldUseStaticVisuals } from '../lib/webgl';
import { RarityCinematic } from './Cinematic';
import { SKIP_LABEL, nextSkipTarget, skipTargets } from '../lib/reveal';

type Phase = 'card' | 'summary';

function rankOf(item: PackOpening['cards'][number]): number {
  return RARITIES.indexOf(item.card.rarity);
}

export function PackReveal({ opening, onClose, onAgain, busy }: {
  opening: PackOpening;
  onClose: () => void;
  onAgain: () => void;
  busy: boolean;
}) {
  const { play, user, setMusicMood } = useApp();
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [phase, setPhase] = useState<Phase>('card');
  const [leaving, setLeaving] = useState(false);
  const [shake, setShake] = useState(false);
  const [cine, setCine] = useState<{ label: string; name: string; color: string } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const leaveTimer = useRef<number | null>(null);

  // The pack reveal goes from the most common card to the rarest.
  const cards = useMemo(
    () => [...opening.cards].sort((a, b) => rankOf(a) - rankOf(b)),
    [opening],
  );

  const total = cards.length;
  const targets = useMemo(() => skipTargets(cards.map((item) => rankOf(item))), [cards]);
  const skipTarget = nextSkipTarget(targets, index);
  // The summary shows the rarest cards first.
  const summaryCards = useMemo(
    () => [...cards].sort((a, b) => rankOf(b) - rankOf(a)),
    [cards],
  );
  const current = cards[index];
  const rank = current ? RARITIES.indexOf(current.card.rarity) : 0;
  const meta = current ? RARITY[current.card.rarity] : RARITY.common;
  const best = useMemo(() => opening.cards.reduce((max, item) => Math.max(max, RARITIES.indexOf(item.card.rarity)), 0), [opening]);
  const totalValue = useMemo(() => opening.cards.reduce((sum, item) => sum + item.card.value, 0), [opening]);
  const newCount = opening.cards.filter((item) => item.isNew).length;

  useEffect(() => {
    if (phase !== 'card' || !revealed) return;
    if (rank >= 7) play('divine');
    else if (rank >= 5) play('legendary');
    else if (rank >= 3) play('rare');
    else play('reveal');
    if (rank >= 5) {
      setShake(true);
      const timer = setTimeout(() => setShake(false), 520);
      return () => clearTimeout(timer);
    }
  }, [index, phase, rank, revealed, play]);

  useEffect(() => {
    if (phase !== 'card' || !revealed || rank < 3 || shouldUseStaticVisuals()) return;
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
  }, [index, phase, rank, meta.color, revealed]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (cine) return;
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

  // Closing the reveal must not leave the epic music mood running.
  useEffect(() => () => { setMusicMood('reveal'); }, [setMusicMood]);

  function advance() {
    if (leaving) return;
    if (!revealed) {
      // A full-screen title card for the rarest pulls, then the card itself.
      if (rank >= 5 && !user?.settings?.reducedMotion) {
        setMusicMood('epic');
        setCine({ label: meta.label, name: current?.card.name ?? 'Carte légendaire', color: meta.color });
        return;
      }
      setRevealed(true);
      return;
    }
    if (index >= total - 1) {
      setPhase('summary');
      setMusicMood('reveal');
      play('success');
      return;
    }
    setLeaving(true);
    leaveTimer.current = window.setTimeout(() => {
      leaveTimer.current = null;
      setIndex((value) => value + 1);
      setRevealed(false);
      setLeaving(false);
    }, 220);
  }

  /** Jump straight to a rarity tier and show that card. */
  function jumpTo(target: number) {
    if (leaveTimer.current) {
      clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
    setLeaving(false);
    setCine(null);
    setIndex(target);
    setRevealed(true);
  }

  // Keep the active thumbnail visible in the strip, without moving the page.
  useEffect(() => {
    const strip = stripRef.current;
    const active = strip?.querySelector<HTMLElement>('.reveal-mini.active');
    if (!strip || !active) return;
    strip.scrollLeft = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
  }, [index]);

  // Clear a pending card change when the reveal closes.
  useEffect(() => () => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
  }, []);

  if (phase === 'summary') {
    return createPortal(
      <div className="reveal-layer" style={{ ['--r' as any]: RARITY[RARITIES[best]].color }}>
        <div className="reveal-top">
          <div>
            <div className="eyebrow">Butin de l'ouverture</div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, marginTop: 4 }}>{opening.booster.name}</div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer"><Icon name="close" size={16} /></button>
        </div>
        <div className="reveal-loot">
          <div className="reveal-loot-inner" style={{ maxWidth: 980 }}>
            <div className="grid-3" style={{ gap: 12, marginBottom: 20 }}>
              <div className="stat"><div className="k">Cartes obtenues</div><div className="v">{total}</div></div>
              <div className="stat"><div className="k">Valeur indicative</div><div className="v gold">{formatNumber(totalValue)}</div></div>
              <div className="stat"><div className="k">Nouvelles cartes</div><div className="v">{newCount} <span className="small muted">/ {total}</span></div></div>
            </div>
            <div className="grid-cards dense" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(130px, 100%), 1fr))', gap: 10 }}>
              {summaryCards.map((item) => (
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
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div className={`reveal-layer ${shake ? 'shake' : ''}`} style={{ ['--r' as any]: meta.color }}>
      <div className="reveal-rays show" style={{ ['--r' as any]: meta.color }} />
      <div className="reveal-aura show" />
      {revealed && <div key={`flash-${index}`} className="reveal-flash" aria-hidden="true" />}
      <div className="reveal-top">
        <div>
          <div className="eyebrow">{opening.booster.name}</div>
          <div className="row" style={{ gap: 8, marginTop: 6 }}>
            <div className="reveal-dots">
              {cards.map((item, dotIndex) => (
                <i key={item.userCardId} className={dotIndex < index || (dotIndex === index && revealed) ? 'done' : dotIndex === index ? 'now' : ''} />
              ))}
            </div>
            <span className="tiny dim mono">{index + 1} / {total}</span>
          </div>
        </div>
        <div className="row">
          <button className="btn btn-sm btn-ghost" onClick={() => setPhase('summary')}>Voir le butin</button>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer"><Icon name="close" size={16} /></button>
        </div>
      </div>

      <div className="reveal-stage">
        <div className="reveal-focus">
          {current && (
            revealed ? (
              <div key={`face-${index}`} className={`reveal-card ${leaving ? 'leaving' : ''}`} style={{ ['--r' as any]: meta.color }}>
                <CardTile card={current.card} serial={current.serial} onSelect={() => advance()} />
              </div>
            ) : (
              <div key={`back-${index}`} className={`reveal-card ${leaving ? 'leaving' : ''}`} style={{ ['--r' as any]: '#d4af37' }}>
                <div
                  className="card-back"
                  role="button"
                  tabIndex={0}
                  aria-label={`Révéler la carte ${index + 1} sur ${total}`}
                  onClick={advance}
                  onKeyDown={(event) => { if (event.key === 'Enter') advance(); }}
                >
                  <Crest size={48} />
                  <div className="card-back-title">COLLECTOR</div>
                  <div className="card-back-sub">Sceau scellé</div>
                  <div className="card-back-hint">Clique pour révéler</div>
                </div>
              </div>
            )
          )}
          <div className="reveal-caption" style={{ ['--r' as any]: meta.color }}>
            {!revealed ? (
              <>
                <div className="eyebrow center">Carte {index + 1} sur {total}</div>
                <div className="rname">Carte cachée</div>
                <div className="rrarity">Révèle-la pour découvrir sa rareté.</div>
              </>
            ) : (
              <>
                {rank >= 7 && <div className="eyebrow center" style={{ color: meta.color }}>Révélation divine</div>}
                {rank === 6 && <div className="eyebrow center" style={{ color: meta.color }}>Artefact ancien</div>}
                {rank === 5 && <div className="eyebrow center" style={{ color: meta.color }}>Mythe vivant</div>}
                <div className="rname clamp-2">{current?.card.name}</div>
                <div className="rrarity" style={{ ['--r' as any]: meta.color }}>
                  {meta.label} · {current?.card.workName}
                  {current?.serial ? ` · #${String(current.serial).padStart(3, '0')}/${current.card.serialMax}` : ''}
                </div>
                <div className="row" style={{ justifyContent: 'center', gap: 8, marginTop: 8 }}>
                  {current?.isNew ? <span className="tag" style={{ color: 'var(--green)', borderColor: 'rgba(95,211,155,.4)' }}>Nouvelle carte</span> : <span className="tag">Doublon</span>}
                  <span className="tag" style={{ color: 'var(--gold-soft)' }}>◈ {formatNumber(current?.card.value ?? 0)}</span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="reveal-strip" ref={stripRef}>
        <div className="reveal-strip-inner">
        {cards.map((item, cardIndex) => {
          const visible = cardIndex < index || (cardIndex === index && revealed);
          const rarity = RARITY[item.card.rarity];
          return (
            <button
              key={item.userCardId}
              className={`reveal-mini ${cardIndex === index ? 'active' : ''} ${visible ? 'done' : ''}`}
              style={{ ['--r' as any]: visible ? rarity.color : 'rgba(212,175,55,.45)', opacity: visible ? 1 : 0.8 }}
              onClick={() => {
                if (cardIndex > index) return;
                if (cardIndex === index && !revealed) { advance(); return; }
                setIndex(cardIndex);
                setRevealed(true);
              }}
              aria-label={visible ? item.card.name : `Carte ${cardIndex + 1} cachée`}
              aria-disabled={cardIndex > index}
            >
              {visible
                ? <ArtImage url={item.card.imageUrl} fallback={cardArtSvg(item.card, true)} alt={item.card.name} style={{ objectPosition: 'center top' }} />
                : <span className="reveal-mini-back">◈</span>}
            </button>
          );
        })}
        </div>
      </div>

      <div className="row reveal-actions">
        <button className="btn btn-gold btn-lg reveal-main-btn" onClick={advance}>
          {!revealed ? 'Révéler la carte' : index >= total - 1 ? 'Voir le butin' : 'Carte suivante'}
          <Icon name="arrowRight" size={16} />
        </button>
        {skipTarget && (
          <button
            className="btn btn-ghost btn-lg reveal-skip-btn"
            onClick={() => jumpTo(skipTarget.index)}
            style={{ ['--r' as any]: RARITY[skipTarget.rarity].color }}
          >
            Passer au {SKIP_LABEL[skipTarget.rarity] ?? skipTarget.rarity} <Icon name="arrowRight" size={15} />
          </button>
        )}
        {best >= 6 && revealed && (
          <button className="btn btn-ghost btn-lg" onClick={onAgain} disabled={busy}>
            <Icon name="refresh" size={15} /> Encore
          </button>
        )}
      </div>
      <p className="center dim tiny reveal-hint">
        Espace, carte ou bouton pour avancer · Échap pour fermer
      </p>
      <canvas ref={canvasRef} className="particle-canvas" />
      {cine && (
        <RarityCinematic
          label={cine.label}
          name={cine.name}
          color={cine.color}
          onDone={() => {
            setCine(null);
            setMusicMood('reveal');
            setRevealed(true);
          }}
        />
      )}
    </div>,
    document.body,
  );
}
