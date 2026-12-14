import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Card, Character, Work } from '@shared/types';
import { RARITIES, RARITY, WORK_KIND_LABEL } from '@shared/config';
import { api, useApi, useDocumentTitle } from '../lib/api';
import { STATIC_DEMO } from '../lib/staticData';
import { useApp } from '../store';
import { workArtSvg } from '../lib/art';
import { imageCredit } from '../lib/images';
import { ArtImage } from '../components/ArtImage';
import { CardTile } from '../components/CardTile';
import { CharacterTile, Empty, ErrorBox, Icon, Loading, Progress, SectionHead, Stat, Tabs } from '../components/ui';

interface WorkDetailResponse {
  work: Work;
  characters: Character[];
  cards: Card[];
  completion: { owned: number; total: number; percent: number; claimed: boolean; rewardGems: number; rewardCoins: number; rewardTitle: string };
  rarityBreakdown: { rarity: string; n: number }[];
}

export default function WorkDetailPage() {
  const { slug = '' } = useParams();
  const { user, refresh, toast, play } = useApp();
  const { data, loading, error, reload } = useApi<WorkDetailResponse>(slug ? `/works/${slug}` : null, [slug]);
  const [tab, setTab] = useState('characters');
  const [rarity, setRarity] = useState('all');
  const [missingOnly, setMissingOnly] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const viewed = useRef<string>('');

  const work = data?.work;
  const art = useMemo(() => (work ? workArtSvg(work.slug, work.palette, work.glyph, work.kind) : ''), [work]);
  useDocumentTitle(work?.name ?? 'Univers');

  useEffect(() => {
    if (!slug || !data || viewed.current === slug || STATIC_DEMO) return;
    viewed.current = slug;
    void api.post(`/works/${slug}/view`).catch(() => undefined);
  }, [slug, data]);

  async function toggleFavorite() {
    if (!work) return;
    try {
      const isFavorite = user?.favoriteWork?.slug === work.slug;
      await api.patch('/me', { favoriteWorkSlug: isFavorite ? null : work.slug });
      await refresh();
      toast(isFavorite ? 'Univers retiré des favoris.' : `${work.name} ajouté à tes favoris.`, 'gold');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Action impossible', 'error');
    }
  }

  async function claim() {
    if (!work) return;
    setClaiming(true);
    try {
      await api.post(`/collection/claim/${work.id}`);
      toast(`Collection ${work.name} réclamée.`, 'gold');
      play('divine');
      await refresh();
      reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Récompense indisponible', 'error');
    } finally {
      setClaiming(false);
    }
  }

  if (loading) return <Loading label="Ouverture de l’univers" />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data || !work) return <Empty title="Univers introuvable" text="Cette œuvre n’est pas dans la Sphère." action={<Link to="/catalog" className="btn btn-ghost">Retour</Link>} />;

  const cards = data.cards
    .filter((card) => rarity === 'all' || card.rarity === rarity)
    .filter((card) => !missingOnly || !card.owned)
    .sort((a, b) => b.value - a.value);
  const isFavorite = user?.favoriteWork?.slug === work.slug;

  return (
    <div>
      <Link to="/catalog" className="btn btn-sm btn-ghost" style={{ marginBottom: 14 }}><Icon name="arrowLeft" size={14} /> La Sphère</Link>

      <section className="panel" style={{ marginBottom: 24, overflow: 'hidden' }}>
        <div style={{ position: 'relative', minHeight: 300 }}>
          <div style={{ position: 'absolute', inset: 0, opacity: 0.75 }}>
            <ArtImage url={work.imageUrl} fallback={art} alt={work.name} eager style={{ objectPosition: 'center 30%' }} />
          </div>
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(5,5,9,.97) 0%, rgba(5,5,9,.82) 55%, rgba(5,5,9,.35) 100%), linear-gradient(0deg, #08080c, transparent 45%)' }} />
          <div style={{ position: 'relative', zIndex: 2, padding: '34px 32px', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', minHeight: 300 }}>
            <div className="row wrap" style={{ gap: 8, marginBottom: 8 }}>
              <span className="tag" style={{ color: work.palette.primary, borderColor: `${work.palette.primary}55` }}>{WORK_KIND_LABEL[work.kind]}</span>
              {work.year && <span className="tag">Depuis {work.year}</span>}
              {work.genre && <span className="tag">{work.genre}</span>}
              {work.franchise && <span className="tag">Franchise · {work.franchise}</span>}
              {work.imageUrl && (work.imageSource ? (
                <a className="tag" href={work.imageSource} target="_blank" rel="noreferrer" title="Voir la source et la licence de l’image">Image · {work.imageCredit || imageCredit(work.imageUrl)}</a>
              ) : (
                <span className="tag">Image · {work.imageCredit || imageCredit(work.imageUrl)}</span>
              ))}
            </div>
            <div className="row-between wrap" style={{ gap: 16, alignItems: 'flex-end' }}>
              <div>
                <h1 className="page-title" style={{ fontSize: 'clamp(34px,5vw,58px)' }}>{work.name}</h1>
                <p className="muted" style={{ maxWidth: 620, marginTop: 8 }}>{work.description}</p>
              </div>
              <div className="row" style={{ gap: 8 }}>
                {STATIC_DEMO ? (
                  <span className="tag"><Icon name="lock" size={13} /> Lecture seule</span>
                ) : (
                  <>
                    <button className={`btn btn-ghost ${isFavorite ? 'btn-gold' : ''}`} onClick={toggleFavorite} title="Univers favori">
                      <Icon name="star" size={15} /> {isFavorite ? 'Favori' : 'Suivre'}
                    </button>
                    <Link to={`/open/anime-sceau`} className="btn btn-gold"><Icon name="pack" size={15} /> Boosters</Link>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
        <div className="row-between wrap" style={{ padding: '16px 26px', borderTop: '1px solid var(--line)', gap: 18 }}>
          <div className="row" style={{ gap: 26, flexWrap: 'wrap' }}>
            <div><div className="tiny dim">CARTES</div><div className="mono small">{STATIC_DEMO ? data.completion.total : `${data.completion.owned}/${data.completion.total}`}</div></div>
            <div><div className="tiny dim">PERSONNAGES</div><div className="mono small">{data.characters.length}</div></div>
            <div><div className="tiny dim">{STATIC_DEMO ? 'FORMAT' : 'PROGRESSION'}</div><div className="mono small gold">{STATIC_DEMO ? 'Statique' : `${data.completion.percent}%`}</div></div>
          </div>
          {!STATIC_DEMO && (
            <div className="row" style={{ gap: 12, flex: 1, maxWidth: 420 }}>
              <Progress value={data.completion.owned} max={data.completion.total} />
              <span className="mono tiny gold">{data.completion.percent}%</span>
            </div>
          )}
        </div>
      </section>

      {data.completion.percent >= 100 && !data.completion.claimed && (
        <div className="panel panel-pad" style={{ marginBottom: 22, borderColor: 'rgba(212,175,55,.45)', background: 'linear-gradient(120deg, rgba(212,175,55,.14), rgba(10,10,15,.95))' }}>
          <div className="row-between wrap">
            <div>
              <div className="eyebrow">Sceau complet</div>
              <h3 className="display" style={{ fontSize: 25, marginTop: 4 }}>{data.completion.rewardTitle}</h3>
              <p className="muted small">Récompense : ◈ {data.completion.rewardCoins.toLocaleString('fr-FR')} et ◇ {data.completion.rewardGems} gems.</p>
            </div>
            <button className="btn btn-gold btn-lg" onClick={claim} disabled={claiming}>{claiming ? <span className="spinner" /> : <Icon name="trophy" size={16} />} Réclamer</button>
          </div>
        </div>
      )}

      <div className="grid-2-1" style={{ alignItems: 'start' }}>
        <div>
          <Tabs
            active={tab}
            onChange={setTab}
            items={[
              { key: 'characters', label: 'Personnages', count: data.characters.length },
              { key: 'cards', label: 'Cartes', count: data.cards.length },
              { key: 'about', label: 'À propos' },
            ]}
          />

          {tab === 'characters' && (
            <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(148px, 1fr))', gap: 12, marginTop: 20 }}>
              {data.characters.map((character) => <CharacterTile key={character.id} character={character} />)}
              {data.characters.length === 0 && <Empty title="Aucun personnage" text="Ce catalogue n’a pas encore de personnages." />}
            </div>
          )}

          {tab === 'cards' && (
            <div style={{ marginTop: 18 }}>
              <div className="filters">
                <button className={`chip ${rarity === 'all' ? 'active' : ''}`} onClick={() => setRarity('all')}>Toutes</button>
                {RARITIES.map((item) => {
                  const count = data.rarityBreakdown.find((entry) => entry.rarity === item)?.n ?? 0;
                  if (!count) return null;
                  return (
                    <button key={item} className={`chip ${rarity === item ? 'active' : ''}`} style={{ color: rarity === item ? RARITY[item].color : undefined }} onClick={() => setRarity(item)}>
                      <span className="dot" style={{ background: RARITY[item].color }} /> {RARITY[item].label}
                    </button>
                  );
                })}
                {!STATIC_DEMO && (
                  <label className="switch" style={{ marginLeft: 'auto' }}>
                    <input type="checkbox" checked={missingOnly} onChange={(event) => setMissingOnly(event.target.checked)} />
                    <span className="track" />
                    <span className="tiny muted">Manquantes</span>
                  </label>
                )}
              </div>
              {cards.length === 0 ? (
                <Empty title="Aucune carte" text="Aucune carte ne correspond à ce filtre." />
              ) : (
                <div className="grid-cards dense">
                  {cards.map((card) => <CardTile key={card.id} card={card} count={STATIC_DEMO ? undefined : card.owned} dim={STATIC_DEMO ? false : !card.owned} />)}
                </div>
              )}
            </div>
          )}

          {tab === 'about' && (
            <div className="panel panel-pad" style={{ marginTop: 18 }}>
              <div className="eyebrow">Fiche de l’œuvre</div>
              <p className="muted" style={{ marginTop: 10, lineHeight: 1.7 }}>{work.description}</p>
              <hr className="divider" />
              <div className="kv"><span className="k">Titre</span><span className="v">{work.name}</span></div>
              <div className="kv"><span className="k">Catégorie</span><span className="v">{WORK_KIND_LABEL[work.kind]}</span></div>
              <div className="kv"><span className="k">Année</span><span className="v">{work.year ?? '—'}</span></div>
              <div className="kv"><span className="k">Genre</span><span className="v">{work.genre ?? '—'}</span></div>
              <div className="kv"><span className="k">Franchise</span><span className="v">{work.franchise ?? work.name}</span></div>
              <div className="kv"><span className="k">Cartes au catalogue</span><span className="v">{data.cards.length}</span></div>
              <div className="kv"><span className="k">Personnages</span><span className="v">{data.characters.length}</span></div>
              <p className="tiny dim" style={{ marginTop: 14 }}>Les données factuelles de cette fiche peuvent être corrigées par l’administration. Les cartes et les illustrations sont des créations originales de COLLECTOR.</p>
            </div>
          )}
        </div>

        <aside className="stack" style={{ gap: 14 }}>
          {STATIC_DEMO ? (
            <div className="panel panel-pad">
              <div className="eyebrow" style={{ marginBottom: 10 }}>Catalogue statique</div>
              <p className="muted small" style={{ lineHeight: 1.6 }}>Toutes les fiches et les images sont disponibles sans serveur. Les comptes et la progression personnelle demandent la version complète.</p>
              <hr className="divider" />
              <div className="kv"><span className="k">Cartes de base</span><span className="v">{data.completion.total}</span></div>
              <div className="kv"><span className="k">Personnages</span><span className="v">{data.characters.length}</span></div>
              <div className="kv"><span className="k">Format</span><span className="v gold">Lecture seule</span></div>
            </div>
          ) : (
            <div className="panel panel-pad">
              <div className="eyebrow" style={{ marginBottom: 10 }}>Ta progression</div>
              <div className="price-big">{data.completion.percent}%</div>
              <Progress value={data.completion.owned} max={data.completion.total} size="lg" />
              <div className="row-between tiny dim" style={{ marginTop: 6 }}><span>{data.completion.owned} obtenues</span><span>{data.completion.total - data.completion.owned} restantes</span></div>
              <hr className="divider" />
              <div className="kv"><span className="k">Récompense</span><span className="v gold">◇ {data.completion.rewardGems}</span></div>
              <div className="kv"><span className="k">Statut</span><span className="v">{data.completion.claimed ? 'Réclamée' : data.completion.percent >= 100 ? 'À réclamer' : 'En cours'}</span></div>
            </div>
          )}

          <div className="panel panel-pad">
            <div className="eyebrow" style={{ marginBottom: 10 }}>Répartition</div>
            {RARITIES.map((item) => {
              const count = data.rarityBreakdown.find((entry) => entry.rarity === item)?.n ?? 0;
              if (!count) return null;
              return (
                <div key={item} className="bar-row" style={{ marginBottom: 7 }}>
                  <span style={{ color: RARITY[item].color }}>{RARITY[item].label}</span>
                  <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.min(100, (count / Math.max(1, data.cards.length)) * 300)}%`, background: RARITY[item].color }} /></div>
                  <span className="mono" style={{ textAlign: 'right' }}>{count}</span>
                </div>
              );
            })}
          </div>

          <div className="notice">
            <Icon name="info" size={15} />
            <span>{STATIC_DEMO ? 'Édition statique du catalogue : aucun compte, aucune transaction et aucun serveur ne sont nécessaires.' : 'Complète les cartes de base (hors éditions numérotées et événements) pour valider la collection.'}</span>
          </div>

          <div className="panel panel-pad">
            <div className="eyebrow" style={{ marginBottom: 8 }}>Autres univers</div>
            <div className="stack-sm">
              {data.characters.slice(0, 4).map((character) => (
                <Link key={character.id} to={`/character/${character.slug}`} className="row-between small">
                  <span className="clamp-1">{character.name}</span>
                  <Icon name="chevronRight" size={13} style={{ color: 'var(--dim)' }} />
                </Link>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
