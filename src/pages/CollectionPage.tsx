import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Card, CollectionStats, Work, WorkCompletion } from '@shared/types';
import { RARITIES, RARITY, VARIANTS, VARIANT } from '@shared/config';
import { api, useApi, useDebounced, useDocumentTitle } from '../lib/api';
import { useApp } from '../store';
import { CardTile } from '../components/CardTile';
import { UniverseCinematic } from '../components/Cinematic';
import { Empty, ErrorBox, Icon, Loading, Pagination, Progress, Stat, Tabs } from '../components/ui';

interface CollectionResponse {
  items: Card[];
  total: number;
  page: number;
  pages: number;
}

export default function CollectionPage() {
  const { toast, play, refresh, user } = useApp();
  const [mode, setMode] = useState('owned');
  const [rarity, setRarity] = useState('');
  const [variant, setVariant] = useState('');
  const [kind, setKind] = useState('');
  const [work, setWork] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('rarity');
  const [page, setPage] = useState(1);
  const [claiming, setClaiming] = useState<number | null>(null);
  const [cinematic, setCinematic] = useState<{ name: string; glyph: string; color: string; gems: number } | null>(null);
  const debounced = useDebounced(q, 280);
  useDocumentTitle('Collection');

  const { data: stats, reload: reloadStats } = useApi<CollectionStats>('/collection/stats');
  const { data: completions, reload: reloadCompletions } = useApi<WorkCompletion[]>('/collection/completions');
  const { data: works } = useApi<{ works: Work[] }>('/works?limit=48&sort=name');
  const path = `/collection?mode=${mode}&rarity=${rarity}&variant=${variant}&kind=${kind}&work=${work}&q=${encodeURIComponent(debounced)}&sort=${sort}&page=${page}&limit=36`;
  const { data, loading, error, reload } = useApi<CollectionResponse>(path, [mode, rarity, variant, kind, work, sort, page]);

  useEffect(() => { setPage(1); }, [mode, rarity, variant, kind, work, sort, debounced]);

  const claimable = useMemo(() => (completions ?? []).filter((item) => item.owned > 0).slice(0, 0), [completions]);
  const closeToDone = useMemo(() => (completions ?? []).filter((item) => item.owned > 0 && item.percent < 100).slice(0, 5), [completions]);
  const claimableWork = (completions ?? []).find((item) => item.percent >= 100 && !item.claimed);

  async function claim(workRow: WorkCompletion) {
    setClaiming(workRow.id);
    try {
      const result = await api.post<{ gems: number }>(`/collection/claim/${workRow.id}`);
      toast(`« ${workRow.name} » complété · +${result.gems} gems.`, 'gold');
      play('divine');
      if (!user?.settings?.reducedMotion) {
        setCinematic({
          name: workRow.name,
          glyph: workRow.glyph || '◈',
          color: workRow.palette?.primary ?? '#d4af37',
          gems: result.gems,
        });
      }
      reloadCompletions();
      reloadStats();
      void refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Récompense indisponible', 'error');
    } finally {
      setClaiming(null);
    }
  }

  async function favorite(card: Card) {
    try {
      await api.post(`/collection/favorite-card/${card.id}`);
      reload();
      reloadStats();
      toast('Favori mis à jour.', 'gold');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Action impossible', 'error');
    }
  }

  return (
    <div>
      <div className="page-head">
        <div className="eyebrow">Coffre personnel</div>
        <h1 className="page-title">Ta <em>collection</em></h1>
        <p className="page-sub">Chaque carte est réelle, persistante et unique par son histoire. Filtre, trie, complète les univers.</p>
      </div>

      <div className="stat-grid section">
        <Stat label="Valeur indicative" value={(stats?.totalValue ?? 0).toLocaleString('fr-FR')} sub="◈ coins" gold />
        <Stat label="Cartes uniques" value={(stats?.uniqueCards ?? 0).toLocaleString('fr-FR')} sub={`sur ${(stats?.catalogSize ?? 0).toLocaleString('fr-FR')} au catalogue`} />
        <Stat label="Complétion" value={`${stats?.completion ?? 0}%`} sub={`${stats?.cardsOwned ?? 0} exemplaires`} />
        <Stat label="Divine & Secret" value={(stats?.divineCount ?? 0) + (stats?.secretCount ?? 0)} sub={`${stats?.divineCount ?? 0} Divine · ${stats?.secretCount ?? 0} Secret`} />
      </div>

      <div className="grid-2-1 section">
        <div>
          <Tabs
            active={mode}
            onChange={setMode}
            items={[
              { key: 'owned', label: 'Possédées' },
              { key: 'duplicates', label: 'Doublons' },
              { key: 'favorites', label: 'Favoris', count: stats?.favorites },
              { key: 'missing', label: 'Manquantes' },
            ]}
          />

          {mode === 'missing' && (
            <div className="notice" style={{ marginTop: 14 }}>
              <Icon name="flame" size={16} style={{ flex: 'none', marginTop: 1 }} />
              <span className="grow">
                Une carte te manque ? La Forge peut la créer avec tes éclats, gagnés en fondant les doublons.
              </span>
              <Link to="/forge" className="btn btn-sm btn-gold no-wrap">Ouvrir la Forge</Link>
            </div>
          )}

          <div className="filters" style={{ marginTop: 16 }}>
            <div className="search-input">
              <Icon name="search" size={15} />
              <input className="input" placeholder="Nom, univers, personnage…" value={q} onChange={(event) => setQ(event.target.value)} />
            </div>
            <select className="select" style={{ width: 140 }} value={rarity} onChange={(event) => setRarity(event.target.value)}>
              <option value="">Toutes raretés</option>
              {RARITIES.map((item) => <option key={item} value={item}>{RARITY[item].label}</option>)}
            </select>
            <select className="select" style={{ width: 150 }} value={variant} onChange={(event) => setVariant(event.target.value)}>
              <option value="">Toutes éditions</option>
              {VARIANTS.map((item) => <option key={item} value={item}>{VARIANT[item].label}</option>)}
            </select>
            <select className="select" style={{ width: 130 }} value={kind} onChange={(event) => setKind(event.target.value)}>
              <option value="">Tout type</option>
              <option value="anime">Anime</option>
              <option value="manga">Manga</option>
              <option value="game">Jeu vidéo</option>
            </select>
            <select className="select" style={{ width: 180 }} value={work} onChange={(event) => setWork(event.target.value)}>
              <option value="">Tous les univers</option>
              {(works?.works ?? []).map((entry) => <option key={entry.id} value={entry.slug}>{entry.name}</option>)}
            </select>
            <select className="select" style={{ width: 180 }} value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="rarity">Rareté (rares d’abord)</option>
              <option value="recent">Ajout récent</option>
              <option value="value">Valeur</option>
              <option value="name">Nom</option>
            </select>
            <span className="filter-count">{data?.total ?? 0} cartes</span>
          </div>

          {loading && <Loading />}
          {error && <ErrorBox message={error} onRetry={reload} />}
          {!loading && !error && (data?.items?.length ?? 0) === 0 && (
            <Empty
              title={mode === 'missing' ? 'Aucune carte manquante' : 'Rien ici pour l’instant'}
              text={mode === 'missing' ? 'Avec ces filtres, ta collection est complète. Impressionnant.' : 'Ouvre un booster ou achète une carte pour commencer cette section.'}
              action={<Link to="/shop" className="btn btn-gold">Ouvrir un booster</Link>}
              emblem="◇"
            />
          )}

          <div className="grid-cards">
            {(data?.items ?? []).map((card) => (
              <div key={card.id} style={{ position: 'relative' }}>
                <CardTile card={card} count={card.copies} dim={mode === 'missing' || !card.owned} />
                {mode !== 'missing' && card.owned !== undefined && (
                  <button
                    className="icon-btn"
                    style={{ position: 'absolute', left: 10, bottom: 10, zIndex: 9, width: 28, height: 28, background: 'rgba(5,5,9,.75)' }}
                    onClick={() => favorite(card)}
                    aria-label="Ajouter aux favoris"
                  >
                    <Icon name="heart" size={13} style={{ color: card.favorite ? 'var(--gold)' : 'var(--muted)' }} />
                  </button>
                )}
              </div>
            ))}
          </div>

          <Pagination page={page} pages={data?.pages ?? 1} onChange={setPage} />
        </div>

        <aside className="stack" style={{ gap: 16 }}>
          <div className="panel panel-pad">
            <div className="eyebrow" style={{ marginBottom: 10 }}>Répartition par rareté</div>
            {RARITIES.map((item) => {
              const count = stats?.byRarity?.[item] ?? 0;
              if (!count) return null;
              return (
                <div key={item} className="bar-row" style={{ marginBottom: 7 }}>
                  <span style={{ color: RARITY[item].color }}>{RARITY[item].label}</span>
                  <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.min(100, (count / 30) * 100)}%`, background: RARITY[item].color }} /></div>
                  <span className="mono" style={{ textAlign: 'right' }}>{count}</span>
                </div>
              );
            })}
            {(!stats || stats.cardsOwned === 0) && <p className="muted small">Aucune carte pour le moment.</p>}
          </div>

          <div className="panel panel-pad">
            <div className="row-between" style={{ marginBottom: 10 }}>
              <div className="eyebrow">Complétion</div>
              <span className="mono small gold">{stats?.completion ?? 0}%</span>
            </div>
            <Progress value={stats?.completion ?? 0} size="lg" />
            <div className="row-between tiny dim" style={{ marginTop: 6 }}><span>{stats?.uniqueCards ?? 0} uniques</span><span>{stats?.catalogSize ?? 0} au catalogue</span></div>
            <hr className="divider" />
            <div className="kv"><span className="k">Doublons</span><span className="v">{stats?.duplicates ?? 0}</span></div>
            <div className="kv"><span className="k">Favoris</span><span className="v">{stats?.favorites ?? 0}</span></div>
            <div className="kv"><span className="k">Univers explorés</span><span className="v">{stats?.discoveredWorks ?? 0}/{stats?.totalWorks ?? 0}</span></div>
            <div className="kv"><span className="k">Personnages découverts</span><span className="v">{stats?.discoveredCharacters ?? 0}/{stats?.totalCharacters ?? 0}</span></div>
          </div>

          {claimableWork && (
            <div className="panel panel-pad" style={{ borderColor: 'rgba(212,175,55,.4)' }}>
              <div className="eyebrow">À réclamer</div>
              <div className="small strong" style={{ marginTop: 5 }}>{claimableWork.name}</div>
              <p className="tiny muted" style={{ marginTop: 4, marginBottom: 10 }}>Collection complète. Récompense exclusive en attente.</p>
              <button className="btn btn-gold btn-sm btn-block" onClick={() => claim(claimableWork)} disabled={claiming === claimableWork.id}>
                {claiming === claimableWork.id ? <span className="spinner" /> : <Icon name="trophy" size={14} />} Réclamer ◇ {claimableWork.rewardGems}
              </button>
            </div>
          )}

          <div className="panel panel-pad">
            <div className="eyebrow" style={{ marginBottom: 10 }}>Presque complètes</div>
            {closeToDone.length === 0 && <p className="muted small">Commence à collectionner un univers pour suivre sa progression.</p>}
            <div className="stack-sm">
              {closeToDone.map((work) => (
                <div key={work.id}>
                  <div className="row-between small"><Link to={`/universe/${work.slug}`} className="clamp-1">{work.name}</Link><span className="mono tiny gold">{work.owned}/{work.total}</span></div>
                  <div style={{ marginTop: 4 }}><Progress value={work.owned} max={work.total} /></div>
                </div>
              ))}
            </div>
            <Link to="/catalog" className="btn btn-sm btn-ghost btn-block" style={{ marginTop: 12 }}>Explorer la Sphère</Link>
          </div>

          {claimable.length > 0 && <span style={{ display: 'none' }}>{claimable.length}</span>}
        </aside>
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
