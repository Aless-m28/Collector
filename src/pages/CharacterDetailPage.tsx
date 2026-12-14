import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Card, Character } from '@shared/types';
import { RARITIES, RARITY, ROLE_LABEL, WORK_KIND_LABEL } from '@shared/config';
import { useApi, useDocumentTitle } from '../lib/api';
import { STATIC_DEMO } from '../lib/staticData';
import { characterArtSvg } from '../lib/art';
import { imageCredit } from '../lib/images';
import { ArtImage } from '../components/ArtImage';
import { CardTile } from '../components/CardTile';
import { Empty, ErrorBox, Icon, Loading, Progress } from '../components/ui';

export default function CharacterDetailPage() {
  const { slug = '' } = useParams();
  const { data, loading, error, reload } = useApi<{ character: Character; cards: Card[] }>(slug ? `/characters/${slug}` : null, [slug]);
  const [rarity, setRarity] = useState('all');
  const [sort, setSort] = useState('value');
  const character = data?.character;
  const art = useMemo(() => (character ? characterArtSvg(character.slug, character.palette, character.glyph, character.work.kind) : ''), [character]);
  useDocumentTitle(character?.name ?? 'Personnage');

  if (loading) return <Loading label="Lecture du personnage" />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data || !character) return <Empty title="Personnage introuvable" text="Ce personnage n’existe pas dans la Sphère." action={<Link to="/catalog" className="btn btn-ghost">Retour</Link>} />;

  const cards = data.cards
    .filter((card) => rarity === 'all' || card.rarity === rarity)
    .sort((a, b) => sort === 'value' ? b.value - a.value : sort === 'rarity' ? RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity) : b.id - a.id);
  const owned = data.cards.filter((card) => (card.owned ?? 0) > 0).length;
  const percent = data.cards.length ? Math.round((owned / data.cards.length) * 100) : 0;
  const best = data.cards.reduce((max, card) => Math.max(max, RARITIES.indexOf(card.rarity)), 0);

  return (
    <div>
      <div className="row-between wrap" style={{ marginBottom: 14 }}>
        <div className="row" style={{ gap: 8 }}>
          <Link to="/catalog" className="btn btn-sm btn-ghost"><Icon name="arrowLeft" size={14} /> La Sphère</Link>
          <Link to={`/universe/${character.work.slug}`} className="btn btn-sm btn-ghost">{character.work.name}</Link>
        </div>
        <span className="tag" style={{ color: RARITY[RARITIES[best]].color, borderColor: `${RARITY[RARITIES[best]].color}55` }}>Meilleure rareté · {RARITY[RARITIES[best]].label}</span>
      </div>

      <section className="panel" style={{ marginBottom: 26, overflow: 'hidden' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 300px) minmax(0, 1fr)', gap: 0 }}>
          <div style={{ position: 'relative', minHeight: 310, borderRight: '1px solid var(--line)' }}>
            <ArtImage
              url={character.imageUrl}
              fallback={art}
              alt={character.name}
              style={{ position: 'absolute', inset: 0, objectPosition: 'center 20%' }}
              eager
            />
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(0deg, #08080c, transparent 55%)' }} />
          </div>
          <div style={{ padding: '30px 32px' }}>
            <div className="eyebrow">{WORK_KIND_LABEL[character.work.kind]} · {ROLE_LABEL[character.role] ?? character.role}</div>
            <h1 className="page-title" style={{ fontSize: 'clamp(32px,4.4vw,52px)', marginTop: 8 }}>{character.name}</h1>
            <p className="muted" style={{ marginTop: 10, maxWidth: 660, lineHeight: 1.65 }}>{character.description}</p>
            <div className="row wrap" style={{ gap: 8, marginTop: 16 }}>
              <Link to={`/universe/${character.work.slug}`} className="tag">Univers · {character.work.name}</Link>
              <span className="tag">Popularité {character.popularity}/100</span>
              <span className="tag">{STATIC_DEMO ? `${character.cardCount} cartes au catalogue` : `${character.ownedCards}/${character.cardCount} cartes possédées`}</span>
              {character.imageUrl && (character.imageSource ? (
                <a className="tag" href={character.imageSource} target="_blank" rel="noreferrer" title="Voir la source et la licence de l’image">Image · {character.imageCredit || imageCredit(character.imageUrl)}</a>
              ) : (
                <span className="tag">Image · {character.imageCredit || imageCredit(character.imageUrl)}</span>
              ))}
            </div>
            {STATIC_DEMO ? (
              <div className="tag" style={{ marginTop: 22 }}><Icon name="lock" size={13} /> Fiche en lecture seule</div>
            ) : (
              <div style={{ marginTop: 22, maxWidth: 460 }}>
                <div className="row-between tiny dim" style={{ marginBottom: 6 }}><span>Ta progression sur ce personnage</span><span className="gold mono">{percent}%</span></div>
                <Progress value={owned} max={Math.max(1, data.cards.length)} size="lg" />
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="filters">
        <button className={`chip ${rarity === 'all' ? 'active' : ''}`} onClick={() => setRarity('all')}>Toutes les éditions</button>
        {RARITIES.map((item) => {
          const count = data.cards.filter((card) => card.rarity === item).length;
          if (!count) return null;
          return <button key={item} className={`chip ${rarity === item ? 'active' : ''}`} onClick={() => setRarity(item)}><span className="dot" style={{ background: RARITY[item].color }} />{RARITY[item].label}</button>;
        })}
        <select className="select" style={{ marginLeft: 'auto', width: 170 }} value={sort} onChange={(event) => setSort(event.target.value)}>
          <option value="value">Trier par valeur</option>
          <option value="rarity">Trier par rareté</option>
          <option value="recent">Plus récentes</option>
        </select>
      </div>

      <div className="grid-cards">
        {cards.map((card) => <CardTile key={card.id} card={card} count={STATIC_DEMO ? undefined : card.owned} dim={STATIC_DEMO ? false : !card.owned} />)}
      </div>
      {cards.length === 0 && <Empty title="Aucune carte" text="Ce personnage n’a pas encore de carte dans cette rareté." />}
    </div>
  );
}
