import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Character, Work } from '@shared/types';
import { useApi, useDebounced, useDocumentTitle } from '../lib/api';
import { CharacterTile, Empty, ErrorBox, Icon, Loading, Pagination, SectionHead, WorkTile } from '../components/ui';

const VIEWS = [
  { key: 'anime', label: 'Anime', icon: '▣', description: 'Les séries animées qui ont marqué leur époque.' },
  { key: 'manga', label: 'Manga', icon: '✒', description: 'Le papier, l’encre et les récits fondateurs.' },
  { key: 'games', label: 'Jeux vidéo', icon: '◈', description: 'Des mondes jouables aux récits inoubliables.' },
  { key: 'anime-characters', label: "Personnages d'anime", icon: '魂', description: 'Héros, antagonistes et figures cultes de l’animation.' },
  { key: 'game-characters', label: 'Personnages de jeux vidéo', icon: '⚔', description: 'Protagonistes, boss et légendes jouables.' },
];

interface Summary {
  counts: { works: number; characters: number; cards: number; baseCards: number; anime: number; manga: number; games: number; eventCards: number };
  featured: Work[];
  recent: Work[];
}

export default function EncyclopediaPage() {
  const { category } = useParams();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('popularity');
  const [page, setPage] = useState(1);
  const [workFilter, setWorkFilter] = useState('');
  const debounced = useDebounced(query, 280);
  const view = VIEWS.find((item) => item.key === category);
  const isCharacters = category === 'anime-characters' || category === 'game-characters';
  const charCategory = category === 'game-characters' ? 'game' : 'anime';
  const workKind = category === 'games' ? 'game' : category === 'manga' ? 'manga' : 'anime';

  useDocumentTitle(view ? view.label : 'La Sphère');
  useEffect(() => { setPage(1); }, [category, sort, debounced, workFilter]);

  const { data: summary } = useApi<Summary>('/catalog/summary');
  const { data: worksIndex } = useApi<{ works: Work[] }>('/works?limit=250&sort=name');
  const { data: topCharacters } = useApi<{ characters: Character[] }>('/characters?limit=12&sort=popularity');

  const listPath = !view ? null
    : isCharacters
      ? `/characters?category=${charCategory}&q=${encodeURIComponent(debounced)}&sort=${sort}&page=${page}${workFilter ? `&work=${workFilter}` : ''}`
      : `/works?kind=${workKind}&q=${encodeURIComponent(debounced)}&sort=${sort}&page=${page}`;
  const { data: list, loading, error, reload } = useApi<any>(listPath, [page]);

  const total = list?.total ?? 0;
  const pages = list?.pages ?? 1;

  if (!category) {
    return (
      <div>
        <div className="page-head">
          <div className="eyebrow">Encyclopédie du multivers</div>
          <h1 className="page-title">La <em>Sphère</em></h1>
          <p className="page-sub">
            Tous les univers de COLLECTOR, reliés entre eux : anime, manga, jeux vidéo et les personnages qui les habitent.
            Consulte librement les fiches, même sans posséder une carte.
          </p>
        </div>

        <div className="stat-grid" style={{ marginBottom: 30 }}>
          <div className="stat"><div className="k">Univers</div><div className="v gold">{summary?.counts.works?.toLocaleString('fr-FR') ?? '—'}</div><div className="sub">Fiches complètes</div></div>
          <div className="stat"><div className="k">Personnages</div><div className="v">{summary?.counts.characters?.toLocaleString('fr-FR') ?? '—'}</div><div className="sub">Liés à leur œuvre</div></div>
          <div className="stat"><div className="k">Cartes</div><div className="v">{summary?.counts.cards?.toLocaleString('fr-FR') ?? '—'}</div><div className="sub">Une par personnage</div></div>
          {summary && summary.counts.eventCards > 0 && <div className="stat"><div className="k">Éditions d’événement</div><div className="v">{summary.counts.eventCards}</div><div className="sub">Séries numérotées</div></div>}
        </div>

        <div className="grid-2" style={{ gap: 14, marginBottom: 38 }}>
          {VIEWS.map((entry) => {
            const counts = entry.key === 'anime' ? summary?.counts.anime
              : entry.key === 'manga' ? summary?.counts.manga
              : entry.key === 'games' ? summary?.counts.games
              : summary?.counts.characters;
            return (
              <Link key={entry.key} to={`/catalog/${entry.key}`} className="panel panel-pad panel-hover panel-corner" style={{ minHeight: 130 }}>
                <div className="row-between">
                  <div className="row" style={{ gap: 12 }}>
                    <span style={{ fontFamily: 'var(--font-display)', fontSize: 30, color: 'var(--gold)' }}>{entry.icon}</span>
                    <div>
                      <h3 className="display" style={{ fontSize: 23 }}>{entry.label}</h3>
                      <p className="muted small" style={{ marginTop: 3 }}>{entry.description}</p>
                    </div>
                  </div>
                  <div className="right" style={{ textAlign: 'right' }}>
                    <div className="mono small gold">{counts?.toLocaleString('fr-FR') ?? '—'}</div>
                    <div className="tiny dim">{entry.key.includes('character') ? 'personnages' : 'œuvres'}</div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>

        <div className="section">
          <SectionHead eyebrow="Sélection" title="Univers incontournables" action={<Link to="/catalog/anime" className="btn btn-sm btn-ghost">Explorer</Link>} />
          <div className="grid-works">
            {(summary?.featured ?? []).slice(0, 8).map((work) => <WorkTile key={work.id} work={work} />)}
          </div>
        </div>

        <div className="section">
          <SectionHead eyebrow="Visages" title="Personnages les plus recherchés" />
          <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
            {(topCharacters?.characters ?? []).slice(0, 12).map((character) => <CharacterTile key={character.id} character={character} />)}
          </div>
        </div>

        <div className="section">
          <SectionHead eyebrow="Nouveaux mondes" title="Ajouts récents" />
          <div className="grid-works">
            {(summary?.recent ?? []).map((work) => <WorkTile key={work.id} work={work} />)}
          </div>
        </div>
      </div>
    );
  }

  if (!view) {
    return <Empty title="Catégorie inconnue" text="Cette catégorie n’existe pas dans la Sphère." action={<Link to="/catalog" className="btn btn-ghost">Retour à la Sphère</Link>} />;
  }

  return (
    <div>
      <div className="page-head">
        <div className="eyebrow">Encyclopédie · {view.label}</div>
        <h1 className="page-title">{isCharacters ? 'Les <em>visages</em> du multivers' : 'Des <em>mondes</em> entiers'}</h1>
        <p className="page-sub">{view.description} Chaque fiche est reliée à ses personnages et à ses cartes.</p>
      </div>

      <div className="filters">
        <div className="search-input">
          <Icon name="search" size={16} />
          <input className="input" placeholder={isCharacters ? 'Rechercher un personnage…' : 'Rechercher une œuvre…'} value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        {isCharacters && (
          <select className="select" style={{ width: 220 }} value={workFilter} onChange={(event) => setWorkFilter(event.target.value)}>
            <option value="">Toutes les œuvres</option>
            {(worksIndex?.works ?? []).filter((work) => (charCategory === 'game' ? work.kind === 'game' : work.kind !== 'game')).map((work) => (
              <option key={work.id} value={work.slug}>{work.name}</option>
            ))}
          </select>
        )}
        <select className="select" style={{ width: 170 }} value={sort} onChange={(event) => setSort(event.target.value)}>
          <option value="popularity">Popularité</option>
          <option value="name">Nom (A–Z)</option>
          {!isCharacters && <option value="year">Année</option>}
          <option value="cards">Cartes</option>
          {isCharacters && <option value="rarity">Rareté max</option>}
        </select>
        <span className="filter-count">{total.toLocaleString('fr-FR')} résultats</span>
      </div>

      <div className="row wrap" style={{ gap: 6, marginBottom: 20 }}>
        {VIEWS.map((entry) => (
          <Link key={entry.key} to={`/catalog/${entry.key}`} className={`chip ${entry.key === category ? 'active' : ''}`}>{entry.label}</Link>
        ))}
      </div>

      {loading && <Loading label="Exploration de la Sphère" />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {!loading && !error && total === 0 && (
        <Empty title="Aucun résultat" text="Essaie un autre terme ou retire les filtres." emblem="◎" />
      )}

      {!loading && !error && isCharacters && (
        <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
          {(list?.characters ?? []).map((character: Character) => <CharacterTile key={character.id} character={character} />)}
        </div>
      )}

      {!loading && !error && !isCharacters && (
        <div className="grid-works">
          {(list?.works ?? []).map((work: Work) => <WorkTile key={work.id} work={work} />)}
        </div>
      )}

      <Pagination page={page} pages={pages} onChange={setPage} />
    </div>
  );
}
