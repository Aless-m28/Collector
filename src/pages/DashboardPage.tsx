import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { GameEvent, Mission, WorkCompletion } from '@shared/types';
import { RARITY, formatDate, timeLeft } from '@shared/config';
import { useApi, useDocumentTitle } from '../lib/api';
import { useApp } from '../store';
import { api } from '../lib/api';
import { CardTile } from '../components/CardTile';
import { UniverseCinematic } from '../components/Cinematic';
import { Crest, Empty, Icon, Progress, SectionHead, Stat, WorkTile } from '../components/ui';
import { timeAgo } from '../lib/format';

interface DashboardData {
  stats: {
    cardsOwned: number; uniqueCards: number; totalValue: number; completion: number; divineCount: number;
    secretCount: number; mythicCount: number; worksCompleted: number; boosterOpens: number;
    marketSales: number; marketPurchases: number; friends: number; achievements: number;
  };
  collection: { byRarity: Record<string, number>; byKind: Record<string, number>; catalogSize: number; favorites: number };
  recent: { id: number; name: string; rarity: keyof typeof RARITY; value: number; obtained_at: string }[];
  daily: { available: boolean };
  activeEvents: { slug: string; name: string; banner: string; ends_at: string; theme: string }[];
}

interface EconomyOverview {
  coins: number; gems: number; level: number; xpIntoLevel: number; xpForNext: number; title: string;
  daily: { available: boolean; streak: number; rewardCoins: number; rewardGems: number; lastClaimed: string | null };
  missions: { total: number; claimed: number };
}

