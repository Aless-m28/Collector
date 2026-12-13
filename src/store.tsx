import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Notification, User } from '@shared/types';
import { ApiError, api } from './lib/api';
import { DEMO_USER, STATIC_DEMO } from './lib/staticData';
import { sound } from './lib/audio';
import { music, type MusicMood } from './lib/music';

export interface MeUser extends User {
  settings?: { reducedMotion?: boolean; sound?: boolean; compact?: boolean };
}

type ToastKind = 'info' | 'gold' | 'error';
interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
}

interface AppContextValue {
  user: MeUser | null;
  loading: boolean;
  setUser: (user: MeUser | null) => void;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  toast: (message: string, kind?: ToastKind) => void;
  toasts: Toast[];
  dismissToast: (id: number) => void;
  notifications: Notification[];
  unread: number;
  refreshNotifications: () => Promise<void>;
  markNotificationsRead: () => Promise<void>;
  soundEnabled: boolean;
  toggleSound: () => void;
  play: (name: Parameters<typeof sound.play>[0]) => void;
  musicEnabled: boolean;
  toggleMusic: () => void;
  musicMood: MusicMood;
  setMusicMood: (mood: MusicMood) => void;
  introOpen: boolean;
  openIntro: () => void;
  closeIntro: () => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  authOpen: boolean;
  setAuthOpen: (open: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function readSoundPreference(): boolean {
  try {
    return localStorage.getItem('collector_sound') !== 'off';
  } catch {
    return true;
  }
}

function storeSoundPreference(enabled: boolean): void {
  try {
    localStorage.setItem('collector_sound', enabled ? 'on' : 'off');
  } catch {
    /* storage can be blocked in private mode */
  }
}

function readMusicPreference(): boolean {
  try {
    return localStorage.getItem('collector_music') !== 'off';
  } catch {
    return true;
  }
}

function storeMusicPreference(enabled: boolean): void {
  try {
    localStorage.setItem('collector_music', enabled ? 'on' : 'off');
  } catch {
    /* storage can be blocked in private mode */
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MeUser | null>(STATIC_DEMO ? DEMO_USER : null);
  const [loading, setLoading] = useState(!STATIC_DEMO);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(readSoundPreference);
  const [musicEnabled, setMusicEnabled] = useState(readMusicPreference);
  const [musicMood, setMusicMood] = useState<MusicMood>('menu');
  const [introOpen, setIntroOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const toastId = useRef(0);

  const play = useCallback((name: Parameters<typeof sound.play>[0]) => {
    sound.enabled = soundEnabled;
    sound.play(name);
  }, [soundEnabled]);

  const toast = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = ++toastId.current;
    setToasts((current) => [...current, { id, message, kind }]);
    window.setTimeout(() => setToasts((current) => current.filter((t) => t.id !== id)), 4200);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);

  const refresh = useCallback(async () => {
    if (STATIC_DEMO) {
      try {
        const data = await api.get<{ user: MeUser | null }>('/me');
        setUser(data.user);
      } catch {
        setUser(DEMO_USER);
      }
      setLoading(false);
      return;
    }
    // A cold start can accept the static files before the API is ready.
    // Retry a failed server response a few times instead of showing the login page.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const data = await api.get<{ user: MeUser | null }>('/me');
        setUser(data.user);
        setLoading(false);
        return;
      } catch (error) {
        const retryable = error instanceof TypeError || (error instanceof ApiError && error.status >= 500);
        if (!retryable || attempt === 2) {
          setUser(null);
          setLoading(false);
          return;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 600 * (attempt + 1)));
      }
    }
    setLoading(false);
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (STATIC_DEMO) {
      setNotifications([]);
      return;
    }
    try {
      const data = await api.get<Notification[]>('/notifications');
      setNotifications(data);
    } catch {
      /* anonymous visitor */
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (user) void refreshNotifications();
    else setNotifications([]);
  }, [user, refreshNotifications]);

  useEffect(() => {
    sound.enabled = soundEnabled;
    storeSoundPreference(soundEnabled);
  }, [soundEnabled]);

  // Music needs a gesture before the browser lets it play. The first tap or key starts it.
  useEffect(() => {
    music.setEnabled(musicEnabled);
    storeMusicPreference(musicEnabled);
    if (!musicEnabled) return;
    const begin = () => {
      music.start();
      window.removeEventListener('pointerdown', begin);
      window.removeEventListener('keydown', begin);
    };
    window.addEventListener('pointerdown', begin, { once: true });
    window.addEventListener('keydown', begin, { once: true });
    return () => {
      window.removeEventListener('pointerdown', begin);
      window.removeEventListener('keydown', begin);
    };
  }, [musicEnabled]);

  useEffect(() => {
    music.setMood(musicMood);
  }, [musicMood]);

  useEffect(() => {
    try {
      if (!localStorage.getItem('collector_intro_seen')) {
        localStorage.setItem('collector_intro_seen', '1');
        setIntroOpen(true);
      }
    } catch {
      /* storage can be blocked in private mode */
    }
  }, []);

  const logout = useCallback(async () => {
    if (STATIC_DEMO) {
      setUser(DEMO_USER);
      return;
    }
    await api.post('/auth/logout');
    setUser(null);
    setNotifications([]);
  }, []);

  const markNotificationsRead = useCallback(async () => {
    if (STATIC_DEMO || !unreadCount(notifications)) return;
    await api.post('/notifications/read');
    setNotifications((current) => current.map((n) => ({ ...n, read: true })));
  }, [notifications]);

  const toggleSound = useCallback(() => {
    setSoundEnabled((value) => {
      const next = !value;
      sound.enabled = next;
      if (next) sound.play('click');
      return next;
    });
  }, []);

  const toggleMusic = useCallback(() => {
    setMusicEnabled((value) => {
      const next = !value;
      if (next) music.start();
      else music.stop();
      return next;
    });
  }, []);

  const openIntro = useCallback(() => setIntroOpen(true), []);
  const closeIntro = useCallback(() => setIntroOpen(false), []);

  const unread = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  const value: AppContextValue = {
    user,
    loading,
    setUser,
    refresh,
    logout,
    toast,
    toasts,
    dismissToast,
    notifications,
    unread,
    refreshNotifications,
    markNotificationsRead,
    soundEnabled,
    toggleSound,
    play,
    musicEnabled,
    toggleMusic,
    musicMood,
    setMusicMood,
    introOpen,
    openIntro,
    closeIntro,
    searchOpen,
    setSearchOpen,
    authOpen,
    setAuthOpen,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

function unreadCount(list: Notification[]) {
  return list.filter((n) => !n.read).length;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used inside AppProvider');
  return context;
}
