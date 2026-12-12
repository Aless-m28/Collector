import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { ActivityEntry, Card, User, UserStats, Work, WorkCompletion } from '@shared/types';
import { RARITY, formatDate } from '@shared/config';
import { api, useApi, useDocumentTitle } from '../lib/api';
import { useApp } from '../store';
import { compact, timeAgo } from '../lib/format';
import {
  Avatar, Empty, ErrorBox, Icon, Loading, Modal, Progress, Stat, Tabs,
} from '../components/ui';
import { CardTile } from '../components/CardTile';

type ProfileUser = User & { stats: UserStats; showcase: Card[] };

interface ProfileResponse {
  user: ProfileUser;
  activity: ActivityEntry[];
  friendStatus: 'pending' | 'accepted' | null;
  friendRequestFromMe: boolean;
}

interface FriendRow {
  id: number;
  otherId: number;
  username: string;
  avatar: string;
  avatarColor: string;
  level: number;
  totalValue: number;
  uniqueCards: number;
  status: 'accepted' | 'pending_in' | 'pending_out';
}

interface CompareUser {
  username: string;
  avatar: string;
  avatarColor: string;
  level: number;
  title: string;
  stats: UserStats;
  rarities: Record<string, number>;
  topCards: { id: number; name: string; rarity: string; variant: string; value: number }[];
}

interface CompareResponse {
  me: CompareUser;
  other: CompareUser;
}

interface InventoryItem extends Card {
  userCardId: number;
}

const BANNERS = [
  { key: 'aurora', label: 'Aurore' },
  { key: 'ember', label: 'Braise' },
  { key: 'void', label: 'Vide' },
  { key: 'nebula', label: 'Nébuleuse' },
  { key: 'dune', label: 'Dune' },
  { key: 'prism', label: 'Prisme' },
];

const AVATAR_COLORS = ['#d4af37', '#8b6bff', '#4fa8ff', '#ff5ea8', '#5fd39b', '#c9c9d4'];

const ACTIVITY_ICONS: Record<string, string> = {
  pull: 'sparkle',
  level: 'star',
  achievement: 'trophy',
  collection_complete: 'cards',
  market_buy: 'market',
  market_sell: 'coin',
  market_list: 'shop',
  market_win: 'gavel',
  trade: 'swap',
  trade_offer: 'swap',
  daily: 'calendar',
  join: 'sparkle',
  login: 'user',
};

function bannerClass(banner: string | undefined): string {
  const keys = BANNERS.map((item) => item.key);
  return `banner-${banner && keys.includes(banner) ? banner : 'aurora'}`;
}

function rowCount(value: number, max: number): number {
  if (max <= 0) return 0;
  return Math.max(4, Math.min(100, Math.round((value / max) * 100)));
}

