import { useMemo, useState } from 'react';
import type { Achievement, Rarity } from '@shared/types';
import { RARITY, formatDate } from '@shared/config';
import { api, useApi, useDocumentTitle } from '../lib/api';
import { useApp } from '../store';
import { Empty, ErrorBox, Icon, Loading, Stat } from '../components/ui';

type Filter = 'all' | 'unlocked' | 'claimable' | 'locked';

const METRIC_ICON: Record<string, string> = {
  unique_cards: 'cards',
  cards_owned: 'cards',
  total_value: 'coin',
  packs_opened: 'pack',
  market_sales: 'market',
  market_purchases: 'market',
  market_volume: 'chart',
  divine_count: 'sparkle',
  secret_count: 'lock',
  mythic_count: 'flame',
  works_completed: 'compass',
  unique_works: 'compass',
  level: 'star',
  friends: 'users',
  daily_streak: 'flame',
  bids_placed: 'gavel',
  offers_made: 'swap',
  forge_crafts: 'flame',
  melted_cards: 'refresh',
  shards_earned: 'sparkle',
  expeditions_done: 'compass',
  expeditions_won: 'compass',
  talent_levels: 'sparkle',
  pass_claimed: 'star',
};

export default function AchievementsPage() {
  useDocumentTitle('Succès');
  const { data, loading, error, reload } = useApi<Achievement[]>('/achievements');
  const { refresh, toast, play } = useApp();
  const [filter, setFilter] = useState<Filter>('all');
  const [claiming, setClaiming] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const achievements = data ?? [];
  const unlocked = achievements.filter((achievement) => achievement.unlockedAt);
  const claimable = unlocked.filter((achievement) => !achievement.claimed);
  const locked = achievements.filter((achievement) => !achievement.unlockedAt);

  const visible = useMemo(() => {
    const list = achievements.filter((achievement) => {
      if (filter === 'unlocked') return Boolean(achievement.unlockedAt);
      if (filter === 'claimable') return Boolean(achievement.unlockedAt) && !achievement.claimed;
      if (filter === 'locked') return !achievement.unlockedAt;
      return true;
    });
    const weight = (achievement: Achievement) =>
      achievement.unlockedAt ? (achievement.claimed ? 1 : 0) : 2;
    return [...list].sort((a, b) => weight(a) - weight(b) || ratio(b) - ratio(a));
  }, [achievements, filter]);

  async function claim(achievement: Achievement) {
    setClaiming(achievement.id);
    setActionError(null);
    try {
      const result = await api.post<{ coins: number; gems: number; xp: number }>(`/achievements/${achievement.id}/claim`);
      toast(`Succès récompensé · +${result.coins} ◈ · +${result.gems} ◇ · +${result.xp} XP`, 'gold');
      play('success');
      await refresh();
      reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Impossible de réclamer ce succès.');
      play('error');
    } finally {
      setClaiming(null);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div className="eyebrow">Hauts faits</div>
        <h1 className="page-title">Succès <em>du collectionneur</em></h1>
        <p className="page-sub">
          Des jalons pour marquer ta route à travers les univers. Certains sont visibles, d’autres restent secrets
          jusqu’au moment où tu les accomplis.
        </p>
      </div>

      {loading && <Loading label="Chargement des succès" />}
      {error && <ErrorBox message={error} onRetry={reload} />}

      {!loading && !error && (
        <>
          <div className="stat-grid" style={{ marginBottom: 22 }}>
            <Stat label="Débloqués" value={`${unlocked.length}/${achievements.length}`} gold sub={`${Math.round((unlocked.length / Math.max(1, achievements.length)) * 100)} % du panthéon`} />
            <Stat label="À réclamer" value={claimable.length} sub={claimable.length ? 'Récompenses en attente' : 'Aucune récompense en attente'} />
            <Stat label="Secrets" value={achievements.filter((a) => a.hidden).length} sub={`${achievements.filter((a) => a.hidden && a.unlockedAt).length} découverts`} />
            <Stat
              label="Récompenses disponibles"
              value={`◈ ${claimable.reduce((sum, achievement) => sum + achievement.rewardCoins, 0).toLocaleString('fr-FR')}`}
              sub={`${claimable.reduce((sum, achievement) => sum + achievement.rewardGems, 0)} gems · ${claimable.reduce((sum, achievement) => sum + achievement.rewardXp, 0)} XP`}
            />
          </div>

          <div className="filters" style={{ marginBottom: 20 }}>
            {([
              ['all', 'Tous', achievements.length],
              ['unlocked', 'Débloqués', unlocked.length],
              ['claimable', 'À réclamer', claimable.length],
              ['locked', 'Verrouillés', locked.length],
            ] as [Filter, string, number][]).map(([key, label, count]) => (
              <button key={key} className={`chip ${filter === key ? 'active' : ''}`} onClick={() => setFilter(key)}>
                {label} · {count}
              </button>
            ))}
            <button className="btn btn-sm btn-ghost" style={{ marginLeft: 'auto' }} onClick={reload} disabled={claiming !== null}>
              <Icon name="refresh" size={13} /> Actualiser
            </button>
          </div>

          {actionError && <div style={{ marginBottom: 14 }}><ErrorBox message={actionError} /></div>}

          {visible.length === 0 ? (
            <Empty
              title={filter === 'claimable' ? 'Aucune récompense en attente' : filter === 'unlocked' ? 'Aucun succès débloqué' : 'Rien ici pour le moment'}
              text={filter === 'locked' ? 'Tous les succès de ce filtre sont déjà accomplis. Beau parcours.' : 'Continue à collectionner, échanger et progresser pour remplir cette salle.'}
              emblem={filter === 'claimable' ? '✦' : '◈'}
            />
          ) : (
            <div className="grid-2">
              {visible.map((achievement) => {
                const secret = achievement.hidden && !achievement.unlockedAt;
                const rarity = RARITY[achievement.rarity as Rarity] ?? RARITY.rare;
                const unlockedAt = achievement.unlockedAt;
                const canClaim = Boolean(unlockedAt) && !achievement.claimed;
                const percent = Math.round((achievement.progress / Math.max(1, achievement.target)) * 100);
                return (
                  <article
                    key={achievement.id}
                    className={`mission ${unlockedAt ? 'done' : ''}`}
                    style={{
                      borderColor: unlockedAt ? `${rarity.color}55` : undefined,
                      background: unlockedAt
                        ? `linear-gradient(160deg, ${rarity.color}12, rgba(10,10,15,.6) 55%)`
                        : undefined,
                    }}
                  >
                    <div className="mission-top">
                      <div className="row" style={{ alignItems: 'flex-start', gap: 11, minWidth: 0 }}>
                        <span
                          className="feed-icon"
                          style={{
                            borderColor: unlockedAt ? `${rarity.color}55` : undefined,
                            color: unlockedAt ? rarity.color : 'var(--dim)',
                            background: unlockedAt ? `${rarity.color}14` : undefined,
                          }}
                        >
                          <Icon name={secret ? 'lock' : METRIC_ICON[achievement.metric] ?? 'star'} size={13} />
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div className="row" style={{ gap: 7 }}>
                            <h4>{secret ? 'Succès secret' : achievement.title}</h4>
                            {unlockedAt && <Icon name="check" size={13} style={{ color: rarity.color, flex: 'none' }} />}
                          </div>
                          <p>
                            {secret
                              ? 'Une prouesse encore voilée. Continue à collectionner pour révéler ce succès.'
                              : achievement.description}
                          </p>
                        </div>
                      </div>
                      <span
                        className="tag rarity-tag"
                        style={{ ['--r' as string]: rarity.color, flex: 'none', textTransform: 'none' }}
                      >
                        {rarity.label}
                      </span>
                    </div>

                    {!secret && (
                      <>
                        <div className="mission-reward" style={{ marginTop: 14 }}>
                          {achievement.rewardCoins > 0 && <span><span className="gold">◈</span> {achievement.rewardCoins.toLocaleString('fr-FR')}</span>}
                          {achievement.rewardGems > 0 && <span><span style={{ color: 'var(--violet)' }}>◇</span> {achievement.rewardGems}</span>}
                          {achievement.rewardXp > 0 && <span style={{ color: 'var(--muted)' }}>+{achievement.rewardXp} XP</span>}
                        </div>

                        <div className="mission-foot">
                          <div style={{ flex: 1 }}>
                            <div className="progress">
                              <span style={{ width: `${Math.min(100, percent)}%`, background: rarity.color, boxShadow: `0 0 10px ${rarity.color}66` }} />
                            </div>
                          </div>
                          <span className="mono tiny muted" style={{ flex: 'none' }}>{achievement.progress}/{achievement.target}</span>
                          {canClaim ? (
                            <button className="btn btn-gold btn-sm" onClick={() => void claim(achievement)} disabled={claiming !== null}>
                              {claiming === achievement.id ? <span className="spinner" /> : 'Réclamer'}
                            </button>
                          ) : unlockedAt ? (
                            <span className="tag" style={{ color: 'var(--green)', borderColor: 'rgba(95,211,155,.3)' }}>
                              <Icon name="check" size={11} /> Réclamé
                            </span>
                          ) : (
                            <span className="tag"><Icon name="lock" size={10} /> Verrouillé</span>
                          )}
                        </div>
                      </>
                    )}

                    <div className="row-between tiny dim" style={{ marginTop: 10 }}>
                      <span className="row" style={{ gap: 5 }}>
                        <Icon name={unlockedAt ? 'calendar' : 'target'} size={11} />
                        {unlockedAt ? `Débloqué le ${formatDate(unlockedAt)}` : 'Progression en cours'}
                      </span>
                      {!secret && <span className="mono">{percent}%</span>}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ratio(achievement: Achievement): number {
  return achievement.progress / Math.max(1, achievement.target);
}
