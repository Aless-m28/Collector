import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { EventObjective, GameEvent, Rarity, Variant } from '@shared/types';
import { RARITY, VARIANT, formatDate, timeLeft } from '@shared/config';
import { api, useApi, useDocumentTitle } from '../lib/api';
import { useApp } from '../store';
import { boosterImage } from '../components/BoosterPack';
import { Avatar, Empty, Icon, Loading, Progress, RarityBadge, SectionHead } from '../components/ui';

interface EventBooster {
  slug: string;
  name: string;
  art: string;
  priceCoins: number;
  priceGems: number;
  limitedUntil: string | null;
}

interface ObjectiveView extends EventObjective {
  progress?: number;
}

type EventDetailData = Omit<GameEvent, 'objectives'> & {
  objectives: ObjectiveView[];
  boosters: EventBooster[];
};

interface EventCardView {
  id: number;
  name: string;
  rarity: Rarity;
  variant: Variant;
  value: number;
  serial_max: number | null;
  character_name: string | null;
  work_name: string;
  owned: number;
}

interface EventDetailResponse {
  event: EventDetailData;
  cards: EventCardView[];
}

export default function EventDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data, loading, error, reload } = useApi<EventDetailResponse>(slug ? `/events/${slug}` : null, [slug]);
  const { toast, refresh, play } = useApp();
  const [claiming, setClaiming] = useState<string | null>(null);

  const event = data?.event;
  useDocumentTitle(event?.name ?? 'Événement');

  async function claim(objectiveId: string) {
    if (!slug) return;
    setClaiming(objectiveId);
    try {
      const result = await api.post<{ gems: number; titleUnlocked: string | null }>(`/events/${slug}/claim`, { objectiveId });
      play('success');
      toast(`Objectif réclamé : +${result.gems} gems.`, 'gold');
      if (result.titleUnlocked) {
        toast(`Titre exclusif débloqué : ${result.titleUnlocked}`, 'gold');
        play('legendary');
      }
      await refresh();
      reload();
    } catch (err) {
      play('error');
      toast(err instanceof Error ? err.message : 'Impossible de réclamer cette récompense.', 'error');
    } finally {
      setClaiming(null);
    }
  }

  if (loading && !data) return <Loading label="Chargement de l’événement" />;
  if (error) {
    return (
      <Empty
        title="Événement introuvable"
        text={error}
        action={<Link className="btn btn-gold" to="/events">Retour aux événements</Link>}
      />
    );
  }
  if (!event) {
    return (
      <Empty
        title="Événement introuvable"
        text="Cette saison n’existe pas ou n’est plus accessible."
        action={<Link className="btn btn-gold" to="/events">Retour aux événements</Link>}
      />
    );
  }

  const now = Date.now();
  const started = new Date(event.startsAt).getTime() <= now;
  const ended = new Date(event.endsAt).getTime() <= now;
  const statusLabel = ended ? 'Saison close' : started ? 'En cours' : 'À venir';
  const completedObjectives = event.objectives.filter((objective) => objective.claimed).length;

  return (
    <div>
      <Link to="/events" className="row tiny dim" style={{ marginBottom: 14, gap: 6 }}>
        <Icon name="arrowLeft" size={13} /> Tous les événements
      </Link>

      <div
        className="event-hero"
        style={{
          ['--theme' as string]: event.theme,
          backgroundImage: event.boosters[0] ? `url(${boosterImage(event.boosters[0].art)})` : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        } as React.CSSProperties}
      >
        <div className="inner">
          <div className="row wrap" style={{ gap: 10 }}>
            <span className={ended ? 'tag' : 'event-status'}>{statusLabel}</span>
            <span className="tiny dim">
              Du {formatDate(event.startsAt)} au {formatDate(event.endsAt)}
              {!ended ? ` · ${timeLeft(event.endsAt)} restants` : ''}
            </span>
          </div>
          <h1 className="display" style={{ fontSize: 'clamp(34px, 5vw, 58px)', margin: '12px 0 10px' }}>{event.name}</h1>
          <p className="muted" style={{ fontSize: 14, maxWidth: 620 }}>{event.description}</p>
          <div className="row wrap" style={{ gap: 8, marginTop: 18 }}>
            <span className="tag" style={{ color: 'var(--gold-soft)', borderColor: 'rgba(212,175,55,.35)' }}>
              <Icon name="sparkle" size={11} /> {event.points} points
            </span>
            <span className="tag">{event.packsOpened} sceaux ouverts</span>
            <span className="tag">{event.cardsFound} cartes trouvées</span>
            <span className="tag">{completedObjectives}/{event.objectives.length} objectifs réclamés</span>
          </div>
        </div>
      </div>

      <div className="stat-grid" style={{ margin: '18px 0 30px' }}>
        <div className="stat">
          <div className="k">Points de saison</div>
          <div className="v gold">{event.points.toLocaleString('fr-FR')}</div>
          <div className="sub">Classement en temps réel</div>
        </div>
        <div className="stat">
          <div className="k">Sceaux ouverts</div>
          <div className="v">{event.packsOpened}</div>
          <div className="sub">Boosters événementiels</div>
        </div>
        <div className="stat">
          <div className="k">Cartes trouvées</div>
          <div className="v">{event.cardsFound}</div>
          <div className="sub">Toutes raretés confondues</div>
        </div>
        <div className="stat">
          <div className="k">Fin de saison</div>
          <div className="v" style={{ fontSize: 21 }}>{ended ? 'Close' : timeLeft(event.endsAt)}</div>
          <div className="sub">{formatDate(event.endsAt)}</div>
        </div>
      </div>

      <div className="grid-2-1">
        <div className="stack" style={{ gap: 24 }}>
          <section className="panel panel-pad">
            <SectionHead
              eyebrow="Défis de saison"
              title="Objectifs"
              sub="Ils se réinitialisent à chaque cycle et se réclament individuellement en gems."
            />
            <div className="stack" style={{ gap: 10 }}>
              {event.objectives.map((objective) => {
                const progress = objective.progress ?? 0;
                const done = progress >= objective.target;
                const isClaiming = claiming === objective.id;
                return (
                  <div key={objective.id} className={`objective ${objective.claimed ? 'done' : ''}`}>
                    <span className="obj-mark">
                      <Icon name={objective.claimed ? 'check' : done ? 'sparkle' : 'target'} size={13} />
                    </span>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="row-between" style={{ gap: 8 }}>
                        <span className="small strong">{objective.label}</span>
                        <span className="mono tiny dim">{progress}/{objective.target}</span>
                      </div>
                      <div style={{ marginTop: 7 }}>
                        <Progress value={progress} max={objective.target} tone={done ? 'green' : 'gold'} />
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', minWidth: 112 }}>
                      <div className="mono tiny" style={{ color: 'var(--violet)' }}>◇ {objective.rewardGems}</div>
                      <button
                        className={`btn btn-sm ${done && !objective.claimed ? 'btn-gold' : 'btn-ghost'}`}
                        style={{ marginTop: 5 }}
                        disabled={objective.claimed || !done || isClaiming}
                        onClick={() => void claim(objective.id)}
                      >
                        {objective.claimed ? 'Réclamé' : isClaiming ? '…' : done ? 'Réclamer' : 'En cours'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="panel panel-pad">
            <SectionHead
              eyebrow="Catalogue de la saison"
              title="Cartes exclusives"
              sub={`${(data?.cards ?? []).filter((card) => card.owned > 0).length} cartes de l’événement déjà dans ta collection.`}
              action={<Link className="btn btn-sm btn-ghost" to="/collection">Ma collection</Link>}
            />
            {(data?.cards ?? []).length === 0 ? (
              <Empty title="Cartes à venir" text="Le catalogue de cet événement est encore scellé." emblem="✧" />
            ) : (
              <div className="grid-3" style={{ gap: 10 }}>
                {data!.cards.map((card) => <EventCardTile key={card.id} card={card} />)}
              </div>
            )}
          </section>
        </div>

        <aside className="stack" style={{ gap: 20 }}>
          <section className="panel panel-pad">
            <SectionHead eyebrow="Sceaux" title="Boosters de saison" />
            {event.boosters.length === 0 ? (
              <div className="muted small">Aucun booster n’est rattaché à cette saison.</div>
            ) : (
              <div className="stack" style={{ gap: 14 }}>
                {event.boosters.map((booster) => (
                  <div key={booster.slug} className="panel" style={{ overflow: 'hidden' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '84px 1fr', gap: 0 }}>
                      <div style={{ position: 'relative', minHeight: 112 }}>
                        <img src={boosterImage(booster.art)} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.85 }} />
                        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, transparent, #0b0b11)' }} />
                      </div>
                      <div style={{ padding: '13px 14px' }}>
                        <div className="tiny gold" style={{ letterSpacing: '0.12em', textTransform: 'uppercase' }}>Booster événement</div>
                        <div className="display" style={{ fontSize: 21, margin: '2px 0 5px', lineHeight: 1.1 }}>{booster.name}</div>
                        <div className="row wrap tiny muted" style={{ gap: 9 }}>
                          <span><span style={{ color: 'var(--gold)' }}>◈</span> {booster.priceCoins.toLocaleString('fr-FR')}</span>
                          {booster.priceGems > 0 && <span><span style={{ color: 'var(--violet)' }}>◇</span> {booster.priceGems}</span>}
                          {booster.limitedUntil && <span className="dim">· {timeLeft(booster.limitedUntil)}</span>}
                        </div>
                        <Link className="btn btn-gold btn-sm" style={{ marginTop: 10 }} to={`/open/${booster.slug}`}>
                          <Icon name="pack" size={13} /> Ouvrir
                        </Link>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="panel panel-pad">
            <SectionHead eyebrow="Récompense ultime" title="Titre de saison" />
            <div className="notice" style={{ alignItems: 'center', gap: 12 }}>
              <Icon name="crown" size={22} />
              <div>
                <div className="small strong">{event.rewardTitle}</div>
                <div className="tiny dim">Débloqué en réclamant tous les objectifs de la saison.</div>
              </div>
            </div>
            <div className="progress" style={{ marginTop: 14 }}>
              <span style={{ width: `${event.objectives.length ? (completedObjectives / event.objectives.length) * 100 : 0}%` }} />
            </div>
          </section>

          <section className="panel panel-pad">
            <SectionHead eyebrow="Compétition" title="Classement de saison" />
            {event.ranking.length === 0 ? (
              <div className="muted small">Aucun point marqué pour l’instant. Sois le premier.</div>
            ) : (
              <div>
                {event.ranking.map((row, index) => (
                  <div key={`${row.username}-${index}`} className="rank-row" style={{ gridTemplateColumns: '26px minmax(0,1fr) auto', padding: '9px 0' }}>
                    <span className={`mono small ${index === 0 ? 'gold' : 'dim'}`}>{String(index + 1).padStart(2, '0')}</span>
                    <div className="row" style={{ gap: 8, minWidth: 0 }}>
                      <Avatar user={{ avatar: row.avatar, avatarColor: row.avatarColor, username: row.username }} size="sm" />
                      <Link className="small clamp-1" to={`/u/${row.username}`}>{row.username}</Link>
                    </div>
                    <span className="mono tiny gold">{row.points.toLocaleString('fr-FR')}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

function EventCardTile({ card }: { card: EventCardView }) {
  const color = RARITY[card.rarity].color;
  const owned = card.owned > 0;
  return (
    <Link
      to={`/card/${card.id}`}
      className="panel"
      style={{
        ['--r' as string]: color,
        display: 'block',
        position: 'relative',
        overflow: 'hidden',
        borderColor: owned ? color : undefined,
        opacity: owned ? 1 : 0.82,
      } as React.CSSProperties}
    >
      <div style={{ position: 'relative', height: 94, background: `radial-gradient(circle at 50% 25%, ${color}55, #07070b 72%)` }}>
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontFamily: 'var(--font-display)', fontSize: 38, color: `${color}88` }}>
          {(card.character_name ?? card.name).slice(0, 1)}
        </div>
        <div style={{ position: 'absolute', top: 7, left: 7 }}>
          <RarityBadge rarity={card.rarity} />
        </div>
        {owned && (
          <div style={{ position: 'absolute', top: 7, right: 7 }}>
            <span className="mono" style={{ fontSize: 8.5, color: 'var(--green)' }}>◉ {card.owned}</span>
          </div>
        )}
        {card.serial_max && (
          <div style={{ position: 'absolute', bottom: 6, right: 7 }}>
            <span className="serial-badge" style={{ fontSize: 8 }}>/{card.serial_max}</span>
          </div>
        )}
      </div>
      <div style={{ padding: '8px 9px 10px', borderTop: `1px solid ${color}33` }}>
        <div className="clamp-2" style={{ fontFamily: 'var(--font-display)', fontSize: 14.5, fontWeight: 600, lineHeight: 1.15 }}>{card.name}</div>
        <div className="tiny dim clamp-1" style={{ marginTop: 3 }}>{VARIANT[card.variant].label} · {card.work_name}</div>
        <div className="mono tiny" style={{ color: 'var(--gold-soft)', marginTop: 5 }}>◈ {card.value.toLocaleString('fr-FR')}</div>
      </div>
    </Link>
  );
}
