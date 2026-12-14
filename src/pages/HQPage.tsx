import { useEffect, useMemo, useState } from 'react';
import type { SoloExpedition, SoloExpeditionResult, SoloExpeditionTeamCard, SoloHQView, SoloPassTier, SoloTalent } from '@shared/types';
import { RARITY, SHARD, formatNumber } from '@shared/config';
import { api, useApi, useDocumentTitle } from '../lib/api';
import { cardArtSvg } from '../lib/art';
import { useApp } from '../store';
import { ArtImage } from '../components/ArtImage';
import { Empty, ErrorBox, Icon, Loading, Progress, Stat, Tabs } from '../components/ui';

type Tab = 'expeditions' | 'talents' | 'pass';

export default function HQPage() {
  useDocumentTitle('Quartier Général');
  const { data, loading, error, reload } = useApi<SoloHQView>('/solo/hq');
  const { refresh, toast, play } = useApp();
  const [tab, setTab] = useState<Tab>('expeditions');
  const [template, setTemplate] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (data && !template) setTemplate(data.templates[0]?.code ?? '');
  }, [data, template]);

  const active = data?.expedition ?? null;
  const remaining = active ? Math.max(0, Math.ceil((new Date(active.endsAt).getTime() - now) / 1000)) : 0;
  const selectedTemplate = data?.templates.find((entry) => entry.code === template) ?? null;
  const power = useMemo(() => {
    if (!data) return 0;
    return selected.reduce((sum, userCardId) => {
      const card = data.roster.find((entry) => entry.userCardId === userCardId);
      return sum + (card ? RARITY[card.rarity].tier : 0);
    }, 0);
  }, [data, selected]);
  const roster = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    if (!q) return data.roster;
    return data.roster.filter((card) => `${card.name} ${card.workName}`.toLowerCase().includes(q));
  }, [data, search]);
  const claimedPass = data?.pass.filter((tier) => tier.claimed).length ?? 0;
  const readyPass = data?.pass.filter((tier) => !tier.claimed && tier.progress >= tier.target).length ?? 0;
  const talentLevels = data?.stats.talentLevels ?? 0;

  function toggleCard(userCardId: number) {
    setSelected((current) => {
      if (current.includes(userCardId)) return current.filter((id) => id !== userCardId);
      if (current.length >= 3) return current;
      return [...current, userCardId];
    });
  }

  async function startExpedition() {
    if (!data || !selectedTemplate || busy) return;
    setBusy('start');
    try {
      const result = await api.post<SoloExpedition>('/solo/expedition/start', { template, cardIds: selected });
      toast(`Expédition lancée · ${result.templateName} · ${formatCountdown(result.durationMin * 60)}.`, 'gold');
      play('success');
      setSelected([]);
      reload();
      void refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Impossible de lancer l’expédition.', 'error');
      play('error');
    } finally {
      setBusy(null);
    }
  }

  async function collectExpedition() {
    if (busy) return;
    setBusy('collect');
    try {
      const result = await api.post<SoloExpeditionResult>('/solo/expedition/collect');
      toast(result.message, result.success ? 'gold' : 'error');
      play(result.success ? 'success' : 'error');
      reload();
      void refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Impossible de réclamer l’expédition.', 'error');
      play('error');
    } finally {
      setBusy(null);
    }
  }

  async function buyTalent(talent: SoloTalent) {
    if (busy || talent.maxed) return;
    setBusy(`talent-${talent.code}`);
    try {
      await api.post<{ code: string; level: number }>('/solo/talent/buy', { code: talent.code });
      toast(`Talent amélioré · ${talent.name} niveau ${talent.level + 1}.`, 'gold');
      play('success');
      reload();
      void refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Impossible d’améliorer ce talent.', 'error');
      play('error');
    } finally {
      setBusy(null);
    }
  }

  async function claimPass(tier: SoloPassTier) {
    if (busy) return;
    setBusy(`pass-${tier.id}`);
    try {
      const result = await api.post<{ coins: number; gems: number; shards: number; xp: number }>(`/solo/pass/${tier.id}/claim`);
      toast(`Palier « ${tier.title} » · +${formatNumber(result.coins)} ◈${result.gems ? ` · +${result.gems} ◇` : ''}${result.shards ? ` · +${formatNumber(result.shards)} ✦` : ''} · +${result.xp} XP.`, 'gold');
      play('success');
      reload();
      void refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Impossible de réclamer ce palier.', 'error');
      play('error');
    } finally {
      setBusy(null);
    }
  }

  const tabItems = [
    { key: 'expeditions', label: 'Expéditions', count: active ? 1 : data?.templates.length ?? 0 },
    { key: 'talents', label: 'Talents', count: data?.talents.length ?? 0 },
    { key: 'pass', label: 'Paliers', count: data?.pass.length ?? 0 },
  ];

  return (
    <div>
      <div className="page-head">
        <div className="eyebrow">Mode principal · Solo</div>
        <h1 className="page-title">Quartier <em>Général</em></h1>
        <p className="page-sub">
          Envoie ton équipe en expédition, améliore tes talents permanents et gravis les paliers du collectionneur.
          Tout se joue sans serveur, dans ce navigateur.
        </p>
      </div>

      {loading && <Loading label="Allumage du Quartier Général" />}
      {error && <ErrorBox message={error} onRetry={reload} />}

      {!loading && !error && data && (
        <>
          <div className="stat-grid" style={{ marginBottom: 22 }}>
            <Stat label="Niveau solo" value={data.level} sub={`${formatNumber(data.stats.uniqueCards)} cartes uniques · ${data.stats.completion}%`} />
            <Stat label="Expéditions" value={`${data.stats.expeditionsWon}/${data.stats.expeditionsDone}`} sub="réussies / terminées" />
            <Stat label="Talents" value={`${talentLevels}/30`} sub={talentLevels >= 30 ? 'Maîtrise complète' : 'Niveaux achetés'} />
            <Stat label="Paliers" value={`${claimedPass}/12`} gold sub={readyPass > 0 ? `${readyPass} récompense${readyPass > 1 ? 's' : ''} en attente` : 'Progression du QG'} />
          </div>

          <Tabs active={tab} onChange={(key) => setTab(key as Tab)} items={tabItems} />

          {tab === 'expeditions' && (
            <section style={{ marginTop: 20 }}>
              {active ? (
                <div className="panel panel-pad hq-live">
                  <div className="row-between wrap" style={{ gap: 16 }}>
                    <div>
                      <div className="eyebrow">Expédition en cours</div>
                      <h2 className="display" style={{ fontSize: 30, marginTop: 5 }}>{active.templateName}</h2>
                      <p className="muted small" style={{ marginTop: 4 }}>{active.description}</p>
                    </div>
                    <div className="hq-timer">
                      <b>{formatCountdown(remaining)}</b>
                      <span>{remaining > 0 ? 'avant le retour' : 'prête à réclamer'}</span>
                    </div>
                  </div>

                  <div className="hq-team" style={{ marginTop: 18 }}>
                    {active.team.map((card) => (
                      <div className="hq-team-card" key={card.userCardId}>
                        <CardArt card={card} />
                        <span className="hq-roster-name">{card.name}</span>
                      </div>
                    ))}
                  </div>

                  <div className="hq-expedition-meta">
                    <span><b>{active.power}</b> puissance</span>
                    <span><b>{active.chance}%</b> de réussite</span>
                    <span><b>◈ {formatNumber(active.rewardCoins)}</b></span>
                    {active.rewardGems > 0 && <span><b>◇ {active.rewardGems}</b></span>}
                    {active.rewardShards > 0 && <span><b>{SHARD} {formatNumber(active.rewardShards)}</b></span>}
                    <span><b>+{active.rewardXp} XP</b></span>
                  </div>

                  <button
                    className="btn btn-gold btn-block"
                    style={{ marginTop: 18 }}
                    disabled={remaining > 0 || busy !== null}
                    onClick={() => void collectExpedition()}
                  >
                    {busy === 'collect' ? <span className="spinner" /> : <Icon name={remaining > 0 ? 'clock' : 'sparkle'} size={15} />}
                    {remaining > 0 ? `Retour dans ${formatCountdown(remaining)}` : 'Réclamer l’expédition'}
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid-2">
                    {(data.templates ?? []).map((entry) => {
                      const chosen = entry.code === template;
                      return (
                        <button
                          type="button"
                          key={entry.code}
                          className={`hq-expedition-card ${chosen ? 'selected' : ''}`}
                          onClick={() => setTemplate(entry.code)}
                        >
                          <div className="row-between" style={{ gap: 10 }}>
                            <span className="tag"><Icon name="clock" size={11} /> {durationLabel(entry.durationMin)}</span>
                            <span className="tiny dim">Puissance {entry.minPower}+</span>
                          </div>
                          <h3 className="display" style={{ fontSize: 23, marginTop: 10 }}>{entry.name}</h3>
                          <p className="muted small" style={{ marginTop: 4, lineHeight: 1.55 }}>{entry.description}</p>
                          <div className="hq-rewards">
                            <span>◈ {formatNumber(entry.rewardCoins)}</span>
                            {entry.rewardGems > 0 && <span>◇ {entry.rewardGems}</span>}
                            <span>{SHARD} {formatNumber(entry.rewardShards)}</span>
                            <span>+{entry.rewardXp} XP</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="panel panel-pad" style={{ marginTop: 16 }}>
                    <div className="row-between wrap" style={{ gap: 12 }}>
                      <div>
                        <div className="eyebrow">Ton équipe</div>
                        <h3 className="display" style={{ fontSize: 24, marginTop: 4 }}>Choisis jusqu’à 3 cartes</h3>
                      </div>
                      <div className="hq-power">
                        <b>{power}</b>
                        <span>puissance{selectedTemplate ? ` / ${selectedTemplate.minPower} requise` : ''}</span>
                      </div>
                    </div>

                    <div className="search-input" style={{ marginTop: 14 }}>
                      <Icon name="search" size={15} />
                      <input
                        className="input"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Chercher dans ta collection…"
                      />
                    </div>

                    {roster.length === 0 ? (
                      <Empty title="Aucune carte trouvée" text="Essaie un autre nom, ou ouvre un booster pour agrandir ton équipe." emblem="◈" />
                    ) : (
                      <div className="hq-roster">
                        {roster.map((card) => {
                          const chosen = selected.includes(card.userCardId);
                          return (
                            <button
                              type="button"
                              key={card.userCardId}
                              className={`hq-roster-card ${chosen ? 'selected' : ''}`}
                              style={{ borderColor: chosen ? 'var(--gold)' : `${RARITY[card.rarity].color}44` }}
                              onClick={() => toggleCard(card.userCardId)}
                              title={`${card.name} · ${RARITY[card.rarity].label}`}
                            >
                              <CardArt card={card} />
                              <span className="hq-roster-name">{card.name}</span>
                              <span className="hq-roster-sub" style={{ color: RARITY[card.rarity].color }}>{RARITY[card.rarity].label}</span>
                              {chosen && <span className="hq-roster-check"><Icon name="check" size={11} /></span>}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="row-between wrap" style={{ gap: 12, marginTop: 16 }}>
                      <span className="small muted">{selected.length}/3 cartes sélectionnées</span>
                      <button
                        className="btn btn-sm btn-ghost"
                        onClick={() => setSelected(data.roster.slice(0, 3).map((card) => card.userCardId))}
                        disabled={roster.length === 0}
                      >
                        <Icon name="sparkle" size={13} /> Équipe auto
                      </button>
                      <button
                        className="btn btn-gold"
                        disabled={!selectedTemplate || selected.length === 0 || power < (selectedTemplate?.minPower ?? 0) || busy !== null}
                        onClick={() => void startExpedition()}
                      >
                        {busy === 'start' ? <span className="spinner" /> : <Icon name="compass" size={15} />}
                        Lancer l’expédition
                      </button>
                    </div>
                    {selectedTemplate && selected.length > 0 && power < selectedTemplate.minPower && (
                      <div className="notice" style={{ marginTop: 12 }}>
                        <Icon name="alert" size={15} />
                        <span>Il manque {selectedTemplate.minPower - power} puissance. Choisis des cartes plus rares.</span>
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          )}

          {tab === 'talents' && (
            <div className="grid-2" style={{ marginTop: 20 }}>
              {data.talents.map((talent) => {
                const affordable = data.coins >= talent.costCoins && data.gems >= talent.costGems;
                return (
                  <article className="panel panel-pad hq-talent" key={talent.code}>
                    <div className="row-between" style={{ gap: 10 }}>
                      <span className="hq-talent-icon"><Icon name={talent.icon} size={19} /></span>
                      <span className="tag">Niveau {talent.level}/{talent.maxLevel}</span>
                    </div>
                    <h3 className="display" style={{ fontSize: 22, marginTop: 10 }}>{talent.name}</h3>
                    <p className="muted small" style={{ marginTop: 4, lineHeight: 1.55 }}>{talent.description}</p>
                    <div className="hq-pips" aria-hidden="true">
                      {Array.from({ length: talent.maxLevel }, (_, index) => (
                        <i key={index} className={index < talent.level ? 'on' : ''} />
                      ))}
                    </div>
                    <div className="row-between small" style={{ gap: 8 }}>
                      <span className="gold">{talent.effect}</span>
                      <span className="tiny dim">{talent.maxed ? 'Maximum' : `Puis ${talent.nextEffect}`}</span>
                    </div>
                    <button
                      className="btn btn-gold btn-block"
                      style={{ marginTop: 12 }}
                      disabled={talent.maxed || !affordable || busy !== null}
                      onClick={() => void buyTalent(talent)}
                    >
                      {busy === `talent-${talent.code}` ? <span className="spinner" /> : <Icon name="sparkle" size={14} />}
                      {talent.maxed ? 'Talent au maximum' : `Améliorer · ◈ ${formatNumber(talent.costCoins)}${talent.costGems ? ` + ◇ ${talent.costGems}` : ''}`}
                    </button>
                  </article>
                );
              })}
            </div>
          )}

          {tab === 'pass' && (
            <section style={{ marginTop: 20 }}>
              <div className="notice" style={{ marginBottom: 14 }}>
                <Icon name="info" size={15} />
                <span>Chaque palier se réclame une seule fois. Les récompenses sont permanentes et s’ajoutent à ta sauvegarde.</span>
              </div>
              <div className="hq-pass">
                {data.pass.map((tier, index) => {
                  const ready = !tier.claimed && tier.progress >= tier.target;
                  return (
                    <article className={`hq-pass-row ${tier.claimed ? 'claimed' : ''} ${ready ? 'ready' : ''}`} key={tier.id}>
                      <span className="hq-pass-index">{index + 1}</span>
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="row-between wrap" style={{ gap: 8 }}>
                          <h4>{tier.title}</h4>
                          <span className="tiny dim mono">{tier.progress}/{tier.target}</span>
                        </div>
                        <p className="muted small" style={{ marginTop: 2 }}>{tier.description}</p>
                        <div style={{ marginTop: 7 }}><Progress value={tier.progress} max={tier.target} tone={tier.claimed ? 'green' : 'gold'} /></div>
                      </div>
                      <div className="hq-pass-reward">
                        <span className="gold">◈ {formatNumber(tier.rewardCoins)}</span>
                        {tier.rewardGems > 0 && <span style={{ color: 'var(--violet)' }}>◇ {tier.rewardGems}</span>}
                        {tier.rewardShards > 0 && <span className="shard-price">{SHARD} {formatNumber(tier.rewardShards)}</span>}
                        {tier.rewardXp > 0 && <span className="tiny dim">+{tier.rewardXp} XP</span>}
                      </div>
                      {tier.claimed ? (
                        <span className="tag" style={{ color: 'var(--green)', borderColor: 'rgba(95,211,155,.3)' }}><Icon name="check" size={11} /> Réclamé</span>
                      ) : ready ? (
                        <button className="btn btn-gold btn-sm" disabled={busy !== null} onClick={() => void claimPass(tier)}>
                          {busy === `pass-${tier.id}` ? <span className="spinner" /> : 'Réclamer'}
                        </button>
                      ) : (
                        <span className="tag"><Icon name="lock" size={10} /> À venir</span>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          <section className="panel panel-pad" style={{ marginTop: 24 }}>
            <div className="row-between wrap" style={{ gap: 10, marginBottom: 14 }}>
              <div>
                <div className="eyebrow">Journal du collectionneur</div>
                <h2 className="display" style={{ fontSize: 24, marginTop: 4 }}>Tes chiffres solo</h2>
              </div>
              <span className="tag">Sauvegarde locale</span>
            </div>
            <div className="grid-3 hq-journal">
              <div className="kv"><span className="k">Boosters ouverts</span><span className="v">{formatNumber(data.stats.packsOpened)}</span></div>
              <div className="kv"><span className="k">Sceaux gratuits</span><span className="v">{formatNumber(data.stats.freePacks)}</span></div>
              <div className="kv"><span className="k">Cartes forgées</span><span className="v">{formatNumber(data.stats.forgeCrafts)}</span></div>
              <div className="kv"><span className="k">Doublons fondus</span><span className="v">{formatNumber(data.stats.meltedCards)}</span></div>
              <div className="kv"><span className="k">Éclats gagnés</span><span className="v gold">{formatNumber(data.stats.shardsEarned)}</span></div>
              <div className="kv"><span className="k">Expéditions réussies</span><span className="v">{formatNumber(data.stats.expeditionsWon)}</span></div>
              <div className="kv"><span className="k">Série quotidienne</span><span className="v">{data.stats.dailyStreak} j</span></div>
              <div className="kv"><span className="k">Complétion</span><span className="v">{data.stats.completion}%</span></div>
              <div className="kv"><span className="k">Valeur de collection</span><span className="v">◈ {formatNumber(data.stats.totalValue)}</span></div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function CardArt({ card }: { card: SoloExpeditionTeamCard }) {
  const art = useMemo(
    () => cardArtSvg({
      artSeed: card.artSeed || `card:${card.cardId}:${card.name}`,
      palette: card.palette,
      glyph: card.glyph,
      workKind: card.workKind || 'anime',
      variant: card.variant,
      rarity: card.rarity,
    }),
    [card],
  );
  return (
    <span
      className="hq-card-art"
      style={{ background: `linear-gradient(160deg, ${card.palette.primary}, ${card.palette.secondary})` }}
    >
      <ArtImage url={card.imageUrl} fallback={art} alt={card.name} />
    </span>
  );
}

function formatCountdown(seconds: number): string {
  if (seconds <= 0) return 'Prête';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function durationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h} h ${m} min` : `${h} h`;
}
