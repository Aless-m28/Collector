import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { LeaderboardRow } from '@shared/types';
import { useApi, useDocumentTitle } from '../lib/api';
import { Avatar, Empty, ErrorBox, Icon, Loading } from '../components/ui';

type BoardType = 'value' | 'cards' | 'divine' | 'completed' | 'level' | 'market' | 'anime' | 'gaming';

interface BoardMeta {
  key: BoardType;
  label: string;
  score: string;
  description: string;
  icon: string;
}

const BOARDS: BoardMeta[] = [
  { key: 'value', label: 'Valeur totale', score: 'Valeur', description: 'Les collections les plus précieuses du multivers, estimées carte par carte.', icon: 'crown' },
  { key: 'cards', label: 'Cartes', score: 'Cartes', description: 'Le plus grand nombre de cartes possédées, doublons compris.', icon: 'cards' },
  { key: 'divine', label: 'Divines & Secrets', score: 'Divines+', description: 'Les gardiens des cartes les plus rares du catalogue.', icon: 'sparkle' },
  { key: 'completed', label: 'Collections', score: 'Collections', description: 'Les univers menés à 100 % et validés par le sceau de complétion.', icon: 'compass' },
  { key: 'level', label: 'Niveau', score: 'Niveau', description: 'Les collectionneurs les plus expérimentés, mesurés à l’expérience.', icon: 'star' },
  { key: 'market', label: 'Marché', score: 'Volume', description: 'Les plus gros volumes de ventes réalisés sur la marketplace.', icon: 'market' },
  { key: 'anime', label: 'Anime & Manga', score: 'Valeur', description: 'Les spécialistes des univers animés et mangas.', icon: 'flame' },
  { key: 'gaming', label: 'Gaming', score: 'Valeur', description: 'Les maîtres des univers vidéoludiques.', icon: 'grid' },
];

interface BoardResponse {
  type: string;
  rows: LeaderboardRow[];
  me: LeaderboardRow | null;
}

