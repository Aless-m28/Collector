import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Booster, Card, CollectionStats, DailyState, ForgeSummary, Mission, SoloHQView, WorkCompletion } from '@shared/types';
import { DAILY_REWARDS, SHARD } from '@shared/config';
import { api, useApi, useDocumentTitle } from '../lib/api';
import { useApp } from '../store';
import { CardTile } from '../components/CardTile';
import { Crest, Icon, Progress } from '../components/ui';

interface RecentCards {
  items: Card[];
}

export default function SoloHomePage() {
  const { user, refresh, toast, play } = useApp();
  const [claimingDaily, setClaimingDaily] = useState(false);
  const [claimingMission, setClaimingMission] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useDocumentTitle('Accueil');

  const { data: stats, reload: reloadStats } = useApi<CollectionStats>('/collection/stats');
  const { data: completions } = useApi<WorkCompletion[]>('/collection/completions');
  const { data: missions, reload: reloadMissions } = useApi<Mission[]>('/missions');
  const { data: daily, reload: reloadDaily } = useApi<DailyState>('/economy/daily');
  const { data: boosters } = useApi<Booster[]>('/boosters');
  const { data: forge } = useApi<ForgeSummary>('/forge/summary');
  const { data: hq } = useApi<SoloHQView>('/solo/hq');
  const { data: recent } = useApi<RecentCards>('/collection?mode=owned&sort=recent&page=1');

  const freeBooster = (boosters ?? []).find((booster) => (booster.freePerDay ?? 0) > 0);
  const freeCharges = freeBooster?.freeCharges ?? 0;
  const freeMax = freeBooster?.freeMaxCharges ?? 10;
  const freeSeconds = freeBooster?.freeNextAt
    ? Math.max(0, Math.ceil((new Date(freeBooster.freeNextAt).getTime() - nowMs) / 1000))
    : 0;
  const freeWait = `${Math.floor(freeSeconds / 60)}:${String(freeSeconds % 60).padStart(2, '0')}`;

  useEffect(() => {
    if (!freeBooster?.freeNextAt) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [freeBooster?.freeNextAt]);

  const readyMissions = useMemo(
    () => (missions ?? []).filter((mission) => mission.readyToClaim).slice(0, 4),
    [missions],
  );
  const nearComplete = useMemo(
    () => (completions ?? [])
      .filter((work) => work.owned > 0 && work.percent < 100)
      .sort((a, b) => b.percent - a.percent)
      .slice(0, 4),
    [completions],
  );
  const newest = (recent?.items ?? []).slice(0, 6);
  const rewards = daily?.rewards ?? DAILY_REWARDS;
  const claimedInCycle = daily ? (daily.available ? daily.streak % 7 : ((Math.max(1, daily.streak) - 1) % 7) + 1) : 0;
  const completion = stats?.completion ?? 0;

  async function claimDaily() {
    if (!daily?.available || claimingDaily) return;
    setClaimingDaily(true);
    try {
      const result = await api.post<{ coins: number; gems: number; streak: number; day: number }>('/economy/daily');
      toast(
        `Jour ${result.day} récupéré · +${result.coins.toLocaleString('fr-FR')} ◈${result.gems ? ` · +${result.gems} ◇` : ''} · série de ${result.streak} jour${result.streak > 1 ? 's' : ''}.`,
        'gold',
      );
      play('coin');
      reloadDaily();
      reloadStats();
      void refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Récompense indisponible.', 'error');
      play('error');
    } finally {
      setClaimingDaily(false);
    }
  }

  async function claimMission(mission: Mission) {
    setClaimingMission(mission.id);
    try {
      const result = await api.post<{ coins: number; gems: number; xp: number }>(`/missions/${mission.id}/claim`);
      toast(`« ${mission.title} » · +${result.coins} ◈ · +${result.gems} ◇ · +${result.xp} XP`, 'gold');
      play('success');
      reloadMissions();
      reloadStats();
      void refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Mission non réclamable.', 'error');
      play('error');
    } finally {
      setClaimingMission(null);
    }
  }

  return (
    <div>
      <section className="hero home-hero">
        <div className="hero-bg" />
        <div className="hero-content">
          <div className="eyebrow">Mode principal · {user?.username} · Niveau {user?.level}</div>
          <h1>Le multivers<br /><em>t’attend.</em></h1>
          <p>
            {stats && stats.uniqueCards > 0
              ? `${stats.uniqueCards.toLocaleString('fr-FR')} cartes uniques sur ${stats.catalogSize.toLocaleString('fr-FR')}. ${stats.worksCompleted} univers complets. La prochaine pièce est peut-être à un sceau d’ici.`
              : 'Ouvre ton premier sceau, découvre tes héros, puis complète les univers un par un.'}
          </p>
          <div className="hero-actions">
            <Link to="/boosters" className="btn btn-gold btn-lg"><Icon name="pack" size={16} /> Ouvrir un booster</Link>
            <Link to="/forge" className="btn btn-ghost btn-lg"><Icon name="flame" size={16} /> Entrer dans la Forge</Link>
          </div>
          <div className="hero-stats">
            <div className="hero-stat"><b>{stats?.uniqueCards.toLocaleString('fr-FR') ?? '—'}</b><span>Cartes uniques</span></div>
            <div className="hero-stat"><b>{stats ? `${completion}%` : '—'}</b><span>Complétion</span></div>
            <div className="hero-stat"><b>{stats?.totalValue.toLocaleString('fr-FR') ?? '—'}</b><span>Valeur ◈</span></div>
            <div className="hero-stat"><b>{forge ? `${SHARD} ${forge.shards.toLocaleString('fr-FR')}` : '—'}</b><span>Éclats</span></div>
          </div>
        </div>
        <div className="hero-orb" aria-hidden="true">
          <div className="orbit-ring r1"><i className="orbit-dot" /></div>
          <div className="orbit-ring r2"><i className="orbit-dot" /></div>
          <div className="orbit-ring r3"><i className="orbit-dot" /></div>
          <div className="orbit-core">
            <Crest size={44} />
            <span>NIVEAU {user?.level ?? 1}</span>
          </div>
        </div>
      </section>

      <div className="grid-2-1">
        <div className="stack" style={{ gap: 22 }}>
          <section className="panel panel-pad daily-panel">
            <div className="row-between wrap" style={{ gap: 16 }}>
              <div>
                <div className="eyebrow">Rituel quotidien</div>
                <h2 className="display" style={{ fontSize: 28, marginTop: 5 }}>
                  {daily?.available ? 'Ta récompense t’attend' : 'Rituel accompli'}
                </h2>
                <p className="muted small" style={{ marginTop: 4 }}>
                  Série actuelle : <span className="gold">{daily?.streak ?? 0} jour{(daily?.streak ?? 0) > 1 ? 's' : ''}</span>
                  {daily?.available
                    ? ` · jour ${daily.day} : +${daily.rewardCoins.toLocaleString('fr-FR')} ◈${daily.rewardGems ? ` et +${daily.rewardGems} ◇` : ''}`
                    : ' · reviens demain pour continuer la série'}
                </p>
              </div>
              <button className="btn btn-gold" onClick={() => void claimDaily()} disabled={!daily?.available || claimingDaily}>
                {claimingDaily ? <span className="spinner" /> : <Icon name="sparkle" size={15} />}
                {daily?.available ? 'Récupérer' : 'Déjà récupéré'}
              </button>
            </div>

            <div className="daily-track">
              {rewards.map((reward, index) => {
                const day = index + 1;
                const claimed = day <= claimedInCycle;
                const today = Boolean(daily?.available && daily.day === day);
                const big = day === 7;
                return (
                  <div key={day} className={`daily-cell ${claimed ? 'claimed' : ''} ${today ? 'today' : ''} ${big ? 'big' : ''}`}>
                    <div className="daily-day">J{day}</div>
                    <div className="daily-reward">◈ {reward.coins.toLocaleString('fr-FR')}</div>
                    {reward.gems > 0 && <div className="daily-gems">◇ {reward.gems}</div>}
                    {claimed && <span className="daily-check"><Icon name="check" size={11} /></span>}
                  </div>
                );
              })}
            </div>
            <div className="row-between tiny dim" style={{ marginTop: 8 }}>
              <span>Jour 1 à 7</span>
              <span>Le jour 7 paie 25 gems, puis le cycle recommence.</span>
            </div>
          </section>

          <section>
            <div className="row-between" style={{ marginBottom: 14 }}>
              <div>
                <div className="eyebrow">Dernières acquisitions</div>
                <h2 className="display" style={{ fontSize: 24, marginTop: 4 }}>Les nouvelles pièces</h2>
              </div>
              <Link to="/collection" className="btn btn-sm btn-ghost">Toute la collection <Icon name="arrowRight" size={13} /></Link>
            </div>
            {newest.length === 0 ? (
              <div className="panel panel-pad">
                <p className="muted small">Aucune carte encore. Ton premier sceau gratuit est juste à côté.</p>
                <Link to="/boosters" className="btn btn-gold btn-sm" style={{ marginTop: 12 }}>Ouvrir un sceau</Link>
              </div>
            ) : (
              <div className="grid-cards dense">
                {newest.map((card) => <CardTile key={card.id} card={card} count={card.copies} />)}
              </div>
            )}
          </section>

          <section className="panel panel-pad">
            <div className="row-between wrap" style={{ gap: 12, marginBottom: 12 }}>
              <div>
                <div className="eyebrow">Collection</div>
                <h2 className="display" style={{ fontSize: 24, marginTop: 4 }}>Univers presque complets</h2>
              </div>
              <Link to="/collection?mode=missing" className="btn btn-sm btn-ghost">Voir les manquantes</Link>
            </div>
            {nearComplete.length === 0 ? (
              <p className="muted small">Commence un univers pour suivre sa progression ici.</p>
            ) : (
              <div className="stack" style={{ gap: 14 }}>
                {nearComplete.map((work) => (
                  <Link key={work.id} to={`/universe/${work.slug}`} className="home-work-row">
                    <div className="row-between small" style={{ gap: 10 }}>
                      <span className="clamp-1 strong">{work.name}</span>
                      <span className="mono tiny gold no-wrap">{work.owned}/{work.total} · {work.percent}%</span>
                    </div>
                    <div style={{ marginTop: 6 }}><Progress value={work.owned} max={work.total} /></div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="stack" style={{ gap: 16 }}>
          {freeBooster && (
            <Link to={`/open/${freeBooster.slug}`} className="home-free panel panel-pad panel-hover" style={{ display: 'block' }}>
              <div className="row-between" style={{ gap: 10 }}>
                <div>
                  <div className="eyebrow">Cadeau</div>
                  <h3 className="display" style={{ fontSize: 23, marginTop: 4 }}>{freeBooster.name}</h3>
                </div>
                <span className="free-count">{freeCharges}/{freeMax}</span>
              </div>
              <p className="muted small" style={{ marginTop: 6 }}>
                {freeBooster.cardsPerPack} cartes offertes. {freeCharges > 0
                  ? 'Un sceau t’attend, sans rien dépenser.'
                  : freeBooster.freeNextAt ? `Prochain sceau dans ${freeWait}.` : 'Reviens bientôt.'}
              </p>
              <span className="btn btn-gold btn-sm btn-block" style={{ marginTop: 12 }}>
                <Icon name="pack" size={14} /> {freeCharges > 0 ? 'Ouvrir maintenant' : 'Voir le sceau'}
              </span>
            </Link>
          )}

          <section className="home-hq panel panel-pad">
            <div className="row-between" style={{ marginBottom: 8 }}>
              <div className="eyebrow">Quartier Général</div>
              <span className="tag">Mode solo</span>
            </div>
            <h3 className="display" style={{ fontSize: 22 }}>{hq?.expedition ? 'Expédition en cours.' : 'Ton équipe attend.'}</h3>
            <p className="muted small" style={{ marginTop: 5 }}>
              {hq?.expedition
                ? `${hq.expedition.templateName} · ${hq.expedition.team.length} carte${hq.expedition.team.length > 1 ? 's' : ''} sur le terrain.`
                : 'Expéditions, talents permanents et 12 paliers à réclamer.'}
            </p>
            <div className="row-between tiny dim" style={{ marginTop: 9 }}>
              <span>{hq?.stats.expeditionsWon ?? 0} expédition{(hq?.stats.expeditionsWon ?? 0) > 1 ? 's' : ''} réussie{(hq?.stats.expeditionsWon ?? 0) > 1 ? 's' : ''}</span>
              <span>{hq?.stats.talentLevels ?? 0} niveau{(hq?.stats.talentLevels ?? 0) > 1 ? 'x' : ''} de talents</span>
            </div>
            <Link to="/hq" className="btn btn-gold btn-sm btn-block" style={{ marginTop: 12 }}>
              <Icon name="compass" size={14} /> Ouvrir le QG
            </Link>
          </section>

          <section className="panel panel-pad">
            <div className="row-between" style={{ marginBottom: 8 }}>
              <div className="eyebrow">Missions prêtes</div>
              <Link to="/missions" className="tiny gold">Toutes</Link>
            </div>
            {readyMissions.length === 0 && (
              <p className="muted small">Aucune récompense en attente. Les missions se renouvellent chaque jour.</p>
            )}
            {readyMissions.map((mission) => (
              <div key={mission.id} className="home-mission">
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="small strong clamp-1">{mission.title}</div>
                  <div className="tiny gold">◈ {mission.rewardCoins.toLocaleString('fr-FR')}{mission.rewardGems ? ` · ◇ ${mission.rewardGems}` : ''}</div>
                </div>
                <button className="btn btn-sm btn-gold no-wrap" onClick={() => void claimMission(mission)} disabled={claimingMission !== null}>
                  {claimingMission === mission.id ? <span className="spinner" /> : 'Prendre'}
                </button>
              </div>
            ))}
            {readyMissions.length > 0 && <Link to="/missions" className="btn btn-sm btn-ghost btn-block" style={{ marginTop: 10 }}>Voir les 3 cycles</Link>}
          </section>

          <section className="home-forge panel panel-pad">
            <div className="row-between" style={{ marginBottom: 8 }}>
              <div className="eyebrow">La Forge</div>
              <span className="shard-price">{SHARD} {(forge?.shards ?? 0).toLocaleString('fr-FR')}</span>
            </div>
            <h3 className="display" style={{ fontSize: 23 }}>Tes doublons ont de la valeur.</h3>
            <p className="muted small" style={{ marginTop: 5 }}>
              {forge && forge.meltableCount > 0
                ? `${forge.meltableCount} doublons à fondre pour ${SHARD} ${forge.meltableValue.toLocaleString('fr-FR')} éclats.`
                : 'Fonds tes doubles, puis forge la carte exacte qui manque à un univers.'}
            </p>
            <div className="home-forge-orb" aria-hidden="true"><span>{SHARD}</span></div>
            <Link to="/forge" className="btn btn-gold btn-sm btn-block" style={{ marginTop: 12 }}>
              <Icon name="flame" size={14} /> Ouvrir la Forge
            </Link>
          </section>

          <section className="panel panel-pad">
            <div className="eyebrow" style={{ marginBottom: 8 }}>Progression</div>
            <div className="row-between small"><span className="muted">Complétion totale</span><span className="mono gold">{completion}%</span></div>
            <div style={{ marginTop: 7 }}><Progress value={completion} size="lg" /></div>
            <div className="row-between tiny dim" style={{ marginTop: 6 }}>
              <span>{stats?.uniqueCards ?? 0} uniques</span>
              <span>{stats?.catalogSize.toLocaleString('fr-FR') ?? '—'} au catalogue</span>
            </div>
            <hr className="divider" />
            <div className="kv"><span className="k">Doublons</span><span className="v">{stats?.duplicates ?? 0}</span></div>
            <div className="kv"><span className="k">Univers complétés</span><span className="v">{stats?.worksCompleted ?? 0}</span></div>
            <div className="kv"><span className="k">Divine & Secret</span><span className="v">{stats?.divineCount ?? 0} · {stats?.secretCount ?? 0}</span></div>
          </section>
        </aside>
      </div>
    </div>
  );
}
