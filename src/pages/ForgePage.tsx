import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ForgeCard, ForgeCardList, ForgeSummary } from '@shared/types';
import { FORGE_CRAFT, RARITIES, RARITY, SHARD } from '@shared/config';
import { api, useApi, useDebounced, useDocumentTitle } from '../lib/api';
import { useApp } from '../store';
import { CardTile } from '../components/CardTile';
import { Empty, ErrorBox, Icon, Loading, Modal, Pagination, Stat, Tabs } from '../components/ui';

type Tab = 'craft' | 'melt';

export default function ForgePage() {
  const { toast, play, refresh } = useApp();
  const [tab, setTab] = useState<Tab>('craft');
  const [q, setQ] = useState('');
  const [rarity, setRarity] = useState('');
  const [kind, setKind] = useState('');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const debounced = useDebounced(q, 260);
  useDocumentTitle('La Forge');

  const { data: summary, error: summaryError, reload: reloadSummary } = useApi<ForgeSummary>('/forge/summary');
  const path = `/forge/cards?q=${encodeURIComponent(debounced)}&rarity=${rarity}&kind=${kind}&page=${page}`;
  const { data: cards, loading, error, reload } = useApi<ForgeCardList>(path, [rarity, kind, page]);

  useEffect(() => {
    setPage(1);
  }, [debounced, rarity, kind]);

  async function refreshAll() {
    reloadSummary();
    reload();
    await refresh();
  }

  async function craft(card: ForgeCard) {
    setBusy(`craft-${card.id}`);
    setActionError(null);
    try {
      const result = await api.post<{ cost: number; shards: number }>('/forge/craft', { cardId: card.id });
      toast(`« ${card.name} » forgée · −${result.cost.toLocaleString('fr-FR')} éclats.`, 'gold');
      play('success');
      await refreshAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Forge impossible.');
      play('error');
    } finally {
      setBusy(null);
    }
  }

  async function meltOne(cardId: number) {
    setBusy(`melt-${cardId}`);
    setActionError(null);
    try {
      const result = await api.post<{ melted: number; shards: number }>('/forge/melt', { cardId });
      toast(`Doublon fondu · +${result.shards.toLocaleString('fr-FR')} éclats.`, 'gold');
      play('coin');
      await refreshAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Fonte impossible.');
      play('error');
    } finally {
      setBusy(null);
    }
  }

  async function meltAll() {
    setBusy('melt-all');
    setActionError(null);
    try {
      const result = await api.post<{ melted: number; shards: number }>('/forge/melt', { all: true });
      toast(`${result.melted} doublons fondus · +${result.shards.toLocaleString('fr-FR')} éclats.`, 'gold');
      play('divine');
      setConfirmOpen(false);
      await refreshAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Fonte impossible.');
      play('error');
    } finally {
      setBusy(null);
    }
  }

  const hasDuplicates = (summary?.meltableCount ?? 0) > 0;

  return (
    <div>
      <div className="page-head row-between wrap">
        <div>
          <div className="eyebrow">Économie des éclats</div>
          <h1 className="page-title">La <em>Forge</em></h1>
          <p className="page-sub">
            Les doublons ne dorment plus. Fonds-les en <span className="shard">Éclats</span>, puis forge les cartes
            qui manquent à ta collection. La première copie, les favoris et les cartes en vente sont protégés.
          </p>
        </div>
        <div className="shard-balance">
          <span className="shard-glyph">{SHARD}</span>
          <div>
            <div className="shard-value">{(summary?.shards ?? 0).toLocaleString('fr-FR')}</div>
            <div className="tiny dim">éclats disponibles</div>
          </div>
        </div>
      </div>

      {summaryError && <ErrorBox message={summaryError} onRetry={reloadSummary} />}

      <div className="stat-grid section">
        <Stat label="Éclats" value={`${SHARD} ${(summary?.shards ?? 0).toLocaleString('fr-FR')}`} sub="Monnaie de la Forge" gold />
        <Stat label="Doublons à fondre" value={summary?.meltableCount ?? 0} sub={`✦ ${(summary?.meltableValue ?? 0).toLocaleString('fr-FR')} en attente`} />
        <Stat label="Cartes forgeables" value={(summary?.craftableCount ?? 0).toLocaleString('fr-FR')} sub="Cartes de base du catalogue" />
        <Stat label="Cartes forgées" value={summary?.forgeCrafts ?? 0} sub="Depuis le début" />
      </div>

      <Tabs
        active={tab}
        onChange={(key) => setTab(key as Tab)}
        items={[
          { key: 'craft', label: 'Forger une carte', count: summary?.craftableCount },
          { key: 'melt', label: 'Fondre les doublons', count: summary?.meltableCount },
        ]}
      />

      {actionError && <div style={{ marginTop: 16 }}><ErrorBox message={actionError} /></div>}

      {tab === 'craft' ? (
        <section style={{ marginTop: 20 }}>
          <div className="notice" style={{ marginBottom: 18 }}>
            <Icon name="sparkle" size={16} style={{ flex: 'none', marginTop: 1 }} />
            <span>
                            Une carte forgeable coûte de {SHARD} {FORGE_CRAFT.common.toLocaleString('fr-FR')} à {SHARD} {FORGE_CRAFT.secret.toLocaleString('fr-FR')} éclats selon sa rareté, avant les réductions du QG. Les cartes à série numérotée restent exclusives aux boosters.
            </span>
          </div>

          <div className="filters">
            <div className="search-input">
              <Icon name="search" size={15} />
              <input className="input" placeholder="Nom, univers, personnage…" value={q} onChange={(event) => setQ(event.target.value)} />
            </div>
            <select className="select" style={{ width: 150 }} value={rarity} onChange={(event) => setRarity(event.target.value)}>
              <option value="">Toutes raretés</option>
              {RARITIES.map((item) => <option key={item} value={item}>{RARITY[item].label}</option>)}
            </select>
            <select className="select" style={{ width: 140 }} value={kind} onChange={(event) => setKind(event.target.value)}>
              <option value="">Tout type</option>
              <option value="anime">Anime</option>
              <option value="manga">Manga</option>
              <option value="game">Jeu vidéo</option>
            </select>
            <span className="filter-count">{cards?.total ?? 0} cartes</span>
          </div>

          {loading && <Loading label="Chauffe du fourneau" />}
          {error && <ErrorBox message={error} onRetry={reload} />}
          {!loading && !error && (cards?.items?.length ?? 0) === 0 && (
            <Empty title="Aucune carte à forger" text="Aucune carte ne correspond à ces filtres. Essaie une autre rareté ou un autre univers." emblem="✦" />
          )}

          <div className="grid-cards dense">
            {(cards?.items ?? []).map((card) => (
              <div className="forge-tile" key={card.id}>
                <CardTile card={card} count={card.ownedCount} dim={card.ownedCount === 0} />
                <div className="forge-tile-foot">
                  <div style={{ minWidth: 0 }}>
                    <div className="tiny dim clamp-1">{card.ownedCount > 0 ? `Possédée ×${card.ownedCount}` : 'Manquante'}</div>
                    <div className="shard-price">{SHARD} {card.forgeCost.toLocaleString('fr-FR')}</div>
                  </div>
                  <button
                    className={`btn btn-sm ${card.affordable ? 'btn-gold' : 'btn-ghost'}`}
                    disabled={!card.affordable || busy !== null}
                    onClick={() => void craft(card)}
                    title={card.affordable ? `Forger pour ${card.forgeCost} éclats` : `Il manque ${card.forgeCost - (summary?.shards ?? 0)} éclats`}
                  >
                    {busy === `craft-${card.id}` ? <span className="spinner" /> : 'Forger'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <Pagination page={page} pages={cards?.pages ?? 1} onChange={setPage} />
        </section>
      ) : (
        <section style={{ marginTop: 20 }}>
          <div className="panel panel-pad" style={{ marginBottom: 18, borderColor: 'rgba(95,240,208,.25)', background: 'linear-gradient(120deg, rgba(95,240,208,.08), rgba(10,10,15,.9))' }}>
            <div className="row-between wrap" style={{ gap: 14 }}>
              <div>
                <div className="eyebrow">Recyclage</div>
                <h3 className="display" style={{ fontSize: 26, marginTop: 4 }}>
                  {hasDuplicates ? `${summary?.meltableCount} doublons prêts à fondre` : 'Aucun doublon à fondre'}
                </h3>
                <p className="muted small" style={{ marginTop: 4 }}>
                  {hasDuplicates
                    ? `Valeur totale : ${SHARD} ${(summary?.meltableValue ?? 0).toLocaleString('fr-FR')} éclats.`
                    : 'Ouvre des boosters pour obtenir des doubles, puis reviens.'}
                </p>
              </div>
              <button className="btn btn-gold" disabled={!hasDuplicates || busy !== null} onClick={() => setConfirmOpen(true)}>
                {busy === 'melt-all' ? <span className="spinner" /> : <Icon name="flame" size={15} />}
                Tout fondre · {SHARD} {(summary?.meltableValue ?? 0).toLocaleString('fr-FR')}
              </button>
            </div>
          </div>

          {!hasDuplicates ? (
            <Empty
              title="Rien à recycler"
              text="Les cartes uniques, favorites et en vente restent dans ton inventaire. Les doublons apparaîtront ici."
              action={<Link to="/boosters" className="btn btn-gold">Ouvrir un booster</Link>}
              emblem="♻"
            />
          ) : (
            <div className="forge-melt-list">
              {(summary?.groups ?? []).map((group) => (
                <div className="forge-melt-row" key={group.cardId}>
                  <span className="forge-rarity-dot" style={{ background: RARITY[group.rarity].color, boxShadow: `0 0 12px ${RARITY[group.rarity].color}` }} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="small strong clamp-1">{group.name}</div>
                    <div className="tiny dim">
                      {group.workName} · {RARITY[group.rarity].label} · {SHARD} {group.unit.toLocaleString('fr-FR')} par copie
                    </div>
                  </div>
                  <span className="tag" style={{ color: RARITY[group.rarity].color, borderColor: `${RARITY[group.rarity].color}55` }}>
                    ×{group.extra}
                  </span>
                  <span className="shard-price no-wrap">{SHARD} {group.total.toLocaleString('fr-FR')}</span>
                  <button
                    className="btn btn-sm btn-ghost no-wrap"
                    disabled={busy !== null}
                    onClick={() => void meltOne(group.cardId)}
                  >
                    {busy === `melt-${group.cardId}` ? <span className="spinner" /> : 'Fondre 1'}
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="notice" style={{ marginTop: 18 }}>
            <Icon name="shield" size={16} style={{ flex: 'none', marginTop: 1 }} />
            <span>
              Sont toujours conservés : la première copie de chaque carte, les favoris, les cartes en vente et toutes
              les éditions numérotées. La fonte est définitive.
            </span>
          </div>
        </section>
      )}

      <div className="section" style={{ marginTop: 36 }}>
        <div className="grid-3">
          <div className="panel panel-pad">
            <Icon name="cards" size={20} style={{ color: 'var(--gold)' }} />
            <h3 className="display" style={{ fontSize: 21, marginTop: 10 }}>1 · Ouvre</h3>
            <p className="muted small" style={{ marginTop: 5 }}>Les boosters rapportent des cartes, donc des doublons.</p>
          </div>
          <div className="panel panel-pad">
            <Icon name="flame" size={20} style={{ color: 'var(--gold)' }} />
            <h3 className="display" style={{ fontSize: 21, marginTop: 10 }}>2 · Fonds</h3>
            <p className="muted small" style={{ marginTop: 5 }}>Chaque double donne des éclats selon sa rareté.</p>
          </div>
          <div className="panel panel-pad">
            <Icon name="sparkle" size={20} style={{ color: 'var(--gold)' }} />
            <h3 className="display" style={{ fontSize: 21, marginTop: 10 }}>3 · Forge</h3>
            <p className="muted small" style={{ marginTop: 5 }}>Crée la carte précise qui manque à un univers.</p>
          </div>
        </div>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Fondre tous les doublons ?"
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setConfirmOpen(false)} disabled={busy !== null}>Annuler</button>
            <button className="btn btn-gold" onClick={() => void meltAll()} disabled={busy !== null}>
              {busy === 'melt-all' ? <span className="spinner" /> : <Icon name="flame" size={14} />}
              Fondre · +{SHARD} {(summary?.meltableValue ?? 0).toLocaleString('fr-FR')}
            </button>
          </>
        }
      >
        <p className="muted small" style={{ lineHeight: 1.65 }}>
          Tu vas fondre <b>{summary?.meltableCount ?? 0} doublons</b> et gagner{' '}
          <b className="shard">{SHARD} {(summary?.meltableValue ?? 0).toLocaleString('fr-FR')} éclats</b>.
          La première copie de chaque carte, les favoris, les cartes en vente et les éditions numérotées sont conservés.
        </p>
        <div className="panel panel-pad" style={{ marginTop: 14 }}>
          <div className="kv"><span className="k">Doublons fondus</span><span className="v">{summary?.meltableCount ?? 0}</span></div>
          <div className="kv"><span className="k">Éclats gagnés</span><span className="v gold">{SHARD} {(summary?.meltableValue ?? 0).toLocaleString('fr-FR')}</span></div>
          <div className="kv"><span className="k">Nouveau solde</span><span className="v">{SHARD} {((summary?.shards ?? 0) + (summary?.meltableValue ?? 0)).toLocaleString('fr-FR')}</span></div>
        </div>
        <div className="tiny dim" style={{ marginTop: 12 }}>Cette action est définitive.</div>
      </Modal>
    </div>
  );
}