export default function DashboardPage() {
  const { user, refresh, toast, play } = useApp();
  const { data, loading, reload } = useApi<DashboardData>('/profile/dashboard');
  const { data: economy, reload: reloadEconomy } = useApi<EconomyOverview>('/economy/overview');
  const { data: missions, reload: reloadMissions } = useApi<Mission[]>('/missions');
  const { data: completions, reload: reloadCompletions } = useApi<WorkCompletion[]>('/collection/completions');
  const { data: feed } = useApi<any[]>('/feed');
  const { data: catalog } = useApi<any>('/catalog/summary');
  const [claiming, setClaiming] = useState(false);
  const [cinematic, setCinematic] = useState<{ name: string; glyph: string; color: string; gems: number } | null>(null);
  useDocumentTitle('Tableau de bord');

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 6) return 'La nuit appartient aux collectionneurs';
    if (hour < 12) return 'Bonjour';
    if (hour < 18) return 'Bel après-midi';
    return 'Bonsoir';
  }, []);

  const readyMissions = (missions ?? []).filter((mission) => mission.readyToClaim).slice(0, 3);
  const nearComplete = (completions ?? []).filter((work) => work.owned > 0 && work.percent < 100).slice(0, 4);
  const claimableWork = (completions ?? []).find((work) => work.percent >= 100 && !work.claimed);
  const xpPercent = economy ? (economy.xpIntoLevel / Math.max(1, economy.xpForNext)) * 100 : 0;

  async function claimDaily() {
    setClaiming(true);
    try {
      const result = await api.post<{ coins: number; gems: number; streak: number }>('/economy/daily');
      toast(`Récompense journalière : +${result.coins} coins${result.gems ? `, +${result.gems} gems` : ''}. Série de ${result.streak} jours.`, 'gold');
      play('coin');
      void refresh();
      reload();
      reloadEconomy();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Récompense indisponible', 'error');
    } finally {
      setClaiming(false);
    }
  }

  async function claimMission(mission: Mission) {
    try {
      await api.post(`/missions/${mission.id}/claim`);
      toast(`Mission « ${mission.title} » récompensée.`, 'gold');
      play('success');
      void refresh();
      reloadMissions();
      reloadEconomy();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Mission non réclamable', 'error');
    }
  }

  async function claimWork(work: WorkCompletion) {
    try {
      const result = await api.post<{ gems: number }>(`/collection/claim/${work.id}`);
      toast(`Collection « ${work.name} » complétée. +${result.gems} gems.`, 'gold');
      play('divine');
      if (!user?.settings?.reducedMotion) {
        setCinematic({
          name: work.name,
          glyph: work.glyph || '◈',
          color: work.palette?.primary ?? '#d4af37',
          gems: result.gems,
        });
      }
      void refresh();
      reload();
      reloadCompletions();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Collection incomplète', 'error');
    }
  }

  return (
    <div>
      <section className="hero">
        <div className="hero-bg" />
        <div className="hero-content">
          <div className="eyebrow">{greeting} · {economy?.title ?? user?.title}</div>
          <h1>Ta collection<br /><em>prend de l'ampleur.</em></h1>
          <p>
            {data ? `${data.stats.uniqueCards.toLocaleString('fr-FR')} cartes uniques sur ${data.collection.catalogSize.toLocaleString('fr-FR')}. Chaque sceau rapproche un univers de la complétion.` : 'Le multivers t’attend. Ouvre un sceau, complète un univers, laisse ta trace.'}
          </p>
          <div className="hero-actions">
            <Link to="/shop" className="btn btn-gold btn-lg"><Icon name="pack" size={16} /> Ouvrir un booster</Link>
            <Link to="/catalog" className="btn btn-ghost btn-lg"><Icon name="compass" size={16} /> Explorer la Sphère</Link>
          </div>
          <div className="hero-stats">
            <div className="hero-stat"><b>{data?.stats.totalValue.toLocaleString('fr-FR') ?? '—'}</b><span>Valeur indicative</span></div>
            <div className="hero-stat"><b>{data ? `${data.stats.completion}%` : '—'}</b><span>Complétion totale</span></div>
            <div className="hero-stat"><b>{data?.stats.worksCompleted ?? 0}</b><span>Univers complétés</span></div>
            <div className="hero-stat"><b>{data?.stats.divineCount ?? 0}</b><span>Divine & Secret</span></div>
          </div>
        </div>
        <div className="hero-orb" aria-hidden="true">
          <div className="orbit-ring r1"><i className="orbit-dot" /></div>
          <div className="orbit-ring r2"><i className="orbit-dot" /></div>
          <div className="orbit-ring r3"><i className="orbit-dot" /></div>
          <div className="orbit-core">
            <Crest size={44} />
            <span>NIVEAU {economy?.level ?? user?.level}</span>
          </div>
        </div>
      </section>

      <div className="stat-grid section">
        <Stat label="Cartes possédées" value={(data?.stats.cardsOwned ?? 0).toLocaleString('fr-FR')} sub={`${data?.stats.uniqueCards ?? 0} uniques`} />
        <Stat label="Coins" value={(economy?.coins ?? user?.coins ?? 0).toLocaleString('fr-FR')} sub="Monnaie principale" gold />
        <Stat label="Gems" value={(economy?.gems ?? user?.gems ?? 0).toLocaleString('fr-FR')} sub="Premium" />
        <Stat label="Succès" value={data?.stats.achievements ?? 0} sub="Débloqués" />
      </div>

      <div className="grid-2-1 section">
        <div className="stack" style={{ gap: 18 }}>
          <div className="panel panel-pad panel-corner" style={{ background: 'linear-gradient(135deg, rgba(212,175,55,.1), rgba(10,10,15,.95))' }}>
            <div className="row-between wrap" style={{ gap: 14 }}>
              <div>
                <div className="eyebrow">Rituel quotidien</div>
                <h3 className="display" style={{ fontSize: 27, marginTop: 6 }}>
                  {economy?.daily.available ? 'Ta récompense t’attend' : 'Récompense récupérée'}
                </h3>
                <p className="muted small" style={{ marginTop: 4 }}>
                  Série actuelle : <span className="gold">{economy?.daily.streak ?? 0} jour{(economy?.daily.streak ?? 0) > 1 ? 's' : ''}</span>
                  {economy?.daily.available
                    ? ` · +${economy.daily.rewardCoins} coins${economy.daily.rewardGems ? ` et +${economy.daily.rewardGems} gems` : ''} aujourd’hui`
                    : ' · reviens demain pour poursuivre la série'}
                </p>
              </div>
              <button className="btn btn-gold" onClick={claimDaily} disabled={claiming || !economy?.daily.available}>
                {claiming ? <span className="spinner" /> : <Icon name="sparkle" size={15} />}
                {economy?.daily.available ? 'Récupérer' : 'Déjà récupéré'}
              </button>
            </div>
            <div className="row" style={{ gap: 5, marginTop: 16 }}>
              {Array.from({ length: 7 }).map((_, index) => (
                <div key={index} style={{ flex: 1, height: 4, borderRadius: 99, background: index < ((economy?.daily.streak ?? 0) % 7 || (economy?.daily.available ? 0 : 7)) ? 'linear-gradient(90deg, var(--gold-dim), var(--gold-soft))' : 'rgba(255,255,255,.07)' }} />
              ))}
            </div>
            <div className="row-between tiny dim" style={{ marginTop: 6 }}><span>Semaine 1</span><span>7 jours · +10 gems</span></div>
          </div>

          <div className="panel panel-pad">
            <div className="row-between" style={{ marginBottom: 16 }}>
              <div>
                <div className="eyebrow">Progression</div>
                <h3 className="display" style={{ fontSize: 24, marginTop: 5 }}>Niveau {economy?.level ?? user?.level} · {economy?.title ?? user?.title}</h3>
              </div>
              <Link to="/missions" className="btn btn-sm btn-ghost">Missions</Link>
            </div>
            <Progress value={xpPercent} max={100} size="lg" />
            <div className="row-between tiny dim" style={{ marginTop: 7 }}>
              <span>{economy?.xpIntoLevel.toLocaleString('fr-FR')} XP</span>
              <span>{economy?.xpForNext.toLocaleString('fr-FR')} XP</span>
            </div>
            <hr className="divider" />
            <div className="grid-2" style={{ gap: 12 }}>
              {Object.entries(data?.collection.byKind ?? { anime: 0, manga: 0, game: 0 }).map(([kind, count]) => (
                <div key={kind} className="row" style={{ gap: 10 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, display: 'grid', placeItems: 'center', background: 'rgba(212,175,55,.08)', border: '1px solid rgba(212,175,55,.18)' }}>
                    <Icon name={kind === 'game' ? 'grid' : 'book'} size={14} style={{ color: 'var(--gold)' }} />
                  </div>
                  <div className="grow">
                    <div className="small strong">{kind === 'anime' ? 'Anime' : kind === 'manga' ? 'Manga' : 'Jeux vidéo'}</div>
                    <div className="tiny dim">{count} cartes</div>
                  </div>
                  <Link className="tiny gold" to={`/catalog/${kind === 'game' ? 'games' : kind}`}>Voir</Link>
                </div>
              ))}
            </div>
          </div>

          <div className="panel panel-pad">
            <div className="row-between" style={{ marginBottom: 12 }}>
              <div className="eyebrow">Dernières acquisitions</div>
              <Link to="/collection" className="tiny gold">Tout voir</Link>
            </div>
            {(!data?.recent || data.recent.length === 0) && <p className="muted small">Aucune carte encore. Ouvre ton premier sceau.</p>}
            <div className="stack-sm">
              {(data?.recent ?? []).map((card) => (
                <Link key={card.id} to={`/card/${card.id}`} className="row-between" style={{ padding: '7px 0', borderBottom: '1px solid rgba(255,255,255,.045)' }}>
                  <div className="row" style={{ gap: 9 }}>
                    <span style={{ width: 6, height: 6, borderRadius: 50, background: RARITY[card.rarity]?.color, boxShadow: `0 0 8px ${RARITY[card.rarity]?.color}` }} />
                    <span className="small clamp-1">{card.name}</span>
                  </div>
                  <span className="tiny mono" style={{ color: 'var(--gold-soft)' }}>◈ {card.value.toLocaleString('fr-FR')}</span>
                </Link>
              ))}
            </div>
          </div>

          {claimableWork && (
            <div className="panel panel-pad" style={{ borderColor: 'rgba(212,175,55,.4)', background: 'linear-gradient(135deg, rgba(212,175,55,.12), rgba(10,10,15,.95))' }}>
              <div className="row-between wrap">
                <div>
                  <div className="eyebrow">Collection terminée</div>
                  <h3 className="display" style={{ fontSize: 22, marginTop: 4 }}>{claimableWork.name}</h3>
                  <p className="tiny muted">Toutes les cartes de base sont réunies. Réclame le sceau complet.</p>
                </div>
                <button className="btn btn-gold btn-sm" onClick={() => claimWork(claimableWork)}>Réclamer {claimableWork.rewardGems} gems</button>
              </div>
            </div>
          )}
        </div>

        <aside className="stack" style={{ gap: 18 }}>
          <div className="panel panel-pad">
            <div className="row-between" style={{ marginBottom: 10 }}>
              <div className="eyebrow">Missions prêtes</div>
              <Link to="/missions" className="tiny gold">Toutes</Link>
            </div>
            {readyMissions.length === 0 && (
              <div className="stack-sm">
                <p className="muted small">Aucune récompense en attente. Les missions se renouvellent chaque jour.</p>
                <Link to="/missions" className="btn btn-sm btn-ghost">Voir les missions</Link>
              </div>
            )}
            {readyMissions.map((mission) => (
              <div key={mission.id} className="row-between" style={{ padding: '9px 0', borderBottom: '1px solid rgba(255,255,255,.045)' }}>
                <div>
                  <div className="small strong">{mission.title}</div>
                  <div className="tiny gold">◈ {mission.rewardCoins}{mission.rewardGems ? ` · ◇ ${mission.rewardGems}` : ''}</div>
                </div>
                <button className="btn btn-sm btn-gold" onClick={() => claimMission(mission)}>Prendre</button>
              </div>
            ))}
          </div>

          <div className="panel panel-pad">
            <div className="row-between" style={{ marginBottom: 10 }}>
              <div className="eyebrow">Événements en cours</div>
              <Link to="/events" className="tiny gold">Tous</Link>
            </div>
            {(data?.activeEvents ?? []).length === 0 && <p className="muted small">Aucun événement actif.</p>}
            <div className="stack-sm">
              {(data?.activeEvents ?? []).map((event) => (
                <Link key={event.slug} to={`/events/${event.slug}`} className="row-between" style={{ padding: '10px 12px', border: '1px solid var(--line)', borderRadius: 9, background: `linear-gradient(110deg, ${event.theme}22, transparent)` }}>
                  <div>
                    <div className="small strong clamp-1">{event.name}</div>
                    <div className="tiny dim">{timeLeft(event.ends_at)} restants</div>
                  </div>
                  <Icon name="chevronRight" size={14} style={{ color: 'var(--gold)' }} />
                </Link>
              ))}
            </div>
          </div>

          <div className="panel panel-pad">
            <div className="eyebrow" style={{ marginBottom: 10 }}>Univers proches du but</div>
            {nearComplete.length === 0 && <p className="muted small">Commence une collection pour voir ta progression ici.</p>}
            <div className="stack">
              {nearComplete.map((work) => (
                <Link key={work.id} to={`/universe/${work.slug}`}>
                  <div className="row-between small"><span className="clamp-1">{work.name}</span><span className="mono tiny gold">{work.owned}/{work.total}</span></div>
                  <div style={{ marginTop: 5 }}><Progress value={work.owned} max={work.total} /></div>
                </Link>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {user?.showcase && user.showcase.length > 0 && (
        <div className="section">
          <SectionHead eyebrow="Vitrine" title="Tes pièces maîtresses" sub="Les cartes que tu as choisi d'exposer publiquement." action={<Link to="/profile" className="btn btn-sm btn-ghost">Gérer la vitrine</Link>} />
          <div className="showcase-grid">
            {user.showcase.slice(0, 3).map((card) => <CardTile key={card.id} card={card} />)}
          </div>
        </div>
      )}

      <div className="section">
        <SectionHead eyebrow="Horizon" title="Univers à explorer" action={<Link to="/catalog" className="btn btn-sm btn-ghost">Toute la Sphère</Link>} />
        {loading && !catalog && <div className="grid-works">{Array.from({ length: 4 }).map((_, index) => <div key={index} className="card-skeleton" style={{ aspectRatio: '3/2' }} />)}</div>}
        <div className="grid-works">
          {(catalog?.featured ?? []).slice(0, 6).map((work: any) => <WorkTile key={work.id} work={work} />)}
        </div>
      </div>

      <div className="grid-2-1 section">
        <div className="panel panel-pad">
          <SectionHead eyebrow="Communauté" title="Le multivers vit" />
          <div className="feed">
            {(feed ?? []).slice(0, 8).map((entry) => (
              <div key={entry.id} className="feed-item">
                <div className="feed-icon">{entry.kind === 'level' ? '↑' : entry.kind === 'pull' ? '✦' : entry.kind === 'market_sell' ? '◈' : '✓'}</div>
                <div>
                  <div className="feed-text"><b>{entry.user.username}</b> {entry.message}</div>
                  <div className="feed-time">{timeAgo(entry.createdAt)}</div>
                </div>
              </div>
            ))}
            {(!feed || feed.length === 0) && <p className="muted small">Aucune activité publique récente.</p>}
          </div>
        </div>
        <div className="panel panel-pad">
          <SectionHead eyebrow="Raccourcis" title="Ta prochaine action" />
          <div className="stack-sm">
            <Link to="/open/multivers-eclate" className="row-between" style={{ padding: 10, border: '1px solid var(--line)', borderRadius: 9 }}>
              <span className="small">Ouvrir un Sceau Multivers</span><Icon name="arrowRight" size={14} style={{ color: 'var(--gold)' }} />
            </Link>
            <Link to="/market" className="row-between" style={{ padding: 10, border: '1px solid var(--line)', borderRadius: 9 }}>
              <span className="small">Vendre un doublon</span><Icon name="arrowRight" size={14} style={{ color: 'var(--gold)' }} />
            </Link>
            <Link to="/events" className="row-between" style={{ padding: 10, border: '1px solid var(--line)', borderRadius: 9 }}>
              <span className="small">Voir les éditions limitées</span><Icon name="arrowRight" size={14} style={{ color: 'var(--gold)' }} />
            </Link>
            <Link to="/leaderboards" className="row-between" style={{ padding: 10, border: '1px solid var(--line)', borderRadius: 9 }}>
              <span className="small">Comparer aux meilleurs</span><Icon name="arrowRight" size={14} style={{ color: 'var(--gold)' }} />
            </Link>
          </div>
          {user?.createdAt && <p className="tiny dim" style={{ marginTop: 14 }}>Membre depuis le {formatDate(user.createdAt)}.</p>}
          {!loading && !data && <Empty title="Tableau indisponible" text="Recharge la page pour récupérer tes statistiques." />}
        </div>
      </div>

      {cinematic && (
        <UniverseCinematic
          name={cinematic.name}
          glyph={cinematic.glyph}
          color={cinematic.color}
          gems={cinematic.gems}
          onDone={() => setCinematic(null)}
        />
      )}
    </div>
  );
}
