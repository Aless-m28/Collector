import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Work } from '@shared/types';
import { formatDate } from '@shared/config';
import { api, useApi, useDocumentTitle } from '../lib/api';
import { useApp } from '../store';
import { Avatar, Empty, Icon, Progress, SectionHead, Stat } from '../components/ui';

type ThemeKey = 'obsidian' | 'aurora' | 'ember' | 'void';

interface ThemeDefinition {
  key: ThemeKey;
  label: string;
  tagline: string;
  swatch: string;
  vars: Record<string, string>;
}

const THEMES: ThemeDefinition[] = [
  {
    key: 'obsidian',
    label: 'Obsidienne',
    tagline: 'Or antique sur noir profond — l’identité originale de COLLECTOR.',
    swatch: 'linear-gradient(135deg,#ffe9a8,#8a6a1f 45%,#0a0a0d)',
    vars: { '--gold': '#d4af37', '--gold-soft': '#f4dea0', '--gold-bright': '#ffe9a8', '--gold-dim': '#8a6a1f' },
  },
  {
    key: 'aurora',
    label: 'Aurore',
    tagline: 'Accents bleu glacé et lumière polaire.',
    swatch: 'linear-gradient(135deg,#d9f0ff,#2e6b91 45%,#071018)',
    vars: { '--gold': '#7fd1ff', '--gold-soft': '#d9f0ff', '--gold-bright': '#f2fbff', '--gold-dim': '#2e6b91' },
  },
  {
    key: 'ember',
    label: 'Braise',
    tagline: 'Cuivre incandescent et chaleur de forge.',
    swatch: 'linear-gradient(135deg,#ffd2ae,#8f4a22 45%,#160906)',
    vars: { '--gold': '#ff9a5a', '--gold-soft': '#ffd2ae', '--gold-bright': '#ffe8d6', '--gold-dim': '#8f4a22' },
  },
  {
    key: 'void',
    label: 'Violet',
    tagline: 'Améthyste du Vide, entre rêve et énergie brute.',
    swatch: 'linear-gradient(135deg,#d9c9ff,#5b3aa8 45%,#0a0616)',
    vars: { '--gold': '#a678ff', '--gold-soft': '#d9c9ff', '--gold-bright': '#f0e9ff', '--gold-dim': '#5b3aa8' },
  },
];

const BANNERS = [
  { key: 'aurora', label: 'Aurore' },
  { key: 'ember', label: 'Braise' },
  { key: 'void', label: 'Vide' },
  { key: 'nebula', label: 'Nébuleuse' },
  { key: 'dune', label: 'Dune' },
  { key: 'prism', label: 'Prisme' },
];

const AVATAR_COLORS = ['#d4af37', '#8b6bff', '#4fa8ff', '#ff5ea8', '#5fd39b', '#c9c9d4'];

function normalizeTheme(value: string | undefined): ThemeKey {
  return THEMES.some((theme) => theme.key === value) ? (value as ThemeKey) : 'obsidian';
}

function applyTheme(theme: ThemeKey) {
  const definition = THEMES.find((item) => item.key === theme) ?? THEMES[0];
  document.documentElement.dataset.theme = definition.key;
  for (const [property, value] of Object.entries(definition.vars)) {
    document.documentElement.style.setProperty(property, value);
  }
}

function ensureStyle(id: string): HTMLStyleElement {
  const existing = document.getElementById(id) as HTMLStyleElement | null;
  if (existing) return existing;
  const style = document.createElement('style');
  style.id = id;
  document.head.appendChild(style);
  return style;
}

function applyMotion(reduced: boolean) {
  document.documentElement.dataset.motion = reduced ? 'reduced' : 'full';
  const style = ensureStyle('collector-motion-preference');
  style.textContent = reduced
    ? '*,*::before,*::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}'
    : '';
}

function applyCompact(compact: boolean) {
  document.documentElement.dataset.compact = compact ? 'true' : 'false';
  const style = ensureStyle('collector-compact-preference');
  style.textContent = compact
    ? '.page{padding-top:16px;padding-bottom:60px}.section{margin-bottom:24px}.page-head{margin-bottom:18px}.stat-grid{gap:8px}'
    : '';
}

function bannerClass(banner: string | undefined): string {
  const valid = BANNERS.some((item) => item.key === banner);
  return `banner-${valid ? banner : 'aurora'}`;
}

