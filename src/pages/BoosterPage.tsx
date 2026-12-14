import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Booster, PackBatchResult, PackOpening } from '@shared/types';
import { MAX_BATCH_OPEN, RARITY, formatNumber } from '@shared/config';
import { api, useApi, useDocumentTitle } from '../lib/api';
import { useApp } from '../store';
import { Empty, ErrorBox, Icon, Loading, Progress, RarityLegend, SectionHead } from '../components/ui';
import { BoosterPack } from '../components/BoosterPack';
import { boosterImage } from '../lib/boosterArt';
import { PackReveal } from '../components/PackReveal';
import { BatchReveal } from '../components/BatchReveal';
import { shouldUseStaticVisuals } from '../lib/webgl';
import { STATIC_DEMO } from '../lib/staticData';

export default function BoosterPage() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const { user, refresh, toast, play, setMusicMood } = useApp();
  const { data: boosters, loading, error, reload } = useApi<Booster[]>('/boosters');
  const { data: pity, reload: reloadPity } = useApi<{ threshold: number; counters: Record<string, number> }>('/boosters/pity');
  const [phase, setPhase] = useState<'idle' | 'tearing' | 'opening'>('idle');
  const [opening, setOpening] = useState<PackOpening | null>(null);
  const [batch, setBatch] = useState<PackBatchResult | null>(null);
  const [currency, setCurrency] = useState<'coins' | 'gems'>('coins');
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const lastSlug = useRef<string>('');

  const booster = useMemo(() => boosters?.find((item) => item.slug === slug), [boosters, slug]);
  const staticVisuals = shouldUseStaticVisuals(Boolean(user?.settings?.reducedMotion));
  useDocumentTitle(booster?.name ?? 'Ouverture de booster');

  useEffect(() => {
    if (slug !== lastSlug.current) {
      lastSlug.current = slug;
      setOpening(null);
      setBatch(null);
      setPhase('idle');
    }
  }, [slug]);

  useEffect(() => {
    if (booster && booster.priceCoins === 0 && booster.priceGems > 0) setCurrency('gems');
    else setCurrency('coins');
  }, [booster]);

  // The booster stage gets its own music intensity. Reset after the page unmounts.
  useEffect(() => {
    setMusicMood('reveal');
    return () => {
      window.setTimeout(() => setMusicMood('menu'), 0);
    };
  }, [setMusicMood]);

  // Ticks while a free booster cooldown is running, so the button unlocks on time.
  useEffect(() => {
    if (!booster?.freeNextAt) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [booster?.freeNextAt]);

  async function openBoost() {
    if (!booster || phase !== 'idle' || busy) return;
    const free = (booster.freePerDay ?? 0) > 0;
    if (free && (booster.freeCharges ?? 0) < 1) {
      toast('Aucun sceau gratuit en réserve. Le prochain arrive bientôt.', 'error');
      play('error');
      return;
    }
    const shortOnCoins = !free && currency === 'coins' && (user?.coins ?? 0) < booster.priceCoins;
    const shortOnGems = !free && currency === 'gems' && (user?.gems ?? 0) < booster.priceGems;
    if (shortOnCoins || shortOnGems) {
      toast(currency === 'gems' ? 'Gems insuffisants.' : 'Coins insuffisants.', 'error');
      play('error');
      return;
    }
    setBusy(true);
    setPhase('tearing');
    play('open');
    try {
      const result = await api.post<PackOpening>(`/boosters/${booster.slug}/open`, { currency });
      window.setTimeout(() => {
        setOpening(result);
        setPhase('idle');
        setBusy(false);
        void refresh();
        reloadPity();
        if (free) reload();
      }, 700);
    } catch (err) {
      setPhase('idle');
      setBusy(false);
      toast(err instanceof Error ? err.message : 'Ouverture impossible', 'error');
      play('error');
    }
  }

  async function openMax() {
    if (!booster || phase !== 'idle' || busy || maxOpen < 2) return;
    setBusy(true);
    setPhase('tearing');
    play('open');
    try {
      const result = await api.post<PackBatchResult>(`/boosters/${booster.slug}/open-many`, { currency, count: maxOpen });
      window.setTimeout(() => {
        setBatch(result);
        setPhase('idle');
        setBusy(false);
        void refresh();
        reloadPity();
        if ((booster.freePerDay ?? 0) > 0) reload();
      }, 700);
    } catch (err) {
      setPhase('idle');
      setBusy(false);
      toast(err instanceof Error ? err.message : 'Ouverture impossible', 'error');
      play('error');
    }
  }

  if (loading) return <Loading label="Le sceau se charge" />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!booster) {
    return (
      <Empty
        title="Ce sceau n'existe pas"
        text="Il a peut-être été retiré de la boutique. Explore les autres boosters disponibles."
        action={<Link to="/boosters" className="btn btn-gold">Retour aux boosters</Link>}
        emblem="✦"
      />
    );
  }

  const counter = pity?.counters?.[booster.slug] ?? 0;
  const threshold = pity?.threshold ?? 30;
  const remaining = Math.max(0, threshold - counter);
  const isFree = (booster.freePerDay ?? 0) > 0;
  const freeSecondsLeft = booster.freeNextAt
    ? Math.max(0, Math.ceil((new Date(booster.freeNextAt).getTime() - nowMs) / 1000))
    : 0;
  const freeWait = `${Math.floor(freeSecondsLeft / 60)}:${String(freeSecondsLeft % 60).padStart(2, '0')}`;
  const freeCharges = booster.freeCharges ?? 0;
  const freeMax = booster.freeMaxCharges ?? 10;
  const freeAvailable = !isFree || freeCharges > 0;
  const coinAffordable = booster.priceCoins === 0 ? false : (user?.coins ?? 0) >= booster.priceCoins;
  const gemAffordable = booster.priceGems === 0 ? false : (user?.gems ?? 0) >= booster.priceGems;
  const canOpen = isFree ? freeAvailable : currency === 'coins' ? coinAffordable : gemAffordable;
  const maxAffordable = isFree
    ? freeCharges
    : currency === 'coins'
      ? booster.priceCoins > 0 ? Math.floor((user?.coins ?? 0) / booster.priceCoins) : 0
      : booster.priceGems > 0 ? Math.floor((user?.gems ?? 0) / booster.priceGems) : 0;
  const maxOpen = Math.max(0, Math.min(MAX_BATCH_OPEN, maxAffordable));

  return (
    <div>
      <div className="row-between wrap" style={{ marginBottom: 12 }}>
        <Link to="/boosters" className="btn btn-sm btn-ghost"><Icon name="arrowLeft" size={14} /> Boosters</Link>
        <span className="eyebrow">{booster.category} · {booster.cardsPerPack} cartes</span>
      </div>

      <div className="grid-2-1" style={{ gap: 28 }}>
        <div>
          <div className="open-stage" style={{ minHeight: 'calc(100vh - 240px)', border: '1px solid var(--line)', borderRadius: 20, background: 'radial-gradient(circle at 50% 40%, rgba(20,18,30,.9), rgba(5,5,9,.98))' }}>
            <div className="glow" />
            <div className={`open-flash ${phase !== 'idle' ? 'on' : ''}`} aria-hidden="true" />
            <div style={{ position: 'relative', zIndex: 2, display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '30px 16px' }}>
              <div className="eyebrow center" style={{ marginBottom: 10 }}>{STATIC_DEMO ? 'Sceau scellé · tirage local' : 'Sceau scellé · tir serveur'}</div>
              <h1 className="display" style={{ fontSize: 'clamp(30px,4vw,46px)', textAlign: 'center' }}>{booster.name}</h1>
              <p className="muted small center" style={{ maxWidth: 430, margin: '8px 0 10px' }}>{booster.description}</p>

              <div className="row" style={{ gap: 8, marginTop: 16, marginBottom: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                {isFree && (
                  <span className="btn btn-ghost" style={{ pointerEvents: 'none', color: 'var(--gold-soft)' }}>
                    <Icon name="sparkle" size={15} /> Gratuit · {freeCharges}/{freeMax} en réserve
                  </span>
                )}
                {booster.priceCoins > 0 && (
                  <button className={`btn ${currency === 'coins' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setCurrency('coins')} disabled={phase !== 'idle'}>
                    <span style={{ color: currency === 'coins' ? '#141005' : 'var(--gold)' }}>◈</span>
                    {booster.priceCoins.toLocaleString('fr-FR')} coins
                  </button>
                )}
                {booster.priceGems > 0 && (
                  <button className={`btn ${currency === 'gems' ? 'btn-violet' : 'btn-ghost'}`} onClick={() => setCurrency('gems')} disabled={phase !== 'idle'}>
                    <span style={{ color: 'var(--violet)' }}>◇</span>
                    {booster.priceGems} gems
                  </button>
                )}
                <button className="btn btn-gold btn-lg" onClick={openBoost} disabled={busy || phase !== 'idle' || !canOpen}>
                  {busy ? <span className="spinner" /> : <Icon name="pack" size={16} />}
                  {isFree ? 'Ouvrir mon sceau gratuit' : 'Ouvrir le booster'}
                </button>
                {maxOpen >= 2 && (
                  <button
                    className="btn btn-ghost btn-lg"
                    onClick={openMax}
                    disabled={busy || phase !== 'idle'}
                    title={`Ouvrir ${maxOpen} sceaux d'un coup, carte par carte`}
                  >
                    <Icon name="sparkle" size={16} />
                    Ouvrir le maximum · ×{maxOpen}
                  </button>
                )}
              </div>
              {maxOpen >= 2 && (
                <p className="tiny dim" style={{ marginTop: 2, textAlign: 'center' }}>
                  ×{maxOpen} sceaux d'un coup, dans la limite de {MAX_BATCH_OPEN} par lot. Les cartes s'ouvrent une par une.
                </p>
              )}
              {isFree && (
                <p className="tiny" style={{ color: freeAvailable ? 'var(--dim)' : '#ffd28a', marginTop: 8 }}>
                  {freeAvailable
                    ? `Un sceau gratuit toutes les ${booster.freeCooldownMin ?? 10} min, ${freeMax} maximum en réserve.`
                    : booster.freeNextAt
                      ? `Aucun sceau en réserve. Le prochain arrive dans ${freeWait}.`
                      : 'Ton sceau gratuit n’est pas encore disponible.'}
                </p>
              )}
              {!coinAffordable && currency === 'coins' && booster.priceCoins > 0 && (
                <p className="tiny" style={{ color: '#ff9d9d', marginTop: 8 }}>
                  Il te manque {(booster.priceCoins - (user?.coins ?? 0)).toLocaleString('fr-FR')} coins. Complète des missions pour en gagner.
                </p>
              )}
              {!gemAffordable && currency === 'gems' && booster.priceGems > 0 && (
                <p className="tiny" style={{ color: '#ff9d9d', marginTop: 4 }}>
                  Il te manque {booster.priceGems - (user?.gems ?? 0)} gems. Les gems viennent des missions et des succès.
                </p>
              )}

              <BoosterPack art={booster.art} name={booster.name} phase={phase} onActivate={openBoost} disabled={busy} staticArt={Boolean(user?.settings?.reducedMotion)} />

              <div className="pack-hint" style={{ marginTop: 2 }}>
                {phase !== 'idle' ? 'Le sceau se déchire…' : staticVisuals ? 'Clique sur le sceau pour ouvrir' : 'Fais glisser le paquet · clique pour ouvrir'}
              </div>
            </div>
          </div>
        </div>

        <aside className="stack" style={{ gap: 14 }}>
          <div className="panel panel-pad panel-corner">
            <div className="eyebrow">Probabilités</div>
            <RarityLegend odds={booster.odds} />
            <hr className="divider" />
            <div className="kv"><span className="k">Cartes par sceau</span><span className="v">{booster.cardsPerPack}</span></div>
            <div className="kv"><span className="k">Garantie minimum</span><span className="v">Rare</span></div>
            <div className="kv"><span className="k">Ouvertures totales</span><span className="v">{booster.packCount.toLocaleString('fr-FR')}</span></div>
            {booster.limitedUntil && (
              <div className="kv"><span className="k">Fin de série</span><span className="v">{new Date(booster.limitedUntil).toLocaleDateString('fr-FR')}</span></div>
            )}
          </div>

          <div className="panel panel-pad">
            <div className="row-between" style={{ marginBottom: 8 }}>
              <span className="eyebrow">Pity Légendaire+</span>
              <span className="mono small gold">{counter}/{threshold}</span>
            </div>
            <Progress value={counter} max={threshold} />
            <p className="tiny dim" style={{ marginTop: 8 }}>
              {remaining === 0 ? 'Ton prochain sceau garantit une Mythic ou mieux.' : `Garantie Mythic+ dans ${remaining} ouverture${remaining > 1 ? 's' : ''} sans Légendaire+.`}
            </p>
          </div>

          {booster.featuredWork && (
            <Link to={`/universe/${booster.featuredWork.slug}`} className="panel panel-hover" style={{ display: 'block' }}>
              <div style={{ position: 'relative', aspectRatio: '2/1', overflow: 'hidden' }}>
                <img src={boosterImage(booster.art)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.65 }} />
                <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent, #0b0b10)' }} />
                <div style={{ position: 'absolute', bottom: 12, left: 14 }}>
                  <div className="eyebrow">Univers vedette</div>
                  <div className="display" style={{ fontSize: 22 }}>{booster.featuredWork.name}</div>
                </div>
              </div>
            </Link>
          )}

          <div className="panel panel-pad">
            <div className="eyebrow" style={{ marginBottom: 10 }}>Raretés exceptionnelles</div>
            <div className="stack-sm">
              {(['mythic', 'ancient', 'divine', 'secret'] as const).map((rarity) => (
                <div key={rarity} className="row" style={{ gap: 8 }}>
                  <span style={{ width: 6, height: 6, borderRadius: 50, background: RARITY[rarity].color, boxShadow: `0 0 8px ${RARITY[rarity].color}` }} />
                  <span className="small" style={{ color: RARITY[rarity].color }}>{RARITY[rarity].label}</span>
                  <span className="tiny dim grow">· animation de révélation dédiée</span>
                </div>
              ))}
            </div>
          </div>

          <div className="notice">
            <Icon name="info" size={15} />
            <span>{STATIC_DEMO ? 'Le résultat est calculé et sauvegardé dans ce navigateur avant l’animation.' : "Le résultat est calculé et enregistré avant l'animation. Fermer la page ne change rien au contenu du sceau."}</span>
          </div>
        </aside>
      </div>

      {batch && (
        <BatchReveal
          batch={batch}
          busy={busy}
          canRepeat={maxOpen >= 2}
          onClose={() => setBatch(null)}
          onAgain={() => {
            setBatch(null);
            void openMax();
          }}
        />
      )}

      {opening && (
        <PackReveal
          opening={opening}
          busy={busy}
          onClose={() => setOpening(null)}
          onAgain={() => {
            setOpening(null);
            void openBoost();
          }}
        />
      )}

      <div className="section" style={{ marginTop: 40 }}>
        <SectionHead eyebrow="Ensuite" title="Construis ta légende" sub="Chaque carte rejoint ton inventaire. Les doublons alimentent le marché, les échanges et les collections à compléter." />
        <div className="grid-3">
          <Link to="/collection" className="panel panel-pad panel-hover">
            <Icon name="cards" size={20} style={{ color: 'var(--gold)' }} />
            <h3 className="display" style={{ fontSize: 22, marginTop: 10 }}>Ta collection</h3>
            <p className="muted small" style={{ marginTop: 5 }}>Filtre, trie, retrouve les cartes manquantes et complète les univers.</p>
          </Link>
          <Link to="/market" className="panel panel-pad panel-hover">
            <Icon name="market" size={20} style={{ color: 'var(--gold)' }} />
            <h3 className="display" style={{ fontSize: 22, marginTop: 10 }}>Le marché</h3>
            <p className="muted small" style={{ marginTop: 5 }}>Vends tes doublons, place des enchères, négocie avec les autres collectionneurs.</p>
          </Link>
          <Link to="/missions" className="panel panel-pad panel-hover">
            <Icon name="target" size={20} style={{ color: 'var(--gold)' }} />
            <h3 className="display" style={{ fontSize: 22, marginTop: 10 }}>Missions</h3>
            <p className="muted small" style={{ marginTop: 5 }}>Gagne des coins et des gems pour ouvrir les sceaux les plus rares.</p>
          </Link>
        </div>
      </div>

      {opening && <span style={{ display: 'none' }}>{formatNumber(opening.cards.length)}</span>}
    </div>
  );
}
