import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Crest, Icon } from './ui';

interface IntroBeat {
  kicker: string;
  title: string;
  text: string;
}

const BEATS: IntroBeat[] = [
  {
    kicker: "L'archive des mondes",
    title: 'Cent quarante-cinq univers.',
    text: 'Anime, manga et jeux vidéo réunis dans une seule sphère de collection.',
  },
  {
    kicker: 'Une carte par légende',
    title: 'Chaque héros, une carte.',
    text: '6 469 personnages, 6 614 cartes. Chaque sceau cache un héros.',
  },
  {
    kicker: 'Le multivers t’attend',
    title: 'COLLECTOR',
    text: 'Ouvre ton premier sceau et commence ta collection.',
  },
];

const BEAT_MS = 3400;

const DUST = Array.from({ length: 26 }, (_, index) => ({
  left: `${(index * 37) % 100}%`,
  top: `${(index * 61) % 100}%`,
  delay: `${(index % 9) * 0.6}s`,
  duration: `${6 + (index % 6) * 1.4}s`,
  size: index % 5 === 0 ? 3 : 2,
}));

function Dust({ className = 'cine-dust' }: { className?: string }) {
  return (
    <div className={className} aria-hidden="true">
      {DUST.map((grain, index) => (
        <span
          key={index}
          style={{
            left: grain.left,
            top: grain.top,
            width: grain.size,
            height: grain.size,
            animationDelay: grain.delay,
            animationDuration: grain.duration,
          }}
        />
      ))}
    </div>
  );
}

/** First-visit title sequence. Skippable at any time. */
export function IntroCinematic({ open, onDone }: { open: boolean; onDone: () => void }) {
  const [beat, setBeat] = useState(0);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (!open) return;
    setBeat(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      setBeat((current) => {
        if (current >= BEATS.length - 1) {
          doneRef.current();
          return current;
        }
        return current + 1;
      });
    }, BEAT_MS);
    return () => window.clearTimeout(timer);
  }, [open, beat]);

  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        doneRef.current();
      }
    };
    document.addEventListener('keydown', handler);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handler);
      document.body.style.overflow = '';
    };
  }, [open]);

  if (!open) return null;
  const current = BEATS[Math.min(beat, BEATS.length - 1)];
  const last = beat >= BEATS.length - 1;

  function advance() {
    if (last) doneRef.current();
    else setBeat((value) => Math.min(value + 1, BEATS.length - 1));
  }

  return createPortal(
    <div className="cine cine-intro" role="dialog" aria-modal="true" aria-label="Cinématique d'introduction">
      <div className="cine-bars" aria-hidden="true"><i /><i /></div>
      <div className="cine-rays" aria-hidden="true" />
      <div className="cine-glow" aria-hidden="true" />
      <Dust />
      <button type="button" className="cine-skip" onClick={() => doneRef.current()}>
        Passer <Icon name="close" size={13} />
      </button>
      <div className="cine-inner" key={beat}>
        <div className="cine-crest"><Crest size={58} /></div>
        <div className="cine-kicker">{current.kicker}</div>
        <h2 className="cine-title">{current.title}</h2>
        <p className="cine-text">{current.text}</p>
        <div className="cine-line" />
        <div className="cine-dots" aria-hidden="true">
          {BEATS.map((item, index) => (
            <i key={item.title} className={index === beat ? 'now' : index < beat ? 'done' : ''} />
          ))}
        </div>
        <button type="button" className="btn btn-gold btn-lg cine-enter" onClick={advance}>
          {last ? 'Entrer dans le multivers' : 'Continuer'}
          <Icon name="arrowRight" size={16} />
        </button>
      </div>
      <div className="cine-progress" aria-hidden="true">
        <span style={{ animationDuration: `${BEAT_MS}ms` }} key={`progress-${beat}`} />
      </div>
    </div>,
    document.body,
  );
}

/** Short full-screen title card shown before a rare card is revealed. */
export function RarityCinematic({ label, name, color, onDone }: {
  label: string;
  name: string;
  color: string;
  onDone: () => void;
}) {
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const timer = window.setTimeout(() => doneRef.current(), 2600);
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        doneRef.current();
      }
    };
    document.addEventListener('keydown', handler);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', handler);
    };
  }, []);

  return createPortal(
    <div
      className="cine cine-rarity"
      style={{ ['--r' as any]: color }}
      role="dialog"
      aria-modal="true"
      aria-label={`Révélation ${label}`}
      onClick={() => doneRef.current()}
    >
      <div className="cine-bars" aria-hidden="true"><i /><i /></div>
      <div className="cine-rays" aria-hidden="true" />
      <div className="cine-shockwave" aria-hidden="true" />
      <div className="cine-flash" aria-hidden="true" />
      <div className="cine-inner">
        <div className="cine-kicker">Révélation</div>
        <div className="cine-glyph" aria-hidden="true">◈</div>
        <h2 className="cine-title cine-rarity-label">{label}</h2>
        <p className="cine-rarity-name">{name}</p>
        <div className="cine-line" />
        <span className="cine-tap">Touche l’écran pour continuer</span>
      </div>
    </div>,
    document.body,
  );
}

/** Full-screen reward when every card of a universe is collected. */
export function UniverseCinematic({ name, glyph, color, gems, onDone }: {
  name: string;
  glyph: string;
  color: string;
  gems: number;
  onDone: () => void;
}) {
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const timer = window.setTimeout(() => doneRef.current(), 5200);
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        doneRef.current();
      }
    };
    document.addEventListener('keydown', handler);
    document.body.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', handler);
      document.body.style.overflow = '';
    };
  }, []);

  return createPortal(
    <div
      className="cine cine-universe"
      style={{ ['--r' as any]: color }}
      role="dialog"
      aria-modal="true"
      aria-label={`Univers complété : ${name}`}
      onClick={() => doneRef.current()}
    >
      <div className="cine-bars" aria-hidden="true"><i /><i /></div>
      <div className="cine-rays" aria-hidden="true" />
      <div className="cine-glow" aria-hidden="true" />
      <div className="cine-shockwave" aria-hidden="true" />
      <div className="universe-sigil" aria-hidden="true">{glyph}</div>
      <Dust />
      <div className="cine-inner">
        <div className="cine-kicker">Univers complété</div>
        <h2 className="cine-title cine-universe-name">{name}</h2>
        <p className="cine-universe-sub">Toutes les cartes de cet univers sont dans ta collection.</p>
        <div className="cine-line" />
        <div className="cine-universe-reward">◇ +{gems} gems</div>
        <span className="cine-tap">Touche l’écran pour continuer</span>
      </div>
    </div>,
    document.body,
  );
}
