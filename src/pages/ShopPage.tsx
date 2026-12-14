import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { Booster } from '@shared/types';
import { RARITY } from '@shared/config';
import { api, useApi, useDocumentTitle } from '../lib/api';
import { useApp } from '../store';
import { Empty, ErrorBox, Icon, Loading, RarityLegend, SectionHead } from '../components/ui';
import { boosterImage } from '../lib/boosterArt';
import { STATIC_DEMO } from '../lib/staticData';

const CATEGORY_LABEL: Record<string, string> = {
  anime: 'Anime', manga: 'Manga', gaming: 'Gaming', characters: 'Personnages',
  multiverse: 'Multivers', premium: 'Premium', event: 'Événement', free: 'Gratuit',
};

export default function ShopPage() {
  const { user, refresh, toast, play } = useApp();
  const { data, loading, error, reload } = useApi<Booster[]>('/boosters');
  const [category, setCategory] = useState('all');
  const [code, setCode] = useState('');
  const [codeBusy, setCodeBusy] = useState(false);
  useDocumentTitle('Boosters');

  const categories = useMemo(() => {
    const set = new Set((data ?? []).map((booster) => booster.category));
    return ['all', ...Array.from(set)];
  }, [data]);

  async function redeemCode(event: FormEvent) {
    event.preventDefault();
    const value = code.trim();
    if (!value || codeBusy) return;
    setCodeBusy(true);
    try {
      const result = await api.post<{ coins: number; gems: number }>('/codes/redeem', { code: value });
      toast(`Code accepté · +${result.coins.toLocaleString('fr-FR')} ◈ · +${result.gems.toLocaleString('fr-FR')} ◇`, 'gold');
      play('success');
      setCode('');
      await refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Code refusé.', 'error');
      play('error');
    } finally {
      setCodeBusy(false);
    }
  }

  const boosters = (data ?? []).filter((booster) => category === 'all' || booster.category === category);
  const freeBooster = (data ?? []).find((booster) => (booster.freePerDay ?? 0) > 0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const freeNextAt = freeBooster?.freeNextAt ?? null;
  const freeCharges = freeBooster?.freeCharges ?? 0;
  const freeMax = freeBooster?.freeMaxCharges ?? 10;
  const freeSeconds = freeNextAt ? Math.max(0, Math.ceil((new Date(freeNextAt).getTime() - nowMs) / 1000)) : 0;
  const freeWait = `${Math.floor(freeSeconds / 60)}:${String(freeSeconds % 60).padStart(2, '0')}`;

  // The free bank refills on a timer: keep the countdown live.
  useEffect(() => {
    if (!freeNextAt) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [freeNextAt]);

  return (
    <div>
      <div className="page-head row-between wrap">
        <div>
          <div className="eyebrow">Tous les sceaux</div>
          <h1 className="page-title">Les <em>Boosters</em></h1>
          <p className="page-sub">
            Tous les boosters au même endroit, le sceau gratuit en premier.
            {STATIC_DEMO
              ? ' Chaque booster est tiré dans ton navigateur et ta collection est sauvegardée localement.'
              : ' Chaque booster est tiré côté serveur. Les probabilités sont affichées, la chance est réelle, et les séries limitées disparaissent quand elles sont épuisées.'}
          </p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <span className="currency"><span className="coin">◈</span>{(user?.coins ?? 0).toLocaleString('fr-FR')}</span>
          <span className="currency"><span className="gem">◇</span>{(user?.gems ?? 0).toLocaleString('fr-FR')}</span>
        </div>
      </div>

      {freeBooster && (
        <Link
          to={`/open/${freeBooster.slug}`}
          className="panel panel-pad panel-hover"
          style={{
            display: 'block', marginBottom: 18,
            borderColor: 'rgba(212,175,55,.4)',
            background: 'linear-gradient(120deg, rgba(212,175,55,.14), rgba(10,10,15,.7) 58%)',
          }}
        >
          <div className="row-between wrap" style={{ gap: 12 }}>
            <div className="row" style={{ gap: 12 }}>
              <span className="feed-icon" style={{ color: 'var(--gold)', borderColor: 'rgba(212,175,55,.45)' }}><Icon name="sparkle" size={16} /></span>
              <div>
                <div className="eyebrow">Cadeau gratuit</div>
                <div className="display" style={{ fontSize: 22 }}>{freeBooster.name}</div>
                <p className="small muted" style={{ marginTop: 3 }}>
                  {freeBooster.cardsPerPack} cartes offertes toutes les {freeBooster.freeCooldownMin ?? 10} minutes, sans coins ni gems.
                  Maximum {freeMax} sceaux en réserve.
                  {freeNextAt && freeCharges < freeMax ? ` Prochain dans ${freeWait}.` : ''}
                </p>
              </div>
            </div>
            <span className="tag" style={{ color: 'var(--gold-soft)', borderColor: 'rgba(212,175,55,.4)' }}>
              {freeCharges > 0
                ? `${freeCharges}/${freeMax} en réserve · ouvrir`
                : `Réserve vide · dans ${freeWait}`}
            </span>
          </div>
        </Link>
      )}

      <Link
        to="/forge"
        className="panel panel-pad panel-hover"
        style={{
          display: 'block', marginBottom: 18,
          borderColor: 'rgba(95,240,208,.3)',
          background: 'linear-gradient(120deg, rgba(95,240,208,.11), rgba(10,10,15,.85) 58%)',
        }}
      >
        <div className="row-between wrap" style={{ gap: 12 }}>
          <div className="row" style={{ gap: 12 }}>
            <span className="feed-icon" style={{ color: '#5ff0d0', borderColor: 'rgba(95,240,208,.4)' }}><Icon name="flame" size={16} /></span>
            <div>
              <div className="eyebrow">La Forge</div>
              <div className="display" style={{ fontSize: 22 }}>Tes doublons valent des éclats.</div>
              <p className="small muted" style={{ marginTop: 3 }}>
                Fonds tes doubles, puis forge la carte précise qui manque à ta collection. Les favoris et les éditions numérotées sont protégés.
              </p>
            </div>
          </div>
          <span className="btn btn-sm btn-gold"><Icon name="flame" size={13} /> Fondre & forger</span>
        </div>
      </Link>

      <div className="filters">
        {categories.map((item) => (
          <button key={item} className={`chip ${category === item ? 'active' : ''}`} onClick={() => setCategory(item)}>
            {item === 'all' ? 'Tous les boosters' : CATEGORY_LABEL[item] ?? item}
          </button>
        ))}
        <span className="filter-count">{boosters.length} sceaux</span>
      </div>

      {loading && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {!loading && !error && boosters.length === 0 && (
        <Empty title="Aucun booster" text="Aucun booster dans cette catégorie pour le moment." emblem="✦" />
      )}

      <div className="booster-grid">
        {boosters.map((booster) => (
          <div key={booster.id} className="booster-card">
            <Link to={`/open/${booster.slug}`} className="booster-art">
              <img src={boosterImage(booster.art)} alt={booster.name} loading="lazy" />
              <div className="shine" />
              <span className="booster-badge tag" style={{ color: 'var(--gold-soft)', borderColor: 'rgba(212,175,55,.35)', background: 'rgba(6,6,10,.7)' }}>
                {CATEGORY_LABEL[booster.category] ?? booster.category}
              </span>
            </Link>
            <div className="booster-info">
              <div className="cat">{booster.cardsPerPack} cartes · {booster.packCount.toLocaleString('fr-FR')} ouvertures</div>
              <h3>{booster.name}</h3>
              <p>{booster.description}</p>
              <RarityLegend odds={booster.odds} />
              <div className="booster-price" style={{ marginTop: 14 }}>
                <div className="row" style={{ gap: 10 }}>
                  {(booster.freePerDay ?? 0) > 0 ? (
                    <span className="price-pill"><Icon name="sparkle" size={12} style={{ color: 'var(--gold)' }} />Gratuit · {booster.freeCharges ?? 0}/{booster.freeMaxCharges ?? 10} en réserve</span>
                  ) : (
                    <>
                      {booster.priceCoins > 0 && <span className="price-pill"><span className="coin">◈</span>{booster.priceCoins.toLocaleString('fr-FR')}</span>}
                      {booster.priceGems > 0 && <span className="price-pill"><span className="gem">◇</span>{booster.priceGems}</span>}
                    </>
                  )}
                </div>
                <Link to={`/open/${booster.slug}`} className="btn btn-sm btn-gold">
                  {(booster.freePerDay ?? 0) > 0 ? 'Ouvrir gratuitement' : 'Ouvrir'}
                </Link>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="section" style={{ marginTop: 40 }}>
        <SectionHead eyebrow="Transparence" title="Comment le tirage fonctionne" sub={STATIC_DEMO ? 'Le booster est composé dans ton navigateur, avec les probabilités affichées. Le résultat est sauvegardé avant la révélation.' : "Rien n'est décidé à l'écran : le serveur compose le booster, réserve les numéros de série, puis l'interface révèle le résultat."} />
        <div className="grid-3">
          <div className="panel panel-pad">
            <div className="row" style={{ gap: 10, marginBottom: 10 }}><Icon name="shield" size={18} style={{ color: 'var(--gold)' }} /><span className="strong">{STATIC_DEMO ? 'Tirage local' : 'Tirage serveur'}</span></div>
            <p className="muted small">{STATIC_DEMO ? 'Les probabilités et le catalogue éligible sont appliqués dans le navigateur. Chaque carte reçue est sauvegardée avant l’animation.' : "Les probabilités et le catalogue éligible sont appliqués dans le backend. Chaque carte reçue est écrite en base avant l'animation."}</p>
          </div>
          <div className="panel panel-pad">
            <div className="row" style={{ gap: 10, marginBottom: 10 }}><Icon name="sparkle" size={18} style={{ color: 'var(--gold)' }} /><span className="strong">Séries numérotées</span></div>
            <p className="muted small">Les éditions Limited, Gold, Rainbow et Animated ont un tirage limité. Le numéro de série attribué est définitif.</p>
          </div>
          <div className="panel panel-pad">
            <div className="row" style={{ gap: 10, marginBottom: 10 }}><Icon name="target" size={18} style={{ color: 'var(--gold)' }} /><span className="strong">Garantie</span></div>
            <p className="muted small">Chaque sceau contient au moins une carte Rare. Après 30 ouvertures sans Légendaire+, la suivante en garantit une.</p>
          </div>
        </div>
      </div>

      <div className="section">
        <SectionHead eyebrow="Raretés" title="Neuf paliers de puissance" />
        <div className="panel panel-pad">
          <div className="row wrap" style={{ gap: 8 }}>
            {Object.entries(RARITY).map(([key, meta]) => (
              <span key={key} className="tag" style={{ color: meta.color, borderColor: `${meta.color}55`, background: `${meta.color}12`, padding: '5px 10px' }}>
                {meta.label}
              </span>
            ))}
          </div>
          <p className="muted small" style={{ marginTop: 12 }}>
            Les gems s'obtiennent par les missions, les niveaux, les événements et les collections complétées — jamais par la chance.
          </p>
        </div>
      </div>

      <div className="section">
        <SectionHead
          eyebrow="Bonus"
          title="Un code secret ?"
          sub="Entre un code pour recevoir un cadeau immédiat. Chaque code peut être utilisé plusieurs fois."
        />
        <form className="panel panel-pad" onSubmit={(event) => void redeemCode(event)} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label className="grow" style={{ minWidth: 220 }}>
            <span className="eyebrow" style={{ display: 'block', marginBottom: 6 }}>Ton code</span>
            <input
              className="input"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="Écris le code ici"
              maxLength={32}
              autoComplete="off"
              aria-label="Code secret"
            />
          </label>
          <button className="btn btn-gold" type="submit" disabled={codeBusy || code.trim().length === 0}>
            {codeBusy ? <span className="spinner" /> : <Icon name="sparkle" size={15} />}
            Utiliser le code
          </button>
        </form>
      </div>
    </div>
  );
}
