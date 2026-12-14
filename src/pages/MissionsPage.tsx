import { useMemo, useState } from 'react';
import type { Mission } from '@shared/types';
import { timeLeft } from '@shared/config';
import { api, useApi, useDocumentTitle } from '../lib/api';
import { useApp } from '../store';
import { STATIC_DEMO } from '../lib/staticData';
import { Empty, ErrorBox, Icon, Loading, Progress, Stat, Tabs } from '../components/ui';

type MissionRow = Mission & { readyToClaim?: boolean };

type Scope = 'daily' | 'weekly' | 'monthly';

const SCOPE_LABEL: Record<Scope, string> = {
  daily: 'Quotidienne',
  weekly: 'Hebdomadaire',
  monthly: 'Mensuelle',
};

// A harder quest always pays more: the server stores the tier with the mission.
const DIFFICULTY: Record<number, { label: string; color: string }> = {
  1: { label: 'Facile', color: '#63c48b' },
  2: { label: 'Moyenne', color: '#4fa8ff' },
  3: { label: 'Difficile', color: '#ff9d45' },
  4: { label: 'Extrême', color: '#ff5ea8' },
};

export default function MissionsPage() {
  useDocumentTitle('Missions');
  const { data, loading, error, reload } = useApi<MissionRow[]>('/missions');
  const { refresh, toast, play } = useApp();
  const [scope, setScope] = useState<Scope>('daily');
  const [claiming, setClaiming] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const missions = data ?? [];

  const daily = missions.filter((mission) => mission.scope === 'daily');
  const weekly = missions.filter((mission) => mission.scope === 'weekly');
  const monthly = missions.filter((mission) => mission.scope === 'monthly');
  const ready = missions.filter((mission) => isReady(mission));
  const completed = missions.filter((mission) => mission.progress >= mission.target);
  const claimed = missions.filter((mission) => mission.claimed);

  const visible = useMemo(() => {
    const list = missions.filter((mission) => mission.scope === scope);
    const weight = (mission: MissionRow) => (isReady(mission) ? 0 : mission.claimed ? 2 : 1);
    return [...list].sort((a, b) => weight(a) - weight(b) || b.progress / b.target - a.progress / a.target);
  }, [missions, scope]);

  async function claim(mission: MissionRow) {
    setClaiming(mission.id);
    setActionError(null);
    try {
      const result = await api.post<{ coins: number; gems: number; xp: number }>(`/missions/${mission.id}/claim`);
      toast(`Récompense réclamée · +${result.coins} ◈ · +${result.gems} ◇ · +${result.xp} XP`, 'gold');
      play('success');
      await refresh();
      reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Impossible de réclamer cette mission.');
      play('error');
    } finally {
      setClaiming(null);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div className="eyebrow">Progression</div>
        <h1 className="page-title">Missions <em>du multivers</em></h1>
        <p className="page-sub">
          Des objectifs quotidiens, hebdomadaires et mensuels. Plus la quête est dure, meilleures sont les récompenses.
          Ouvre des sceaux, explore les univers, anime le marché et transforme l’effort en coins, gems et expérience.
        </p>
      </div>

      {loading && <Loading label="Chargement des missions" />}
      {error && <ErrorBox message={error} onRetry={reload} />}

      {!loading && !error && (
        <>
          <div className="stat-grid" style={{ marginBottom: 22 }}>
            <Stat label="Missions actives" value={missions.length} sub={`${daily.length} jours · ${weekly.length} semaines · ${monthly.length} mois`} />
            <Stat label="À réclamer" value={ready.length} gold sub={ready.length ? 'Récompenses disponibles' : 'Tout est à jour'} />
            <Stat label="Terminées" value={completed.length} sub={`${claimed.length} déjà réclamées`} />
            <Stat
              label="Gains en attente"
              value={`◈ ${ready.reduce((sum, mission) => sum + mission.rewardCoins, 0).toLocaleString('fr-FR')}`}
              sub={`${ready.reduce((sum, mission) => sum + mission.rewardGems, 0)} gems · ${ready.reduce((sum, mission) => sum + mission.rewardXp, 0)} XP`}
            />
          </div>

          <Tabs
            active={scope}
            onChange={(key) => setScope(key as Scope)}
            items={[
              { key: 'daily', label: 'Quotidiennes', count: daily.length },
              { key: 'weekly', label: 'Hebdomadaires', count: weekly.length },
              { key: 'monthly', label: 'Mensuelles', count: monthly.length },
            ]}
          />

          <div className="row-between" style={{ margin: '18px 0 14px' }}>
            <div className="small muted">
              {scope === 'daily' ? 'Renouvellement chaque jour à minuit.'
                : scope === 'weekly' ? 'Renouvellement chaque lundi à minuit.'
                : 'Renouvellement le 1er de chaque mois à minuit.'}
            </div>
            <button className="btn btn-sm btn-ghost" onClick={reload} disabled={claiming !== null}>
              <Icon name="refresh" size={13} /> Actualiser
            </button>
          </div>

          {actionError && <div style={{ marginBottom: 14 }}><ErrorBox message={actionError} /></div>}

          {visible.length === 0 ? (
            <Empty
              title="Aucune mission dans ce cycle"
              text="Les missions apparaissent ici dès que le serveur les active. Reviens bientôt."
              emblem="◎"
            />
          ) : (
            <div className="grid-2">
              {visible.map((mission) => {
                const done = mission.progress >= mission.target;
                const readyToClaim = isReady(mission);
                const percent = Math.round((mission.progress / Math.max(1, mission.target)) * 100);
                return (
                  <article
                    key={mission.id}
                    className={`mission ${done ? 'done' : ''} ${mission.claimed ? 'claimed' : ''}`}
                    style={readyToClaim ? { borderColor: 'rgba(212,175,55,.34)' } : undefined}
                  >
                    <div className="mission-top">
                      <div className="row" style={{ alignItems: 'flex-start', gap: 11, minWidth: 0 }}>
                        <span className="feed-icon" style={done ? { borderColor: 'rgba(95,211,155,.35)', color: 'var(--green)', background: 'rgba(95,211,155,.08)' } : undefined}>
                          <Icon name={done ? 'check' : mission.scope === 'daily' ? 'target' : 'calendar'} size={13} />
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <h4>{mission.title}</h4>
                          <p>{mission.description}</p>
                        </div>
                      </div>
                      <div className="stack-sm" style={{ flex: 'none', alignItems: 'flex-end', gap: 5 }}>
                        <span className="tag">{SCOPE_LABEL[mission.scope]}</span>
                        <span
                          className="tag"
                          style={{
                            color: (DIFFICULTY[mission.difficulty] ?? DIFFICULTY[1]).color,
                            borderColor: `${(DIFFICULTY[mission.difficulty] ?? DIFFICULTY[1]).color}55`,
                          }}
                        >
                          {DIFFICULTY[mission.difficulty]?.label ?? 'Facile'}
                        </span>
                      </div>
                    </div>

                    <div className="mission-reward" style={{ marginTop: 14 }}>
                      {mission.rewardCoins > 0 && <span><span className="gold">◈</span> {mission.rewardCoins.toLocaleString('fr-FR')}</span>}
                      {mission.rewardGems > 0 && <span><span style={{ color: 'var(--violet)' }}>◇</span> {mission.rewardGems}</span>}
                      {mission.rewardXp > 0 && <span style={{ color: 'var(--muted)' }}>+{mission.rewardXp} XP</span>}
                    </div>

                    <div className="mission-foot">
                      <Progress value={mission.progress} max={mission.target} tone={done ? 'green' : 'gold'} />
                      <span className="mono tiny muted" style={{ flex: 'none' }}>{mission.progress}/{mission.target}</span>
                      {readyToClaim ? (
                        <button
                          className="btn btn-gold btn-sm"
                          onClick={() => void claim(mission)}
                          disabled={claiming !== null}
                        >
                          {claiming === mission.id ? <span className="spinner" /> : 'Réclamer'}
                        </button>
                      ) : mission.claimed ? (
                        <span className="tag" style={{ color: 'var(--green)', borderColor: 'rgba(95,211,155,.3)' }}>
                          <Icon name="check" size={11} /> Réclamé
                        </span>
                      ) : (
                        <span className="tag">{percent}%</span>
                      )}
                    </div>

                    <div className="row-between tiny dim" style={{ marginTop: 10 }}>
                      <span className="row" style={{ gap: 5 }}>
                        <Icon name="clock" size={11} /> {mission.completesAt ? `Fin dans ${timeLeft(mission.completesAt)}` : 'Cycle en cours'}
                      </span>
                      <span className="mono">{percent}%</span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <div className="notice" style={{ marginTop: 22 }}>
            <Icon name="info" size={16} style={{ flex: 'none', marginTop: 1 }} />
            <div>
              {STATIC_DEMO
                ? 'En mode solo, la progression des missions est enregistrée dans ce navigateur. Chaque récompense est vérifiée au moment de la réclamation.'
                : 'Les missions se valident automatiquement depuis le serveur. Aucune progression n’est calculée dans ton navigateur : les récompenses sont vérifiées au moment de la réclamation.'}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function isReady(mission: MissionRow): boolean {
  return mission.progress >= mission.target && !mission.claimed;
}
