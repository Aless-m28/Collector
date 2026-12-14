import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import type { Card, Character, Work } from '@shared/types';
import { RARITY } from '@shared/config';
import { useApp } from '../store';
import { STATIC_DEMO } from '../lib/staticData';
import { soloReset } from '../lib/solo';
import { useApi, useDebounced } from '../lib/api';
import { cardArtSvg, characterArtSvg, workArtSvg } from '../lib/art';
import { ArtImage } from './ArtImage';
import { timeAgo } from '../lib/format';
import { Avatar, Crest, Icon, KeyHint, Modal } from './ui';

interface NavEntry { to: string; label: string; icon: string; end?: boolean }

const FULL_NAV: { group: string; items: NavEntry[] }[] = [
  {
    group: "L'atelier",
    items: [
      { to: '/', label: 'Tableau de bord', icon: 'home', end: true },
      { to: '/catalog', label: 'La Sphère', icon: 'compass' },
      { to: '/collection', label: 'Collection', icon: 'cards' },
      { to: '/inventory', label: 'Inventaire', icon: 'grid' },
    ],
  },
  {
    group: 'Le marché',
    items: [
      { to: '/boosters', label: 'Boosters', icon: 'pack' },
      { to: '/market', label: 'Marketplace', icon: 'market' },
    ],
  },
  {
    group: 'Progression',
    items: [
      { to: '/missions', label: 'Missions', icon: 'target' },
      { to: '/achievements', label: 'Succès', icon: 'star' },
      { to: '/rebirth', label: 'Rebirth', icon: 'sparkle' },
      { to: '/leaderboards', label: 'Classements', icon: 'trophy' },
      { to: '/events', label: 'Événements', icon: 'calendar' },
    ],
  },
];

const STATIC_NAV: { group: string; items: NavEntry[] }[] = [
  {
    group: "L'atelier",
    items: [
      { to: '/', label: 'Accueil', icon: 'home', end: true },
      { to: '/hq', label: 'QG Solo', icon: 'compass' },
      { to: '/boosters', label: 'Boosters', icon: 'pack' },
      { to: '/forge', label: 'La Forge', icon: 'flame' },
      { to: '/market', label: 'Marketplace', icon: 'market' },
      { to: '/collection', label: 'Collection', icon: 'cards' },
      { to: '/inventory', label: 'Inventaire', icon: 'grid' },
    ],
  },
  {
    group: 'Progression',
    items: [
      { to: '/missions', label: 'Missions', icon: 'target' },
      { to: '/achievements', label: 'Succès', icon: 'star' },
    ],
  },
  {
    group: 'La Sphère',
    items: [
      { to: '/catalog', label: 'Tous les univers', icon: 'compass' },
      { to: '/catalog/anime', label: 'Anime', icon: 'book' },
      { to: '/catalog/manga', label: 'Manga', icon: 'book' },
      { to: '/catalog/games', label: 'Jeux vidéo', icon: 'grid' },
      { to: '/catalog/anime-characters', label: "Personnages d'anime", icon: 'users' },
      { to: '/catalog/game-characters', label: 'Personnages de jeux', icon: 'users' },
    ],
  },
];

const NAV = STATIC_DEMO ? STATIC_NAV : FULL_NAV;

const NOTIF_ICON: Record<string, string> = {
  level: 'star', achievement: 'trophy', collection: 'cards', sale: 'coin', purchase: 'market',
  auction: 'gavel', offer: 'swap', trade: 'swap', friend: 'users', mission: 'target',
  admin: 'shield', welcome: 'sparkle', announcement: 'bell',
};

