import { Link } from 'react-router-dom';
import type { GameEvent } from '@shared/types';
import { formatDate, timeLeft } from '@shared/config';
import { useApi, useDocumentTitle } from '../lib/api';
import { boosterImage } from '../components/BoosterPack';
import { Empty, ErrorBox, Icon, Loading, SectionHead } from '../components/ui';

interface EventBooster {
  slug: string;
  name: string;
  art: string;
  priceCoins: number;
  priceGems: number;
  limitedUntil: string | null;
}

interface EventSummary extends GameEvent {
  boosters?: EventBooster[];
}

export default function EventsPage() {
  useDocumentTitle('Événements');
  const { data, loading, error, reload } = useApi<EventSummary[]>('/events');

  const events = data ?? [];
  const now = Date.now();
  const live = events.filter((event) => event.active && new Date(event.endsAt).getTime() > now && new Date(event.startsAt).getTime() <= now);
  const upcoming = events.filter((event) => new Date(event.startsAt).getTime() > now);
  const archived = events.filter((event) => !live.includes(event) && !upcoming.includes(event));

  return (
    <div>
      <div className="page-head">
        <div className="eyebrow">Saisons & convergences</div>
        <h1 className="page-title" style={{ marginTop: 10 }}>Événements du <em>Multivers</em></h1>
        <p className="page-sub">
          Des éclipses traversent les dimensions. Pendant une fenêtre limitée, des boosters exclusifs, des cartes
          numérotées et des défis communautaires apparaissent — puis disparaissent.
        </p>
      </div>

      {loading && <Loading label="Ouverture des saisons" />}
      {error && <ErrorBox message={error} onRetry={reload} />}

      {!loading && !error && (
        <>
          {live.length === 0 ? (
            <Empty
              title="Aucun événement en cours"
              text="Le multivers reprend son souffle. Le prochain cycle sera annoncé dans les notifications."
              emblem="☾"
              action={<Link to="/shop" className="btn btn-gold">Explorer la boutique</Link>}
            />
          ) : (
            <div className="grid-2" style={{ marginBottom: 44 }}>
              {live.map((event) => <EventCard key={event.id} event={event} />)}
            </div>
          )}

          <SectionHead
            eyebrow="Règles du cycle"
            title="Comment fonctionne une saison"
            sub="Chaque événement est un univers temporaire, avec ses propres règles."
          />
          <div className="grid-3" style={{ marginBottom: 40 }}>
            {[
              { n: '01', icon: 'pack', title: 'Ouvre le sceau', text: 'Les boosters événementiels ne contiennent que des cartes de la saison, à série limitée. Chaque tirage est calculé côté serveur.' },
              { n: '02', icon: 'target', title: 'Accomplis les objectifs', text: 'Ouvre des sceaux, collecte les cartes exclusives et atteins les paliers pour recevoir des gems immédiatement.' },
              { n: '03', icon: 'crown', title: 'Laisse ton nom', text: 'Les points d’événement alimentent un classement dédié. Les plus avancés obtiennent un titre de collection exclusif.' },
            ].map((step) => (
              <div key={step.n} className="panel panel-pad panel-hover">
                <div className="row-between">
                  <span className="mono small" style={{ color: 'var(--gold)', letterSpacing: '0.2em' }}>{step.n}</span>
                  <Icon name={step.icon} size={19} style={{ color: 'var(--gold)', opacity: 0.8 }} />
                </div>
                <h3 className="display" style={{ fontSize: 23, marginTop: 14 }}>{step.title}</h3>
                <p className="muted small" style={{ marginTop: 7, lineHeight: 1.65 }}>{step.text}</p>
              </div>
            ))}
          </div>

          {upcoming.length > 0 && (
            <section className="section">
              <SectionHead eyebrow="À venir" title="Prochains cycles" />
              <div className="grid-2">
                {upcoming.map((event) => <EventCard key={event.id} event={event} compact />)}
              </div>
            </section>
          )}

          {archived.length > 0 && (
            <section className="section">
              <SectionHead eyebrow="Archives" title="Saisons closes" sub="Les cartes restent dans les collections. Les boosters, non." />
              <div className="grid-3">
                {archived.map((event) => (
                  <div key={event.id} className="panel panel-pad" style={{ opacity: 0.65 }}>
                    <div className="tiny dim">Terminé · {formatDate(event.endsAt)}</div>
                    <h3 className="display" style={{ fontSize: 22, marginTop: 6 }}>{event.name}</h3>
                    <p className="muted tiny clamp-2" style={{ marginTop: 6 }}>{event.description}</p>
                    <div className="row" style={{ gap: 12, marginTop: 12 }}>
                      <span className="mono tiny" style={{ color: 'var(--gold-soft)' }}>{event.points} pts</span>
                      <span className="tiny dim">{event.cardsFound} cartes trouvées</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function EventCard({ event, compact }: { event: EventSummary; compact?: boolean }) {
  const ended = new Date(event.endsAt).getTime() <= Date.now();
  const started = new Date(event.startsAt).getTime() <= Date.now();
  const status = ended ? 'Saison close' : started ? 'En cours' : 'À venir';
  const booster = event.boosters?.[0];
  const claimed = event.objectives.filter((objective) => objective.claimed).length;

  return (
    <div className="panel panel-hover" style={{ display: 'flex', flexDirection: 'column' }}>
      <Link
        to={`/events/${event.slug}`}
        className="event-hero"
        style={{
          ['--theme' as string]: event.theme,
          minHeight: compact ? 160 : 220,
          backgroundImage: booster ? `url(${boosterImage(booster.art)})` : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        } as React.CSSProperties}
      >
        <div className="inner" style={{ padding: compact ? 20 : 26 }}>
          <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
            <span className={ended ? 'tag' : 'event-status'}>{status}</span>
            {!ended && <span className="tiny dim">{timeLeft(event.endsAt)} restants</span>}
          </div>
          <h2 style={{ fontSize: compact ? 28 : 34 }}>{event.name}</h2>
          <p className="muted small clamp-2" style={{ maxWidth: 520 }}>{event.description}</p>
          <div className="row wrap" style={{ gap: 7, marginTop: 14 }}>
            <span className="tag" style={{ color: 'var(--gold-soft)', borderColor: 'rgba(212,175,55,.3)' }}>
              {event.points} pts
            </span>
            <span className="tag">{claimed}/{event.objectives.length} objectifs</span>
            <span className="tag">{event.packsOpened} sceaux</span>
          </div>
        </div>
      </Link>

      <div className="row-between" style={{ padding: '14px 20px', borderTop: '1px solid var(--line)', gap: 10, flexWrap: 'wrap', marginTop: 'auto' }}>
        <span className="tiny dim">
          {started ? 'Se termine' : 'Démarre'} le {formatDate(started ? event.endsAt : event.startsAt)}
        </span>
        <div className="row" style={{ gap: 7 }}>
          {booster && !ended && (
            <Link className="btn btn-gold btn-sm" to={`/open/${booster.slug}`}>
              <Icon name="pack" size={13} /> Booster
            </Link>
          )}
          <Link className="btn btn-ghost btn-sm" to={`/events/${event.slug}`}>
            Détails <Icon name="arrowRight" size={13} />
          </Link>
        </div>
      </div>
    </div>
  );
}