// Apply remembered visual preferences as soon as this module is loaded, so a reload
// keeps the selected theme, motion and density even before the Settings screen mounts.
if (typeof window !== 'undefined') {
  const rememberedTheme = window.localStorage.getItem('collector_theme');
  if (rememberedTheme) applyTheme(normalizeTheme(rememberedTheme));
  if (window.localStorage.getItem('collector_motion') === 'true') applyMotion(true);
  if (window.localStorage.getItem('collector_compact') === 'true') applyCompact(true);
}

export default function SettingsPage() {
  const { user, loading, refresh, logout, toast, soundEnabled, toggleSound, musicEnabled, toggleMusic, openIntro, play } = useApp();
  const navigate = useNavigate();
  useDocumentTitle('Paramètres');

  const works = useApi<{ works: Work[] }>(user ? '/works?limit=48' : null);

  const [title, setTitle] = useState('');
  const [bio, setBio] = useState('');
  const [avatar, setAvatar] = useState('◈');
  const [avatarColor, setAvatarColor] = useState('#d4af37');
  const [banner, setBanner] = useState('aurora');
  const [favoriteWorkSlug, setFavoriteWorkSlug] = useState('');
  const [theme, setTheme] = useState<ThemeKey>('obsidian');
  const [motion, setMotion] = useState(false);
  const [compactMode, setCompactMode] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [busySetting, setBusySetting] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (!user) return;
    setTitle(user.title);
    setBio(user.bio);
    setAvatar(user.avatar);
    setAvatarColor(user.avatarColor);
    setBanner(user.banner);
    setFavoriteWorkSlug(user.favoriteWork?.slug ?? '');
    // The API does not return the stored theme in /me yet; prefer the account value when it appears,
    // then the locally remembered choice. The change is still saved server-side through PATCH /me.
    const accountTheme = (user as typeof user & { theme?: string }).theme;
    const rememberedTheme = typeof window !== 'undefined' ? window.localStorage.getItem('collector_theme') ?? undefined : undefined;
    const nextTheme = normalizeTheme(accountTheme ?? rememberedTheme);
    setTheme(nextTheme);
    applyTheme(nextTheme);
    const rememberedMotion = window.localStorage.getItem('collector_motion') === 'true';
    const nextMotion = typeof user.settings?.reducedMotion === 'boolean' ? user.settings.reducedMotion : rememberedMotion;
    setMotion(nextMotion);
    applyMotion(nextMotion);
    const rememberedCompact = window.localStorage.getItem('collector_compact') === 'true';
    const nextCompact = typeof user.settings?.compact === 'boolean' ? user.settings.compact : rememberedCompact;
    setCompactMode(nextCompact);
    applyCompact(nextCompact);
    // Preferences are loaded once per account; local toggles must not be reset by a refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setProfileError(null);
    if (!avatar.trim()) {
      setProfileError('Choisis un symbole d’avatar.');
      return;
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(avatarColor)) {
      setProfileError('Couleur d’avatar invalide.');
      return;
    }
    setSavingProfile(true);
    try {
      await api.patch('/me', {
        title: title.trim().slice(0, 40),
        bio: bio.trim().slice(0, 240),
        avatar: avatar.trim().slice(0, 4),
        avatarColor,
        banner,
        favoriteWorkSlug: favoriteWorkSlug || null,
      });
      await refresh();
      toast('Profil enregistré.', 'gold');
      play('success');
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'Enregistrement impossible.');
    } finally {
      setSavingProfile(false);
    }
  }

  async function changeTheme(next: ThemeKey) {
    const previous = theme;
    setTheme(next);
    applyTheme(next);
    setBusySetting('theme');
    const previousStored = window.localStorage.getItem('collector_theme');
    try {
      await api.patch('/me', { theme: next });
      window.localStorage.setItem('collector_theme', next);
      await refresh();
      toast(`Thème « ${THEMES.find((item) => item.key === next)?.label} » activé.`, 'gold');
      play('click');
    } catch (error) {
      setTheme(previous);
      applyTheme(previous);
      if (previousStored) window.localStorage.setItem('collector_theme', previousStored);
      else window.localStorage.removeItem('collector_theme');
      toast(error instanceof Error ? error.message : 'Impossible de changer de thème.', 'error');
    } finally {
      setBusySetting(null);
    }
  }

  async function changeSound() {
    const next = !soundEnabled;
    toggleSound();
    setBusySetting('sound');
    try {
      await api.patch('/me', { settings: { sound: next } });
      toast(next ? 'Son activé.' : 'Son coupé.', 'info');
    } catch (error) {
      toggleSound();
      toast(error instanceof Error ? error.message : 'Impossible de changer le son.', 'error');
    } finally {
      setBusySetting(null);
    }
  }

  async function changeMotion() {
    const next = !motion;
    const previousStored = window.localStorage.getItem('collector_motion');
    setMotion(next);
    applyMotion(next);
    setBusySetting('motion');
    try {
      await api.patch('/me', { settings: { reducedMotion: next } });
      window.localStorage.setItem('collector_motion', String(next));
      await refresh();
      toast(next ? 'Animations réduites.' : 'Animations complètes.', 'info');
    } catch (error) {
      setMotion(!next);
      applyMotion(!next);
      if (previousStored) window.localStorage.setItem('collector_motion', previousStored);
      else window.localStorage.removeItem('collector_motion');
      toast(error instanceof Error ? error.message : 'Impossible de changer ce réglage.', 'error');
    } finally {
      setBusySetting(null);
    }
  }

  async function changeCompact() {
    const next = !compactMode;
    const previousStored = window.localStorage.getItem('collector_compact');
    setCompactMode(next);
    applyCompact(next);
    setBusySetting('compact');
    try {
      await api.patch('/me', { settings: { compact: next } });
      window.localStorage.setItem('collector_compact', String(next));
      await refresh();
      toast(next ? 'Mode compact activé.' : 'Mode compact désactivé.', 'info');
    } catch (error) {
      setCompactMode(!next);
      applyCompact(!next);
      if (previousStored) window.localStorage.setItem('collector_compact', previousStored);
      else window.localStorage.removeItem('collector_compact');
      toast(error instanceof Error ? error.message : 'Impossible de changer ce réglage.', 'error');
    } finally {
      setBusySetting(null);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/');
    } catch {
      toast('Déconnexion impossible. Réessaie.', 'error');
    } finally {
      setLoggingOut(false);
    }
  }

  if (loading) {
    return <div className="loading-block"><div className="spinner" /><span>Ouverture des paramètres</span></div>;
  }

  if (!user) {
    return (
      <Empty
        title="Connexion requise"
        text="Connecte-toi pour gérer ton profil, tes préférences et ton thème."
        emblem="◈"
        action={<Link to="/auth" className="btn btn-gold">Se connecter</Link>}
      />
    );
  }

  return (
    <div>
      <div className="page-head">
        <div className="eyebrow">Compte & préférences</div>
        <h1 className="page-title">Réglages du <em>collectionneur</em></h1>
        <p className="page-sub">Gère ton identité publique, l’apparence de COLLECTOR et la sécurité de ta session.</p>
      </div>

      <div className="stack" style={{ gap: 20 }}>
        <div className="grid-2-1">
          <div className="panel panel-pad panel-corner">
            <SectionHead
              eyebrow="Identité"
              title="Profil public"
              sub="Ces informations apparaissent sur ta page de collectionneur."
              action={<Link to="/profile" className="btn btn-sm btn-ghost"><Icon name="external" size={13} /> Voir mon profil</Link>}
            />

            <form onSubmit={(event) => void saveProfile(event)}>
              {profileError && <div className="form-error" style={{ marginBottom: 14 }}>{profileError}</div>}

              <div className="grid-2" style={{ gap: 18 }}>
                <div className="stack">
                  <div className="row">
                    <Avatar glyph={avatar || '◈'} color={avatarColor} size="lg" />
                    <div>
                      <div className="strong">{user.username}</div>
                      <div className="small muted">{title || 'Collectionneur'}</div>
                      <div className="tiny dim">Membre depuis {formatDate(user.createdAt)}</div>
                    </div>
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="settings-title">Titre affiché</label>
                    <input
                      id="settings-title"
                      className="input"
                      value={title}
                      maxLength={40}
                      onChange={(event) => setTitle(event.target.value)}
                      placeholder="Gardien du Multivers"
                    />
                    <span className="form-hint">40 caractères maximum.</span>
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="settings-bio">Présentation</label>
                    <textarea
                      id="settings-bio"
                      className="textarea"
                      value={bio}
                      maxLength={240}
                      onChange={(event) => setBio(event.target.value)}
                      placeholder="Raconte ta collection et tes univers favoris…"
                    />
                    <span className="form-hint">{bio.length}/240</span>
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="settings-favorite">Univers favori</label>
                    <select
                      id="settings-favorite"
                      className="select"
                      value={favoriteWorkSlug}
                      onChange={(event) => setFavoriteWorkSlug(event.target.value)}
                    >
                      <option value="">Aucun</option>
                      {(works.data?.works ?? []).map((work) => (
                        <option key={work.slug} value={work.slug}>{work.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="stack">
                  <div className="field">
                    <label className="label">Symbole & couleur d’avatar</label>
                    <div className="row">
                      <input
                        className="input"
                        value={avatar}
                        maxLength={4}
                        onChange={(event) => setAvatar(event.target.value)}
                        aria-label="Symbole de l’avatar"
                      />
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
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: 99,
                            background: color,
                            border: avatarColor.toLowerCase() === color ? '2px solid #fff' : '2px solid transparent',
                            cursor: 'pointer',
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="field">
                    <label className="label">Bannière du profil</label>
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
                    <span className="form-hint">{BANNERS.find((item) => item.key === banner)?.label ?? 'Aurore'}</span>
                  </div>

                  <div className="glass" style={{ padding: 12 }}>
                    <div className="eyebrow" style={{ marginBottom: 8 }}>Aperçu</div>
                    <div className={`bbg ${bannerClass(banner)}`} style={{ height: 68, borderRadius: 9, border: '1px solid var(--line)' }} />
                    <div className="row" style={{ marginTop: 9 }}>
                      <Avatar glyph={avatar || '◈'} color={avatarColor} size="sm" />
                      <div>
                        <div className="small strong">{user.username}</div>
                        <div className="tiny dim">{title || 'Collectionneur'} · Niveau {user.level}</div>
                      </div>
                    </div>
                  </div>

                  <button className="btn btn-gold btn-block" type="submit" disabled={savingProfile}>
                    {savingProfile ? <span className="spinner" /> : <Icon name="check" size={15} />}
                    Enregistrer le profil
                  </button>
                </div>
              </div>
            </form>
          </div>

          <div className="stack" style={{ gap: 20 }}>
            <div className="panel panel-pad">
              <div className="eyebrow" style={{ marginBottom: 12 }}>Compte</div>
              <div className="kv-list">
                <div className="kv"><span className="k">Pseudonyme</span><span className="v">{user.username}</span></div>
                <div className="kv"><span className="k">Adresse e-mail</span><span className="v" style={{ fontSize: 11 }}>{user.email ?? '—'}</span></div>
                <div className="kv"><span className="k">Membre depuis</span><span className="v" style={{ fontSize: 11 }}>{formatDate(user.createdAt)}</span></div>
                <div className="kv"><span className="k">Niveau</span><span className="v">{user.level}</span></div>
                <div className="kv"><span className="k">Succès</span><span className="v">{user.stats?.achievements ?? 0}</span></div>
              </div>
              <div style={{ marginTop: 14 }}>
                <div className="row-between small muted" style={{ marginBottom: 6 }}>
                  <span>Expérience</span>
                  <span className="mono">{user.xpIntoLevel} / {user.xpForNext}</span>
                </div>
                <Progress value={user.xpIntoLevel} max={user.xpForNext} tone="violet" size="lg" />
              </div>
              <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))', marginTop: 16 }}>
                <Stat label="Coins" value={user.coins.toLocaleString('fr-FR')} gold />
                <Stat label="Gems" value={user.gems} />
              </div>
            </div>

            <div className="panel panel-pad">
              <div className="eyebrow" style={{ marginBottom: 12 }}>Sécurité</div>
              <div className="stack-sm">
                <div className="row small"><Icon name="lock" size={15} /><span className="muted">Session protégée par un cookie httpOnly.</span></div>
                <div className="row small"><Icon name="shield" size={15} /><span className="muted">Mot de passe haché côté serveur (scrypt).</span></div>
                <div className="row small"><Icon name="check" size={15} /><span className="muted">Transactions et soldes vérifiés côté serveur.</span></div>
              </div>
              <hr className="divider" />
              <div className="small muted">
                Connecté en tant que <b style={{ color: 'var(--text)' }}>{user.username}</b>. Le mot de passe n’est jamais stocké en clair.
              </div>
              <button className="btn btn-danger btn-block" style={{ marginTop: 14 }} disabled={loggingOut} onClick={() => void handleLogout()}>
                {loggingOut ? <span className="spinner" /> : <Icon name="logout" size={14} />}
                Se déconnecter
              </button>
              <button className="btn btn-sm btn-ghost btn-block" style={{ marginTop: 8 }} onClick={() => play('coin')} disabled={!soundEnabled}>
                <Icon name="gem" size={13} /> Tester les sons
              </button>
            </div>
          </div>
        </div>

        <div className="grid-2">
          <div className="panel panel-pad">
            <SectionHead eyebrow="Expérience" title="Préférences" sub="Son, animations et densité de l’interface." />
            <div className="stack" style={{ gap: 16 }}>
              <div className="row-between" style={{ gap: 14 }}>
                <div>
                  <div className="strong small">Ambiance sonore</div>
                  <div className="tiny dim">Effets à l’ouverture des boosters et aux révélations.</div>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={soundEnabled}
                    disabled={busySetting === 'sound'}
                    onChange={() => void changeSound()}
                    aria-label="Activer le son"
                  />
                  <span className="track" />
                </label>
              </div>

              <div className="row-between" style={{ gap: 14 }}>
                <div>
                  <div className="strong small">Musique du multivers</div>
                  <div className="tiny dim">Bande originale synthétisée : nappes, basse et cloches. Aucun fichier audio téléchargé.</div>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={musicEnabled}
                    onChange={toggleMusic}
                    aria-label="Activer la musique"
                  />
                  <span className="track" />
                </label>
              </div>

              <div className="row-between" style={{ gap: 14 }}>
                <div>
                  <div className="strong small">Réduire les animations</div>
                  <div className="tiny dim">Coupe les transitions longues, particules et rotations.</div>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={motion}
                    disabled={busySetting === 'motion'}
                    onChange={() => void changeMotion()}
                    aria-label="Réduire les animations"
                  />
                  <span className="track" />
                </label>
              </div>

              <div className="row-between" style={{ gap: 14 }}>
                <div>
                  <div className="strong small">Mode compact</div>
                  <div className="tiny dim">Réduit les marges et rapproche les sections.</div>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={compactMode}
                    disabled={busySetting === 'compact'}
                    onChange={() => void changeCompact()}
                    aria-label="Activer le mode compact"
                  />
                  <span className="track" />
                </label>
              </div>

              <div className="notice">
                <Icon name="info" size={15} />
                <span>Ces préférences sont enregistrées sur ton compte et suivent ton profil sur tous tes appareils.</span>
              </div>

              <div className="row wrap" style={{ gap: 8 }}>
                <button className="btn btn-sm btn-ghost" onClick={() => play('legendary')} disabled={!soundEnabled}>
                  <Icon name="volume" size={13} /> Son de révélation
                </button>
                <button className="btn btn-sm btn-ghost" onClick={() => play('coin')} disabled={!soundEnabled}>
                  <Icon name="coin" size={13} /> Son de pièce
                </button>
                <button className="btn btn-sm btn-ghost" onClick={openIntro}>
                  <Icon name="sparkle" size={13} /> Revoir la cinématique
                </button>
              </div>
            </div>
          </div>

          <div className="panel panel-pad">
            <SectionHead eyebrow="Identité visuelle" title="Thème" sub="Change les accents dorés de toute l’interface." />
            <div className="grid-4" style={{ gap: 10 }}>
              {THEMES.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`glass ${theme === item.key ? '' : ''}`}
                  style={{
                    padding: 10,
                    textAlign: 'left',
                    cursor: 'pointer',
                    borderColor: theme === item.key ? 'var(--gold)' : undefined,
                    background: theme === item.key ? 'rgba(212,175,55,.06)' : undefined,
                  }}
                  disabled={busySetting === 'theme'}
                  onClick={() => void changeTheme(item.key)}
                  aria-pressed={theme === item.key}
                >
                  <div className="swatch" style={{ background: item.swatch, width: '100%', height: 46, border: '1px solid rgba(255,255,255,.12)' }} />
                  <div className="small strong" style={{ marginTop: 8 }}>{item.label}</div>
                  <div className="tiny dim" style={{ lineHeight: 1.35, marginTop: 2 }}>{item.tagline}</div>
                  {theme === item.key && <div className="tiny" style={{ color: 'var(--gold-soft)', marginTop: 5 }}>Thème actif</div>}
                </button>
              ))}
            </div>
            <div className="notice" style={{ marginTop: 16 }}>
              <Icon name="sparkle" size={15} />
              <span>Le thème s’applique immédiatement aux accents, boutons et liserés de COLLECTOR.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