export default function LeaderboardsPage() {
  useDocumentTitle('Classements');
  const [type, setType] = useState<BoardType>('value');
  const { data, loading, error, reload } = useApi<BoardResponse>(`/leaderboards?type=${type}`);
  const meta = BOARDS.find((board) => board.key === type) ?? BOARDS[0];

  const rows = data?.rows ?? [];
  const top = rows.slice(0, 3);
  const rest = rows.slice(3);
  const me = data?.me ?? null;
  const hasData = Boolean(data);

  return (
    <div>
      <div className="page-head">
        <div className="eyebrow">Panorama</div>
        <h1 className="page-title">Classements <em>du multivers</em></h1>
        <p className="page-sub">
          Huit façons de mesurer une collection. Compare ta valeur, ta complétion et ton activité avec les collectionneurs
          du monde entier. Chaque classement est calculé côté serveur.
        </p>
      </div>

      <div className="filters" style={{ marginBottom: 22 }}>
        {BOARDS.map((board) => (
          <button
            key={board.key}
            className={`chip ${type === board.key ? 'active' : ''}`}
            onClick={() => setType(board.key)}
          >
            <Icon name={board.icon} size={12} />
            {board.label}
          </button>
        ))}
        <button className="btn btn-sm btn-ghost" style={{ marginLeft: 'auto' }} onClick={reload}>
          <Icon name="refresh" size={13} /> Actualiser
        </button>
      </div>

      <div className="panel panel-pad" style={{ marginBottom: 22, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div className="row" style={{ gap: 12 }}>
          <span className="feed-icon" style={{ width: 38, height: 38, borderColor: 'rgba(212,175,55,.3)', color: 'var(--gold-soft)' }}>
            <Icon name={meta.icon} size={17} />
          </span>
          <div>
            <div className="strong">{meta.label}</div>
            <div className="small muted">{meta.description}</div>
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="label">Ta position</div>
          <div className="display" style={{ fontSize: 26, color: me ? 'var(--gold-soft)' : 'var(--dim)' }}>
            {me ? `#${me.rank}` : '—'}
          </div>
          <div className="tiny dim">{me ? me.label : 'Hors du top 50'}</div>
        </div>
      </div>

      {error && <ErrorBox message={error} onRetry={reload} />}
      {loading && !hasData && <Loading label="Calcul des classements" />}
      {!error && hasData && rows.length === 0 && (
        <Empty
          title="Classement encore vide"
          text="Aucun collectionneur ne figure dans ce classement pour l’instant. Ouvre des boosters et complète un univers pour prendre la tête."
          emblem="✦"
        />
      )}

      {!error && hasData && rows.length > 0 && (
        <>
          <div className="podium">
            {[1, 0, 2].map((index) => {
              const row = top[index];
              if (!row) return <div key={`empty-${index}`} />;
              const position = row.rank === 1 ? 'one' : row.rank === 2 ? 'two' : 'three';
              return (
                <Link
                  key={row.username}
                  to={`/u/${encodeURIComponent(row.username)}`}
                  className={`podium-card ${position}`}
                  style={row.isMe ? { boxShadow: '0 0 0 1px rgba(212,175,55,.4), 0 18px 40px -20px rgba(212,175,55,.45)' } : undefined}
                >
                  <span className="rank">{row.rank === 1 ? <Icon name="crown" size={12} /> : row.rank}</span>
                  <div className="row" style={{ justifyContent: 'center', marginBottom: 6 }}>
                    <Avatar name={row.username} glyph={row.avatar} color={row.avatarColor} size="lg" />
                  </div>
                  <div className="pname">
                    {row.username}{row.isMe ? ' · toi' : ''}
                  </div>
                  <div className="pval">{row.label}</div>
                  <div className="tiny dim" style={{ marginTop: 3 }}>Niveau {row.level}</div>
                </Link>
              );
            })}
          </div>

          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th style={{ width: 70 }}>Rang</th>
                  <th>Collectionneur</th>
                  <th style={{ width: 100 }}>Niveau</th>
                  <th style={{ textAlign: 'right', width: 150 }}>{meta.score}</th>
                </tr>
              </thead>
              <tbody>
                {rest.map((row) => (
                  <tr key={row.username} style={row.isMe ? { background: 'rgba(212,175,55,.07)' } : undefined}>
                    <td className="mono muted">#{row.rank}</td>
                    <td>
                      <Link to={`/u/${encodeURIComponent(row.username)}`} className="row" style={{ gap: 9 }}>
                        <Avatar name={row.username} glyph={row.avatar} color={row.avatarColor} size="sm" />
                        <span className="strong">{row.username}</span>
                        {row.isMe && <span className="tag" style={{ color: 'var(--gold-soft)', borderColor: 'rgba(212,175,55,.3)' }}>Toi</span>}
                      </Link>
                    </td>
                    <td>
                      <span className="row" style={{ gap: 6 }}>
                        <Icon name="star" size={12} style={{ color: 'var(--gold)' }} />
                        {row.level}
                      </span>
                    </td>
                    <td className="mono" style={{ textAlign: 'right', color: 'var(--gold-soft)' }}>{row.label}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!me && (
            <div className="notice" style={{ marginTop: 16 }}>
              <Icon name="info" size={16} style={{ flex: 'none', marginTop: 1 }} />
              <div>
                Ta collection n’apparaît pas encore dans ce top 50. Ouvre des boosters, complète un univers ou vends des cartes
                pour gagner des points de classement.
              </div>
            </div>
          )}

          {me && me.rank > 3 && (
            <div className="row-between panel" style={{ marginTop: 14, padding: '12px 16px' }}>
              <div className="row" style={{ gap: 10 }}>
                <Avatar name={me.username} glyph={me.avatar} color={me.avatarColor} size="sm" />
                <div>
                  <div className="strong small">Ta position · #{me.rank}</div>
                  <div className="tiny dim">Niveau {me.level}</div>
                </div>
              </div>
              <div className="mono small gold">{me.label}</div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