export function Layout() {
  const { user, logout, notifications, unread, markNotificationsRead, soundEnabled, toggleSound, musicEnabled, toggleMusic, setSearchOpen } = useApp();
  const [notifOpen, setNotifOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  // The bottom bar keeps the main loop. Every other page lives in the "Plus" tab.
  const mobileItems = STATIC_DEMO
    ? [
        { to: '/', icon: 'home', label: 'Accueil', end: true },
        { to: '/boosters', icon: 'pack', label: 'Boosters' },
        { to: '/hq', icon: 'compass', label: 'QG' },
        { to: '/collection', icon: 'cards', label: 'Collection' },
      ]
    : [
        { to: '/', icon: 'home', label: 'Accueil', end: true },
        { to: '/boosters', icon: 'pack', label: 'Boosters' },
        { to: '/missions', icon: 'target', label: 'Missions' },
        { to: '/achievements', icon: 'star', label: 'Succès' },
      ];
  const primaryPaths = mobileItems.map((item) => item.to);
  const moreActive = moreOpen || !primaryPaths.some((path) => (
    path === '/' ? location.pathname === '/' : location.pathname === path || location.pathname.startsWith(`${path}/`)
  ));
  const moreGroups: { group: string; items: NavEntry[] }[] = STATIC_DEMO
    ? STATIC_NAV
    : [
        ...FULL_NAV,
        {
          group: 'Compte',
          items: [
            { to: '/profile', label: 'Profil', icon: 'user' },
            { to: '/settings', label: 'Paramètres', icon: 'settings' },
            ...(user?.isAdmin ? [{ to: '/admin', label: 'Administration', icon: 'shield' }] : []),
          ],
        },
      ];

  useEffect(() => {
    setNotifOpen(false);
    setMoreOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName) || target?.isContentEditable;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(true);
      } else if (event.key === '/' && !typing) {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [setSearchOpen]);

  return (
    <div className="app">
      <div className="ambient" aria-hidden="true">
        <span className="ambient-orb a" />
        <span className="ambient-orb b" />
        <span className="ambient-orb c" />
        <div className="ambient-rays" aria-hidden="true"><i /><i /><i /></div>
        <div className="ambient-dust">
          {Array.from({ length: 18 }, (_, index) => (
            <span
              key={index}
              style={{
                left: `${(index * 43) % 100}%`,
                bottom: `${(index * 13) % 70}%`,
                animationDelay: `${(index % 8) * 0.9}s`,
                animationDuration: `${9 + (index % 5) * 2.4}s`,
              }}
            />
          ))}
        </div>
      </div>
      <div key={`route-${location.key}`} className="route-transition" aria-hidden="true">
        <span className="route-glow" />
        <span className="route-crest"><Crest size={46} /></span>
      </div>
      <div className="shell">
        <aside className="sidebar">
          <Link to="/" className="brand">
            <Crest size={34} />
            <div>
              <div className="brand-name">COLLECTOR</div>
              <div className="brand-sub">Ultimate Multiverse</div>
            </div>
          </Link>

          <nav className="nav">
            {NAV.map((section) => (
              <div key={section.group}>
                <div className="nav-group">{section.group}</div>
                {section.items.map((item) => (
                  <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                    <Icon name={item.icon} size={17} />
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            ))}
            {!STATIC_DEMO && (
              <>
                <div className="nav-group">Compte</div>
                <NavLink to="/profile" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                  <Icon name="user" size={17} /><span>Profil</span>
                </NavLink>
                <NavLink to="/settings" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                  <Icon name="settings" size={17} /><span>Paramètres</span>
                </NavLink>
                {user?.isAdmin && (
                  <NavLink to="/admin" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                    <Icon name="shield" size={17} /><span>Administration</span>
                  </NavLink>
                )}
              </>
            )}
          </nav>

          <div className="sidebar-foot">
            {STATIC_DEMO ? (
              <>
                <div className="mini-profile">
                  <Avatar user={user} />
                  <div className="grow">
                    <div className="name clamp-1">{user?.username}</div>
                    <div className="level">MODE PRINCIPAL · NIVEAU {user?.level}</div>
                  </div>
                  <Icon name="sparkle" size={14} style={{ color: 'var(--gold)' }} />
                </div>
                <div className="tiny dim" style={{ padding: '8px 10px', lineHeight: 1.5 }}>
                  Progression sauvegardée dans ce navigateur.
                </div>
                <button
                  className="nav-item"
                  style={{ width: '100%', marginTop: 4 }}
                  onClick={() => {
                    if (window.confirm('Effacer la sauvegarde locale et repartir de zéro ?')) {
                      soloReset();
                      window.location.reload();
                    }
                  }}
                >
                  <Icon name="refresh" size={16} /><span>Réinitialiser</span>
                </button>
              </>
            ) : (
              <>
                <Link to="/profile" className="mini-profile">
                  <Avatar user={user} />
                  <div className="grow">
                    <div className="name clamp-1">{user?.username}</div>
                    <div className="level">NIVEAU {user?.level} · {user?.title}</div>
                  </div>
                  <Icon name="chevronRight" size={14} style={{ color: 'var(--dim)' }} />
                </Link>
                <button className="nav-item" style={{ width: '100%', marginTop: 4 }} onClick={() => void logout().then(() => navigate('/'))}>
                  <Icon name="logout" size={16} /><span>Déconnexion</span>
                </button>
              </>
            )}
          </div>
        </aside>

        <div className="main">
          <header className="topbar">
            <Link to="/" className="hide-mobile" aria-label="Accueil" style={{ marginRight: 4 }}>
              <Crest size={26} />
            </Link>
            <button className="topbar-search hide-mobile" onClick={() => setSearchOpen(true)}>
              <Icon name="search" size={15} />
              <span>Rechercher un univers, un personnage, une carte…</span>
              <KeyHint>⌘K</KeyHint>
            </button>
            <button className="icon-btn mobile-search-btn" onClick={() => setSearchOpen(true)} aria-label="Rechercher">
              <Icon name="search" size={16} />
            </button>

            <div className="topbar-actions">
              <Link to="/shop" className="currency" title="Coins">
                <span className="coin">◈</span>
                <span>{(user?.coins ?? 0).toLocaleString('fr-FR')}</span>
              </Link>
              <Link to="/shop" className="currency" title="Gems">
                <span className="gem">◇</span>
                <span>{(user?.gems ?? 0).toLocaleString('fr-FR')}</span>
              </Link>
              <button
                type="button"
                className={`music-pill hide-mobile ${musicEnabled ? 'on' : ''}`}
                onClick={toggleMusic}
                title={musicEnabled ? 'Couper la musique' : 'Activer la musique'}
                aria-label={musicEnabled ? 'Couper la musique' : 'Activer la musique'}
                aria-pressed={musicEnabled}
              >
                <Icon name={musicEnabled ? 'music' : 'musicOff'} size={15} />
                <span className="eq" aria-hidden="true"><i /><i /><i /><i /></span>
              </button>
              <button className="icon-btn hide-mobile" onClick={toggleSound} title={soundEnabled ? 'Couper le son' : 'Activer le son'}>
                <Icon name={soundEnabled ? 'volume' : 'volumeOff'} size={15} />
              </button>
              {!STATIC_DEMO && (
              <div style={{ position: 'relative' }}>
                <button className="icon-btn" onClick={() => setNotifOpen((open) => !open)} aria-label="Notifications">
                  <Icon name="bell" size={16} />
                  {unread > 0 && <span className="dot" />}
                </button>
                {notifOpen && (
                  <>
                    <div style={{ position: 'fixed', inset: 0, zIndex: 44 }} onClick={() => setNotifOpen(false)} />
                    <div className="panel" style={{ position: 'absolute', right: 0, top: 42, width: 'min(360px, calc(100vw - 32px))', zIndex: 45, boxShadow: '0 30px 80px -20px #000' }}>
                      <div className="row-between" style={{ padding: '13px 15px', borderBottom: '1px solid var(--line)' }}>
                        <div className="strong small">Notifications</div>
                        <button className="btn btn-sm btn-ghost" onClick={() => void markNotificationsRead()}>Tout lire</button>
                      </div>
                      <div style={{ maxHeight: 380, overflowY: 'auto' }}>
                        {notifications.length === 0 && <div className="muted small" style={{ padding: 22, textAlign: 'center' }}>Aucune notification.</div>}
                        {notifications.map((notification) => (
                          <div key={notification.id} className="feed-item" style={{ padding: '11px 15px', background: notification.read ? 'transparent' : 'rgba(212,175,55,.035)' }}>
                            <div className="feed-icon"><Icon name={NOTIF_ICON[notification.kind] ?? 'bell'} size={13} /></div>
                            <div>
                              <div className="feed-text">{notification.message}</div>
                              <div className="feed-time">{timeAgo(notification.createdAt)}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
              )}
              {STATIC_DEMO ? <Avatar user={user} size="sm" /> : <Link to="/profile" aria-label="Profil"><Avatar user={user} size="sm" /></Link>}
            </div>
          </header>

          <main className="page" key={location.pathname}>
            {STATIC_DEMO && (
              <div className="notice" style={{ marginBottom: 18 }}>
                <Icon name="info" size={15} />
                <span>Mode principal : boosters, marché, QG et collection fonctionnent sans serveur. Ta progression est sauvegardée dans ce navigateur.</span>
              </div>
            )}
            <Outlet />
          </main>
        </div>
      </div>

      <nav className="mobile-nav">
        {mobileItems.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive ? 'active' : '')}>
            <Icon name={item.icon} size={19} />
            <span>{item.label}</span>
          </NavLink>
        ))}
        <button type="button" className={moreActive ? 'active' : ''} onClick={() => setMoreOpen(true)} aria-label="Toutes les pages">
          <Icon name="menu" size={19} />
          <span>Plus</span>
        </button>
      </nav>

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="Toutes les pages">
        <div className="more-pages">
          {moreGroups.map((section) => (
            <div key={section.group}>
              <div className="more-group">{section.group}</div>
              <div className="more-grid">
                {section.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => `more-tile ${isActive ? 'active' : ''}`}
                    onClick={() => setMoreOpen(false)}
                  >
                    <Icon name={item.icon} size={18} />
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
          <div>
            <div className="more-group">Ambiance</div>
            <div className="more-grid">
              <button type="button" className="more-tile" onClick={toggleMusic} aria-pressed={musicEnabled}>
                <Icon name={musicEnabled ? 'musicOff' : 'music'} size={18} />
                <span>{musicEnabled ? 'Couper la musique' : 'Activer la musique'}</span>
              </button>
            </div>
          </div>
          {STATIC_DEMO && (
            <div>
              <div className="more-group">Réglages</div>
              <div className="more-grid">
                <button type="button" className="more-tile" onClick={toggleSound}>
                  <Icon name={soundEnabled ? 'volume' : 'volumeOff'} size={18} />
                  <span>{soundEnabled ? 'Couper le son' : 'Activer le son'}</span>
                </button>
                <button
                  type="button"
                  className="more-tile"
                  onClick={() => {
                    if (window.confirm('Effacer la sauvegarde locale et repartir de zéro ?')) {
                      soloReset();
                      window.location.reload();
                    }
                  }}
                >
                  <Icon name="refresh" size={18} />
                  <span>Réinitialiser la sauvegarde</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </Modal>

      <SearchPalette />
    </div>
  );
}

function SearchPalette() {
  const { searchOpen, setSearchOpen } = useApp();
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query, 220);
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);

  const { data, loading } = useApi<{ works: Work[]; characters: Character[]; cards: Card[] }>(
    searchOpen && debounced.trim().length >= 2 ? `/search?q=${encodeURIComponent(debounced.trim())}` : null,
    [searchOpen, debounced],
  );

  useEffect(() => {
    if (searchOpen) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [searchOpen]);

  function go(path: string) {
    setSearchOpen(false);
    navigate(path);
  }

  return (
    <Modal open={searchOpen} onClose={() => setSearchOpen(false)} title="Explorer le multivers">
      <div className="search-input" style={{ marginBottom: 12 }}>
        <Icon name="search" size={16} />
        <input
          ref={inputRef}
          className="input"
          placeholder="Nom d’un anime, manga, jeu, personnage ou carte…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              if (data?.works[0]) go(`/universe/${data.works[0].slug}`);
              else if (data?.characters[0]) go(`/character/${data.characters[0].slug}`);
            }
          }}
        />
      </div>
      {query.trim().length < 2 && (
        <div className="row wrap" style={{ gap: 6 }}>
          {(STATIC_DEMO
            ? [['QG Solo', '/hq'], ['Boutique', '/shop'], ['Boosters', '/open/multivers-eclate'], ['Marché', '/market'], ['Collection', '/collection'], ['Anime', '/catalog/anime'], ['Manga', '/catalog/manga'], ['Jeux vidéo', '/catalog/games'], ['Personnages', '/catalog/anime-characters']]
            : [['Anime', '/catalog/anime'], ['Manga', '/catalog/manga'], ['Jeux vidéo', '/catalog/games'], ['Personnages', '/catalog/anime-characters'], ['Marketplace', '/market'], ['Collection', '/collection']]
          ).map(([label, path]) => (
            <button key={path} className="chip" onClick={() => go(path)}>{label}</button>
          ))}
        </div>
      )}
      {loading && <div className="row muted small" style={{ padding: 14 }}><span className="spinner" /> Recherche…</div>}
      {data && query.trim().length >= 2 && (
        <div style={{ maxHeight: '56vh', overflowY: 'auto', margin: '0 -6px' }}>
          {data.works.length > 0 && <div className="command-group">Univers</div>}
          {data.works.map((work) => (
            <button key={`w${work.id}`} className="command-item" style={{ width: '100%', textAlign: 'left' }} onClick={() => go(`/universe/${work.slug}`)}>
              <div className="thumb"><ArtImage url={work.imageUrl} fallback={workArtSvg(work.slug, work.palette, work.glyph, work.kind)} alt="" /></div>
              <div><div className="ci-name">{work.name}</div><div className="ci-sub">{work.kind} · {work.genre}</div></div>
            </button>
          ))}
          {data.characters.length > 0 && <div className="command-group">Personnages</div>}
          {data.characters.map((character) => (
            <button key={`c${character.id}`} className="command-item" style={{ width: '100%', textAlign: 'left' }} onClick={() => go(`/character/${character.slug}`)}>
              <div className="thumb" style={{ borderRadius: '50%' }}><ArtImage url={character.imageUrl} fallback={characterArtSvg(character.slug, character.palette, character.glyph, character.work.kind)} alt="" style={{ objectPosition: 'center 20%' }} /></div>
              <div><div className="ci-name">{character.name}</div><div className="ci-sub">{character.work.name}</div></div>
            </button>
          ))}
          {data.cards.length > 0 && <div className="command-group">Cartes</div>}
          {data.cards.map((card) => (
            <button key={`k${card.id}`} className="command-item" style={{ width: '100%', textAlign: 'left' }} onClick={() => go(`/card/${card.id}`)}>
              <div className="thumb" style={{ border: `1px solid ${RARITY[card.rarity].color}` }}><ArtImage url={card.imageUrl} fallback={cardArtSvg(card)} alt="" style={{ objectPosition: 'center top' }} /></div>
              <div><div className="ci-name">{card.name}</div><div className="ci-sub">{RARITY[card.rarity].label} · {card.workName}</div></div>
            </button>
          ))}
          {data.works.length + data.characters.length + data.cards.length === 0 && (
            <div className="empty" style={{ padding: 28 }}><p>Aucun résultat pour « {query} ».</p></div>
          )}
        </div>
      )}
    </Modal>
  );
}