export default function ProfilePage() {
  const params = useParams<{ username?: string }>();
  const { user: me, refresh, toast } = useApp();
  const username = params.username ?? me?.username ?? '';
  const isOwn = !params.username || (me ? params.username.toLowerCase() === me.username.toLowerCase() : false);

  const profile = useApi<ProfileResponse>(username ? `/users/${encodeURIComponent(username)}` : null, [username]);
  const friends = useApi<FriendRow[]>(me ? '/friends' : null);
  const completions = useApi<WorkCompletion[]>(isOwn && me ? '/collection/completions' : null);

  const [tab, setTab] = useState('overview');
  const [editOpen, setEditOpen] = useState(false);
  const [showcaseOpen, setShowcaseOpen] = useState(false);
  const [friendBusy, setFriendBusy] = useState(false);
  const [removingId, setRemovingId] = useState<number | null>(null);

  const fetchedUser = profile.data?.user;
  // useApi keeps the previous payload while a new username loads; only trust a matching profile.
  const profileUser = fetchedUser && username && fetchedUser.username.toLowerCase() === username.toLowerCase()
    ? fetchedUser
    : undefined;
  const myFriendRow = friends.data?.find((row) => profileUser && row.username.toLowerCase() === profileUser.username.toLowerCase());
  const canCompare = !isOwn && Boolean(me);

  const compare = useApi<CompareResponse>(
    canCompare && tab === 'compare' && profileUser
      ? `/social/compare/${encodeURIComponent(profileUser.username)}`
      : null,
    [tab, profileUser?.username],
  );

  useDocumentTitle(isOwn ? 'Mon profil' : profileUser ? profileUser.username : 'Profil');

  useEffect(() => {
    setTab('overview');
  }, [username]);

  const tabs = useMemo(() => {
    const base = [
      { key: 'overview', label: "Vue d'ensemble" },
      { key: 'showcase', label: 'Vitrine', count: profileUser?.showcase?.length },
      { key: 'activity', label: 'Activité' },
    ];
    if (isOwn) base.push({ key: 'friends', label: 'Amis', count: friends.data?.length });
    else if (canCompare) base.push({ key: 'compare', label: 'Comparer' });
    return base;
  }, [isOwn, canCompare, friends.data?.length, profileUser?.showcase?.length]);

  async function copyProfileLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast('Lien du profil copié.', 'gold');
    } catch {
      toast('Impossible de copier le lien.', 'error');
    }
  }

  async function addFriend() {
    if (!profileUser) return;
    setFriendBusy(true);
    try {
      const result = await api.post<{ status: string }>(`/friends/${encodeURIComponent(profileUser.username)}`);
      friends.reload();
      profile.reload();
      toast(result.status === 'accepted' ? 'Vous êtes maintenant amis.' : "Demande d'ami envoyée.", 'gold');
    } catch (error) {
      toast(error instanceof Error ? error.message : "Impossible d'envoyer la demande.", 'error');
    } finally {
      setFriendBusy(false);
    }
  }

  async function acceptFriend() {
    if (!myFriendRow) {
      toast('Demande introuvable. Recharge la page.', 'error');
      return;
    }
    setFriendBusy(true);
    try {
      await api.post(`/friends/${myFriendRow.id}/accept`);
      friends.reload();
      profile.reload();
      toast('Demande acceptée.', 'gold');
    } catch (error) {
      toast(error instanceof Error ? error.message : "Impossible d'accepter.", 'error');
    } finally {
      setFriendBusy(false);
    }
  }

  async function removeFriend(row: FriendRow) {
    if (!window.confirm(`Retirer ${row.username} de tes amis ?`)) return;
    setRemovingId(row.id);
    try {
      await api.del(`/friends/${row.id}`);
      friends.reload();
      if (profileUser) profile.reload();
      toast('Ami retiré.', 'info');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Action impossible.', 'error');
    } finally {
      setRemovingId(null);
    }
  }

  if (profile.loading && !profileUser) {
    return <Loading label="Ouverture du profil" />;
  }

  if (!username) {
    return (
      <Empty
        title="Connexion requise"
        text="Connecte-toi pour consulter ton profil et celui des autres collectionneurs."
        action={<Link to="/auth" className="btn btn-gold">Se connecter</Link>}
      />
    );
  }

  if (profile.error && !profileUser) {
    return (
      <div className="stack">
        <ErrorBox message={profile.error} onRetry={profile.reload} />
        <Empty
          title="Profil introuvable"
          text={`Aucun collectionneur ne répond au nom de « ${username} ».`}
          emblem="☩"
          action={<Link to="/leaderboards" className="btn btn-ghost">Voir les classements</Link>}
        />
      </div>
    );
  }

  if (!profileUser) {
    return <Loading label="Chargement du profil" />;
  }

  const stats = profileUser.stats;
  const showcase = profileUser.showcase ?? [];
  const favorite = profileUser.favoriteWork;
  const activity = profile.data?.activity ?? [];
  const acceptedFriends = (friends.data ?? []).filter((row) => row.status === 'accepted');
  const pendingFriends = (friends.data ?? []).filter((row) => row.status !== 'accepted');
  const friendStatus = profile.data?.friendStatus ?? null;
  const incomingRequest = friendStatus === 'pending' && profile.data?.friendRequestFromMe === false;
  const ownedCompletions = (completions.data ?? []).filter((work) => work.owned > 0).slice(0, 4);

  return (
    <div>
      <div className="profile-banner">
        <div className={`bbg ${bannerClass(profileUser.banner)}`} />
      </div>

      <div className="profile-head">
        <div className="profile-avatar" style={{ borderRadius: 26 }}>
          <Avatar user={profileUser} size="xl" />
        </div>
        <div className="grow" style={{ minWidth: 180 }}>
          <div className="eyebrow">{isOwn ? 'Collectionneur · toi' : 'Profil public'}</div>
          <h1 className="display" style={{ fontSize: 'clamp(30px, 4vw, 42px)', marginTop: 4 }}>
            {profileUser.username}
          </h1>
          <div className="row wrap" style={{ marginTop: 6, gap: 8 }}>
            <span className="tag">Niveau {profileUser.level}</span>
            <span className="tag">{profileUser.title || 'Collectionneur'}</span>
            {profileUser.isAdmin && <span className="tag" style={{ color: 'var(--gold-soft)' }}>Archiviste</span>}
            <span className="small muted">Membre depuis {formatDate(profileUser.createdAt)}</span>
          </div>
        </div>
        <div className="row wrap" style={{ gap: 8, paddingBottom: 6 }}>
          <button className="icon-btn" onClick={() => void copyProfileLink()} title="Copier le lien du profil" aria-label="Copier le lien du profil">
            <Icon name="external" size={15} />
          </button>
          {isOwn ? (
            <>
              <button className="btn btn-ghost" onClick={() => setShowcaseOpen(true)}>
                <Icon name="layout" size={15} /> Vitrine
              </button>
              <button className="btn btn-gold" onClick={() => setEditOpen(true)}>
                <Icon name="edit" size={15} /> Éditer le profil
              </button>
            </>
          ) : (
            <>
              {canCompare && (
                <button className="btn btn-ghost" onClick={() => setTab('compare')}>
                  <Icon name="swap" size={15} /> Comparer
                </button>
              )}
              {friendStatus === 'accepted' ? (
                <button className="btn btn-ghost" disabled><Icon name="check" size={15} /> Amis</button>
              ) : incomingRequest ? (
                <button className="btn btn-gold" disabled={friendBusy || !myFriendRow} onClick={() => void acceptFriend()}>
                  {friendBusy ? <span className="spinner" /> : <Icon name="check" size={15} />} Accepter la demande
                </button>
              ) : friendStatus === 'pending' ? (
                <button className="btn btn-ghost" disabled><Icon name="clock" size={15} /> Demande envoyée</button>
              ) : (
                <button className="btn btn-gold" disabled={friendBusy || !me} onClick={() => void addFriend()}>
                  {friendBusy ? <span className="spinner" /> : <Icon name="users" size={15} />} Ajouter en ami
                </button>
              )}
            </>
          )}
        </div>
      </div>

      <div style={{ marginTop: 44 }}>
        <div className="stat-grid" style={{ marginBottom: 26 }}>
          <Stat label="Valeur de collection" value={compact(stats.totalValue)} sub="coins indicatifs" gold />
          <Stat label="Cartes uniques" value={compact(stats.uniqueCards)} sub={`${compact(stats.cardsOwned)} cartes au total`} />
          <Stat label="Complétion globale" value={`${stats.completion}%`} sub="du catalogue de base" />
          <Stat label="Divine & Secret" value={stats.divineCount + stats.secretCount} sub={`dont ${stats.secretCount} Secret`} />
          <Stat label="Collections terminées" value={stats.worksCompleted} sub="récompenses réclamées" />
          <Stat label="Amis" value={stats.friends} sub="collectionneurs" />
          <Stat label="Boosters ouverts" value={compact(stats.boosterOpens)} sub="sceaux brisés" />
          <Stat label="Ventes marché" value={compact(stats.marketSales)} sub={`${compact(stats.marketPurchases)} achats`} />
        </div>

        <div className="row wrap" style={{ gap: 8, marginBottom: 22 }}>
          {favorite && (
            <Link to={`/universe/${favorite.slug}`} className="chip active">
              <Icon name="star" size={13} /> Univers favori · {favorite.name}
            </Link>
          )}
          <span className="chip"><Icon name="compass" size={13} /> {stats.discoveredWorks} univers explorés</span>
          <span className="chip"><Icon name="users" size={13} /> {stats.discoveredCharacters} personnages découverts</span>
          <span className="chip"><Icon name="flame" size={13} /> Niveau {profileUser.level}</span>
        </div>

        <Tabs items={tabs} active={tab} onChange={setTab} />

        <div style={{ marginTop: 22 }}>
          {tab === 'overview' && (
            <div className="grid-2-1">
              <div className="stack" style={{ gap: 18 }}>
                <div className="panel panel-pad panel-corner">
                  <div className="eyebrow" style={{ marginBottom: 8 }}>À propos</div>
                  <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.65 }}>
                    {profileUser.bio || (isOwn ? 'Ajoute une présentation pour raconter ta collection.' : 'Ce collectionneur n’a pas encore écrit de présentation.')}
                  </p>
                  <hr className="hairline" />
                  <div className="kv-list">
                    <div className="kv"><span className="k">Niveau</span><span className="v">{profileUser.level}</span></div>
                    <div className="kv"><span className="k">Expérience</span><span className="v">{compact(profileUser.xp)} XP</span></div>
                    <div className="kv"><span className="k">Titre</span><span className="v">{profileUser.title || '—'}</span></div>
                    <div className="kv"><span className="k">Univers favori</span><span className="v">{favorite?.name ?? '—'}</span></div>
                    <div className="kv"><span className="k">Succès débloqués</span><span className="v">{stats.achievements}</span></div>
                    <div className="kv"><span className="k">Inscription</span><span className="v">{formatDate(profileUser.createdAt)}</span></div>
                  </div>
                  <div style={{ marginTop: 14 }}>
                    <div className="row-between small muted" style={{ marginBottom: 6 }}>
                      <span>Progression du niveau</span>
                      <span className="mono">{profileUser.xpIntoLevel} / {profileUser.xpForNext} XP</span>
                    </div>
                    <Progress value={profileUser.xpIntoLevel} max={profileUser.xpForNext} tone="violet" size="lg" />
                  </div>
                </div>

                <div className="panel panel-pad">
                  <div className="row-between" style={{ marginBottom: 12 }}>
                    <div className="eyebrow">Vitrine</div>
                    {showcase.length > 0 && (
                      <button className="btn btn-sm btn-ghost" onClick={() => setTab('showcase')}>Tout voir</button>
                    )}
                  </div>
                  {showcase.length > 0 ? (
                    <div className="showcase-grid">
                      {showcase.slice(0, 3).map((card) => <CardTile key={card.id} card={card} />)}
                    </div>
                  ) : (
                    <Empty
                      title="Vitrine vide"
                      text={isOwn ? 'Choisis jusqu’à trois cartes pour les exposer sur ton profil.' : 'Ce collectionneur n’a pas encore exposé de cartes.'}
                      emblem="✦"
                      action={isOwn ? <button className="btn btn-gold btn-sm" onClick={() => setShowcaseOpen(true)}>Composer ma vitrine</button> : undefined}
                    />
                  )}
                </div>

                <div className="panel panel-pad">
                  <div className="row-between" style={{ marginBottom: 4 }}>
                    <div className="eyebrow">Activité récente</div>
                    <button className="btn btn-sm btn-ghost" onClick={() => setTab('activity')}>Historique</button>
                  </div>
                  <ActivityFeed activity={activity.slice(0, 4)} username={profileUser.username} />
                </div>
              </div>

              <div className="stack" style={{ gap: 18 }}>
                {isOwn ? (
                  <div className="panel panel-pad">
                    <div className="eyebrow" style={{ marginBottom: 12 }}>Collections en cours</div>
                    {ownedCompletions.length === 0 && <p className="muted small">Ouvre un booster pour commencer une collection.</p>}
                    <div className="stack" style={{ gap: 13 }}>
                      {ownedCompletions.map((work) => (
                        <Link key={work.id} to={`/universe/${work.slug}`} className="stack-sm" style={{ color: 'inherit' }}>
                          <div className="row-between small">
                            <span className="clamp-1">{work.name}</span>
                            <span className="mono" style={{ color: work.percent >= 100 ? 'var(--green)' : 'var(--gold-soft)' }}>{work.percent}%</span>
                          </div>
                          <Progress value={work.owned} max={work.total} tone={work.claimed ? 'green' : undefined} />
                          <span className="tiny dim">{work.owned} / {work.total} cartes {work.claimed ? '· récompense réclamée' : ''}</span>
                        </Link>
                      ))}
                    </div>
                    <Link to="/collection" className="btn btn-sm btn-ghost btn-block" style={{ marginTop: 14 }}>
                      Voir ma collection <Icon name="arrowRight" size={13} />
                    </Link>
                  </div>
                ) : (
                  <div className="panel panel-pad">
                    <div className="eyebrow" style={{ marginBottom: 12 }}>Points forts</div>
                    <div className="kv-list">
                      <div className="kv"><span className="k">Cartes mythiques et plus</span><span className="v">{stats.mythicCount}</span></div>
                      <div className="kv"><span className="k">Succès débloqués</span><span className="v">{stats.achievements}</span></div>
                      <div className="kv"><span className="k">Univers découverts</span><span className="v">{stats.discoveredWorks}</span></div>
                      <div className="kv"><span className="k">Personnages découverts</span><span className="v">{stats.discoveredCharacters}</span></div>
                      <div className="kv"><span className="k">Achats sur le marché</span><span className="v">{stats.marketPurchases}</span></div>
                    </div>
                  </div>
                )}

                <div className="panel panel-pad">
                  <div className="eyebrow" style={{ marginBottom: 10 }}>Actions</div>
                  <div className="stack-sm">
                    {isOwn ? (
                      <>
                        <button className="btn btn-ghost btn-block" onClick={() => setEditOpen(true)}><Icon name="edit" size={14} /> Modifier mon profil</button>
                        <button className="btn btn-ghost btn-block" onClick={() => setShowcaseOpen(true)}><Icon name="sparkle" size={14} /> Composer ma vitrine</button>
                        <Link to="/missions" className="btn btn-ghost btn-block"><Icon name="target" size={14} /> Missions du jour</Link>
                        <Link to="/shop" className="btn btn-gold btn-block"><Icon name="pack" size={14} /> Ouvrir un booster</Link>
                      </>
                    ) : (
                      <>
                        {canCompare && <button className="btn btn-ghost btn-block" onClick={() => setTab('compare')}><Icon name="swap" size={14} /> Comparer nos collections</button>}
                        <button className="btn btn-gold btn-block" disabled={friendBusy || !me || friendStatus === 'accepted' || friendStatus === 'pending'} onClick={() => void addFriend()}>
                          <Icon name="users" size={14} /> {friendStatus === 'accepted' ? 'Déjà amis' : friendStatus === 'pending' ? 'Demande en attente' : 'Ajouter en ami'}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="panel panel-pad">
                  <div className="eyebrow" style={{ marginBottom: 10 }}>Progression</div>
                  <div className="stack-sm">
                    <div className="row-between small"><span className="muted">Cartes uniques</span><span className="mono">{compact(stats.uniqueCards)}</span></div>
                    <Progress value={stats.uniqueCards} max={Math.max(stats.uniqueCards, 300)} />
                    <div className="row-between small" style={{ marginTop: 6 }}><span className="muted">Complétion catalogue</span><span className="mono">{stats.completion}%</span></div>
                    <Progress value={stats.completion} />
                    <div className="row-between small" style={{ marginTop: 6 }}><span className="muted">Collections complétées</span><span className="mono">{stats.worksCompleted}</span></div>
                    <Progress value={stats.worksCompleted} max={Math.max(stats.worksCompleted, 10)} tone="green" />
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'showcase' && (
            <div className="panel panel-pad">
              <div className="row-between" style={{ marginBottom: 18 }}>
                <div>
                  <div className="eyebrow">Les cartes signature</div>
                  <h2 className="display" style={{ fontSize: 28, marginTop: 5 }}>Vitrine de {profileUser.username}</h2>
                  <p className="muted small" style={{ marginTop: 3 }}>Trois cartes maximum, visibles par toute la communauté.</p>
                </div>
                {isOwn && <button className="btn btn-gold" onClick={() => setShowcaseOpen(true)}><Icon name="edit" size={15} /> Composer</button>}
              </div>
              {showcase.length > 0 ? (
                <div className="showcase-grid">
                  {showcase.map((card) => <CardTile key={card.id} card={card} />)}
                </div>
              ) : (
                <Empty
                  title="Aucune carte exposée"
                  text={isOwn ? 'Ta vitrine est un écrin. Choisis les pièces que tu veux montrer.' : 'Ce collectionneur n’a pas encore choisi de cartes à exposer.'}
                  emblem="✦"
                  action={isOwn ? <button className="btn btn-gold" onClick={() => setShowcaseOpen(true)}>Composer ma vitrine</button> : undefined}
                />
              )}
            </div>
          )}

          {tab === 'activity' && (
            <div className="grid-2-1">
              <div className="panel panel-pad">
                <div className="row-between" style={{ marginBottom: 6 }}>
                  <div className="eyebrow">Historique public</div>
                  <span className="tag">{activity.length} entrées</span>
                </div>
                <ActivityFeed activity={activity} username={profileUser.username} />
              </div>
              <div className="panel panel-pad">
                <div className="eyebrow" style={{ marginBottom: 12 }}>Réputation</div>
                <div className="kv-list">
                  <div className="kv"><span className="k">Niveau</span><span className="v">{profileUser.level}</span></div>
                  <div className="kv"><span className="k">Succès</span><span className="v">{stats.achievements}</span></div>
                  <div className="kv"><span className="k">Ventes conclues</span><span className="v">{stats.marketSales}</span></div>
                  <div className="kv"><span className="k">Boosters ouverts</span><span className="v">{compact(stats.boosterOpens)}</span></div>
                  <div className="kv"><span className="k">Valeur estimée</span><span className="v">{compact(stats.totalValue)} ◈</span></div>
                </div>
              </div>
            </div>
          )}

          {tab === 'friends' && isOwn && (
            <div className="grid-2">
              <div className="panel panel-pad">
                <div className="row-between" style={{ marginBottom: 12 }}>
                  <div className="eyebrow">Amis · {acceptedFriends.length}</div>
                  <Icon name="users" size={16} />
                </div>
                {acceptedFriends.length === 0 && (
                  <Empty title="Aucun ami" text="Ajoute des collectionneurs depuis leurs profils publics." emblem="◇" action={<Link to="/leaderboards" className="btn btn-sm btn-ghost">Explorer les classements</Link>} />
                )}
                <div className="stack-sm">
                  {acceptedFriends.map((row) => (
                    <div key={row.id} className="glass" style={{ padding: 11 }}>
                      <div className="row">
                        <Link to={`/u/${row.username}`} className="row grow" style={{ minWidth: 0 }}>
                          <Avatar glyph={row.avatar} color={row.avatarColor} size="sm" />
                          <div className="grow">
                            <div className="small strong clamp-1">{row.username}</div>
                            <div className="tiny dim">Niveau {row.level} · {compact(row.totalValue)} ◈</div>
                          </div>
                        </Link>
                        <button
                          className="btn btn-sm btn-danger"
                          disabled={removingId === row.id}
                          onClick={() => void removeFriend(row)}
                        >
                          {removingId === row.id ? <span className="spinner" /> : <Icon name="trash" size={13} />}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="panel panel-pad">
                <div className="row-between" style={{ marginBottom: 12 }}>
                  <div className="eyebrow">Demandes · {pendingFriends.length}</div>
                  <Icon name="send" size={16} />
                </div>
                {pendingFriends.length === 0 && <p className="muted small">Aucune demande en attente.</p>}
                <div className="stack-sm">
                  {pendingFriends.map((row) => (
                    <div key={row.id} className="glass" style={{ padding: 11 }}>
                      <div className="row">
                        <Avatar glyph={row.avatar} color={row.avatarColor} size="sm" />
                        <div className="grow">
                          <div className="small strong">{row.username}</div>
                          <div className="tiny dim">{row.status === 'pending_in' ? 'Demande reçue' : 'En attente de réponse'}</div>
                        </div>
                        {row.status === 'pending_in' ? (
                          <button
                            className="btn btn-sm btn-gold"
                            disabled={removingId === row.id}
                            onClick={async () => {
                              setRemovingId(row.id);
                              try {
                                await api.post(`/friends/${row.id}/accept`);
                                friends.reload();
                                toast('Demande acceptée.', 'gold');
                              } catch (error) {
                                toast(error instanceof Error ? error.message : 'Action impossible.', 'error');
                              } finally {
                                setRemovingId(null);
                              }
                            }}
                          >
                            Accepter
                          </button>
                        ) : (
                          <button className="btn btn-sm btn-ghost" disabled={removingId === row.id} onClick={() => void removeFriend(row)}>
                            Annuler
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'compare' && canCompare && (
            <ComparePanel data={compare.data} loading={compare.loading} error={compare.error} onRetry={compare.reload} onAddFriend={() => void addFriend()} friendStatus={friendStatus} />
          )}
        </div>
      </div>

      {isOwn && (
        <EditProfileModal
          open={editOpen}
          user={profileUser}
          onClose={() => setEditOpen(false)}
          onSaved={async () => {
            await refresh();
            profile.reload();
            setEditOpen(false);
          }}
        />
      )}

      {isOwn && (
        <ShowcaseModal
          open={showcaseOpen}
          showcase={showcase}
          onClose={() => setShowcaseOpen(false)}
          onSaved={async () => {
            await refresh();
            profile.reload();
            setShowcaseOpen(false);
          }}
        />
      )}
    </div>
  );
}

function ActivityFeed({ activity, username }: { activity: ActivityEntry[]; username: string }) {
  if (activity.length === 0) {
    return <p className="muted small" style={{ padding: '12px 0' }}>Aucune activité publique pour le moment.</p>;
  }
  return (
    <div className="feed">
      {activity.map((entry) => (
        <div key={entry.id} className="feed-item">
          <div className="feed-icon"><Icon name={ACTIVITY_ICONS[entry.kind] ?? 'sparkle'} size={13} /></div>
          <div className="grow">
            <div className="feed-text"><b>{username}</b> {entry.message}</div>
            <div className="feed-time">{timeAgo(entry.createdAt)}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function ComparePanel({ data, loading, error, onRetry, onAddFriend, friendStatus }: {
  data: CompareResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onAddFriend: () => void;
  friendStatus: 'pending' | 'accepted' | null;
}) {
  if (loading && !data) return <Loading label="Comparaison des collections" />;
  if (error && !data) return <ErrorBox message={error} onRetry={onRetry} />;
  if (!data) return <Empty title="Comparaison indisponible" text="Reviens plus tard." />;

  const rows: { label: string; a: number; b: number; format: (value: number) => string }[] = [
    { label: 'Valeur de collection', a: data.me.stats.totalValue, b: data.other.stats.totalValue, format: compact },
    { label: 'Cartes uniques', a: data.me.stats.uniqueCards, b: data.other.stats.uniqueCards, format: compact },
    { label: 'Complétion (%)', a: data.me.stats.completion, b: data.other.stats.completion, format: (value) => `${value}%` },
    { label: 'Divine & Secret', a: data.me.stats.divineCount + data.me.stats.secretCount, b: data.other.stats.divineCount + data.other.stats.secretCount, format: String },
    { label: 'Collections terminées', a: data.me.stats.worksCompleted, b: data.other.stats.worksCompleted, format: String },
    { label: 'Niveau', a: data.me.level, b: data.other.level, format: String },
    { label: 'Boosters ouverts', a: data.me.stats.boosterOpens, b: data.other.stats.boosterOpens, format: compact },
    { label: 'Ventes marché', a: data.me.stats.marketSales, b: data.other.stats.marketSales, format: compact },
  ];

  const rarityKeys = Array.from(new Set([...Object.keys(data.me.rarities), ...Object.keys(data.other.rarities)]))
    .filter((key) => RARITY[key as keyof typeof RARITY]);

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="grid-2">
        {[data.me, data.other].map((side, index) => (
          <div key={side.username} className="panel panel-pad" style={{ borderColor: index === 0 ? 'rgba(212,175,55,.3)' : 'rgba(139,107,255,.3)' }}>
            <div className="row">
              <Avatar glyph={side.avatar} color={side.avatarColor} size="lg" />
              <div className="grow">
                <div className="eyebrow">{index === 0 ? 'Toi' : 'Adversaire'}</div>
                <div className="display" style={{ fontSize: 26 }}>{side.username}</div>
                <div className="small muted">{side.title || 'Collectionneur'} · Niveau {side.level}</div>
              </div>
            </div>
            <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))', marginTop: 14 }}>
              <Stat label="Valeur" value={compact(side.stats.totalValue)} gold />
              <Stat label="Uniques" value={compact(side.stats.uniqueCards)} />
            </div>
            <div className="stack-sm" style={{ marginTop: 14 }}>
              <div className="eyebrow" style={{ marginBottom: 5 }}>Meilleures cartes</div>
              {side.topCards.length === 0 && <span className="muted small">—</span>}
              {side.topCards.map((card) => (
                <Link key={card.id} to={`/card/${card.id}`} className="row-between small" style={{ color: 'inherit' }}>
                  <span className="clamp-1" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 6, height: 6, borderRadius: 99, background: RARITY[card.rarity as keyof typeof RARITY]?.color ?? '#888' }} />
                    {card.name}
                  </span>
                  <span className="mono dim">{compact(card.value)} ◈</span>
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="panel panel-pad">
        <div className="row-between" style={{ marginBottom: 14 }}>
          <div className="eyebrow">Face à face</div>
          <div className="row small muted"><span style={{ color: 'var(--gold)' }}>■</span> toi <span style={{ color: 'var(--violet)', marginLeft: 8 }}>■</span> {data.other.username}</div>
        </div>
        <div className="grid-2" style={{ gap: 22 }}>
          <div className="stack" style={{ gap: 14 }}>
            {rows.map((row) => {
              const max = Math.max(row.a, row.b, 1);
              return (
                <div key={row.label}>
                  <div className="row-between small"><span className="muted">{row.label}</span><span className="mono">{row.format(row.a)}</span></div>
                  <div className="bar-track" style={{ marginTop: 5 }}>
                    <div className="bar-fill" style={{ width: `${rowCount(row.a, max)}%`, background: 'linear-gradient(90deg,#8a6a1f,#f4dea0)' }} />
                  </div>
                  <div className="row-between small" style={{ marginTop: 6 }}><span className="dim">{data.other.username}</span><span className="mono dim">{row.format(row.b)}</span></div>
                  <div className="bar-track" style={{ marginTop: 5 }}>
                    <div className="bar-fill" style={{ width: `${rowCount(row.b, max)}%`, background: 'linear-gradient(90deg,#5233cc,#a58bff)' }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="stack" style={{ gap: 14 }}>
            <div className="eyebrow">Raretés possédées</div>
            {rarityKeys.map((key) => {
              const meta = RARITY[key as keyof typeof RARITY];
              const a = data.me.rarities[key] ?? 0;
              const b = data.other.rarities[key] ?? 0;
              const max = Math.max(a, b, 1);
              return (
                <div key={key}>
                  <div className="row-between small"><span style={{ color: meta.color }}>{meta.label}</span><span className="mono">{a} · {b}</span></div>
                  <div className="bar-track" style={{ marginTop: 4 }}><div className="bar-fill" style={{ width: `${(a / max) * 100}%`, background: meta.color }} /></div>
                  <div className="bar-track" style={{ marginTop: 3 }}><div className="bar-fill" style={{ width: `${(b / max) * 100}%`, background: meta.color, opacity: 0.55 }} /></div>
                </div>
              );
            })}
            {friendStatus === 'accepted' ? (
              <div className="notice" style={{ marginTop: 8 }}><Icon name="check" size={14} /><span>Vous êtes amis.</span></div>
            ) : friendStatus === 'pending' ? (
              <button className="btn btn-ghost btn-block" style={{ marginTop: 8 }} disabled>
                <Icon name="clock" size={14} /> Demande d’ami en attente
              </button>
            ) : (
              <button className="btn btn-ghost btn-block" style={{ marginTop: 8 }} onClick={onAddFriend}>
                <Icon name="users" size={14} /> Ajouter {data.other.username} en ami
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function EditProfileModal({ open, user, onClose, onSaved }: {
  open: boolean;
  user: ProfileUser;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { toast } = useApp();
  const works = useApi<{ works: Work[] }>(open ? '/works?limit=48' : null, [open]);
  const [title, setTitle] = useState(user.title);
  const [bio, setBio] = useState(user.bio);
  const [avatar, setAvatar] = useState(user.avatar);
  const [avatarColor, setAvatarColor] = useState(user.avatarColor);
  const [banner, setBanner] = useState(user.banner);
  const [favoriteWorkSlug, setFavoriteWorkSlug] = useState(user.favoriteWork?.slug ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(user.title);
    setBio(user.bio);
    setAvatar(user.avatar);
    setAvatarColor(user.avatarColor);
    setBanner(user.banner);
    setFavoriteWorkSlug(user.favoriteWork?.slug ?? '');
    setError(null);
  }, [open, user]);

  async function save() {
    setError(null);
    if (!avatar.trim()) {
      setError('Choisis un symbole d’avatar.');
      return;
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(avatarColor)) {
      setError('Couleur d’avatar invalide.');
      return;
    }
    setSaving(true);
    try {
      await api.patch('/me', {
        title: title.trim().slice(0, 40),
        bio: bio.trim().slice(0, 240),
        avatar: avatar.trim().slice(0, 4),
        avatarColor,
        banner,
        favoriteWorkSlug: favoriteWorkSlug || null,
      });
      toast('Profil mis à jour.', 'gold');
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Éditer mon profil"
      width="wide"
      footer={(
        <>
          <button className="btn btn-ghost" onClick={onClose}>Annuler</button>
          <button className="btn btn-gold" disabled={saving} onClick={() => void save()}>
            {saving ? <span className="spinner" /> : <Icon name="check" size={15} />} Enregistrer
          </button>
        </>
      )}
    >
      {error && <div className="form-error" style={{ marginBottom: 14 }}>{error}</div>}
      <div className="grid-2" style={{ gap: 16 }}>
        <div className="stack">
          <div className="field">
            <label className="label" htmlFor="profile-title">Titre</label>
            <input id="profile-title" className="input" value={title} maxLength={40} onChange={(event) => setTitle(event.target.value)} placeholder="Gardien du Multivers" />
            <span className="form-hint">40 caractères maximum.</span>
          </div>
          <div className="field">
            <label className="label" htmlFor="profile-bio">Présentation</label>
            <textarea id="profile-bio" className="textarea" value={bio} maxLength={240} onChange={(event) => setBio(event.target.value)} placeholder="Raconte ta collection, tes univers favoris…" />
            <span className="form-hint">{bio.length}/240</span>
          </div>
          <div className="field">
            <label className="label" htmlFor="profile-favorite">Univers favori</label>
            <select id="profile-favorite" className="select" value={favoriteWorkSlug} onChange={(event) => setFavoriteWorkSlug(event.target.value)}>
              <option value="">Aucun</option>
              {(works.data?.works ?? []).map((work) => (
                <option key={work.slug} value={work.slug}>{work.name}</option>
              ))}
            </select>
            {works.loading && <span className="form-hint">Chargement des univers…</span>}
          </div>
        </div>

        <div className="stack">
          <div className="field">
            <label className="label">Avatar</label>
            <div className="row">
              <Avatar glyph={avatar || '◈'} color={avatarColor} size="lg" />
              <input className="input" value={avatar} maxLength={4} onChange={(event) => setAvatar(event.target.value)} aria-label="Symbole de l’avatar" />
              <input
                type="color"
                className="input"
                style={{ width: 56, padding: 4, flex: 'none' }}
                value={/^#[0-9a-fA-F]{6}$/.test(avatarColor) ? avatarColor : '#d4af37'}
                onChange={(event) => setAvatarColor(event.target.value)}
                aria-label="Couleur de l’avatar"
              />
            </div>
            <div className="row wrap" style={{ gap: 6 }}>
              {AVATAR_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setAvatarColor(color)}
                  aria-label={`Couleur ${color}`}
                  style={{ width: 22, height: 22, borderRadius: 99, background: color, border: avatarColor.toLowerCase() === color ? '2px solid #fff' : '2px solid transparent', cursor: 'pointer' }}
                />
              ))}
            </div>
          </div>

          <div className="field">
            <label className="label">Bannière</label>
            <div className="theme-swatches">
              {BANNERS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  title={item.label}
                  aria-label={`Bannière ${item.label}`}
                  className={`swatch ${bannerClass(item.key)} ${banner === item.key ? 'active' : ''}`}
                  onClick={() => setBanner(item.key)}
                />
              ))}
            </div>
            <span className="form-hint">La bannière habille le haut de ton profil public.</span>
          </div>

          <div className="glass" style={{ padding: 12 }}>
            <div className="eyebrow" style={{ marginBottom: 8 }}>Aperçu public</div>
            <div className={`bbg ${bannerClass(banner)}`} style={{ height: 64, borderRadius: 9, border: '1px solid var(--line)' }} />
            <div className="row" style={{ marginTop: 9 }}>
              <Avatar glyph={avatar || '◈'} color={avatarColor} size="sm" />
              <div>
                <div className="small strong">{user.username}</div>
                <div className="tiny dim">{title || 'Collectionneur'}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function ShowcaseModal({ open, showcase, onClose, onSaved }: {
  open: boolean;
  showcase: Card[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { toast } = useApp();
  // /collection returns owned copies with a userCardId, which is what PATCH /me showcase expects.
  const inventory = useApi<{ items: InventoryItem[] }>(open ? '/collection?limit=72&sort=recent' : null, [open]);
  const [selected, setSelected] = useState<number[]>([]);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelected(showcase.map((card) => card.userCardId).filter((id): id is number => typeof id === 'number'));
    setQuery('');
    setError(null);
  }, [open, showcase]);

  const items = (inventory.data?.items ?? []).filter((item) => {
    const text = `${item.name} ${item.workName} ${item.characterName ?? ''}`.toLowerCase();
    return text.includes(query.trim().toLowerCase());
  });

  function toggle(userCardId: number) {
    setError(null);
    setSelected((current) => {
      if (current.includes(userCardId)) return current.filter((id) => id !== userCardId);
      if (current.length >= 3) {
        toast('Ta vitrine accepte trois cartes maximum.', 'error');
        return current;
      }
      return [...current, userCardId];
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await api.patch('/me', { showcase: selected });
      toast(selected.length ? 'Vitrine mise à jour.' : 'Vitrine vidée.', 'gold');
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Composer ma vitrine"
      width="xwide"
      footer={(
        <>
          <span className="small muted" style={{ marginRight: 'auto' }}>{selected.length}/3 cartes sélectionnées</span>
          <button className="btn btn-ghost" onClick={onClose}>Annuler</button>
          <button className="btn btn-gold" disabled={saving} onClick={() => void save()}>
            {saving ? <span className="spinner" /> : <Icon name="check" size={15} />} Publier la vitrine
          </button>
        </>
      )}
    >
      {error && <div className="form-error" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="notice" style={{ marginBottom: 14 }}>
        <Icon name="info" size={15} />
        <span>Ta vitrine est publique. Seules les cartes de ton inventaire peuvent y être exposées.</span>
      </div>
      <div className="search-input" style={{ marginBottom: 14 }}>
        <Icon name="search" size={16} />
        <input className="input" placeholder="Rechercher dans ton inventaire…" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      {inventory.loading && !inventory.data && <Loading label="Chargement de l’inventaire" />}
      {inventory.error && <ErrorBox message={inventory.error} onRetry={inventory.reload} />}
      {inventory.data && items.length === 0 && (
        <Empty title="Inventaire vide" text="Ouvre un booster ou achète une carte pour commencer ta vitrine." emblem="◈" />
      )}
      {items.length > 0 && (
        <div style={{ maxHeight: '54vh', overflowY: 'auto', padding: 4 }}>
          <div className="grid-cards dense">
            {items.map((item) => {
              const active = selected.includes(item.userCardId);
              return (
                <div key={item.userCardId} style={{ outline: active ? '2px solid var(--gold)' : 'none', borderRadius: 15, boxShadow: active ? '0 0 26px -6px rgba(212,175,55,.55)' : 'none' }}>
                  <CardTile
                    card={item}
                    showValue={false}
                    onSelect={() => toggle(item.userCardId)}
                    footer={(
                      <span className="tcg-own" style={active ? { color: 'var(--gold-bright)', borderColor: 'rgba(212,175,55,.6)' } : undefined}>
                        {active ? '✓ choisie' : '+'}
                      </span>
                    )}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Modal>
  );
}
