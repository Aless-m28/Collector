import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, HashRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppProvider, useApp } from './store';
import { STATIC_DEMO } from './lib/staticData';
import { Layout } from './components/Layout';
import { Crest, Empty, Icon } from './components/ui';
import AuthPage from './pages/AuthPage';
import DashboardPage from './pages/DashboardPage';
import ShopPage from './pages/ShopPage';
import EncyclopediaPage from './pages/EncyclopediaPage';
import WorkDetailPage from './pages/WorkDetailPage';
import CharacterDetailPage from './pages/CharacterDetailPage';
import CollectionPage from './pages/CollectionPage';
import InventoryPage from './pages/InventoryPage';
import MarketPage from './pages/MarketPage';
import ProfilePage from './pages/ProfilePage';
import LeaderboardsPage from './pages/LeaderboardsPage';
import MissionsPage from './pages/MissionsPage';
import AchievementsPage from './pages/AchievementsPage';
import EventsPage from './pages/EventsPage';
import EventDetailPage from './pages/EventDetailPage';
import SettingsPage from './pages/SettingsPage';
import AdminPage from './pages/AdminPage';

const BoosterPage = lazy(() => import('./pages/BoosterPage'));
const CardDetailPage = lazy(() => import('./pages/CardDetailPage'));
const Router = STATIC_DEMO ? HashRouter : BrowserRouter;

function Splash() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 6000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', gap: 18 }}>
      <div style={{ textAlign: 'center', maxWidth: 380, padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'center', animation: 'cardAura 3s ease-in-out infinite' }}><Crest size={56} /></div>
        <div className="brand-name" style={{ marginTop: 12 }}>COLLECTOR</div>
        <div className="brand-sub">{STATIC_DEMO ? 'Le catalogue se charge' : 'Le multivers se charge'}</div>
        <div className="spinner" style={{ margin: '20px auto 0' }} />
        {slow && (
          <div style={{ marginTop: 22 }}>
            <p className="muted small" style={{ lineHeight: 1.6 }}>
              {STATIC_DEMO ? 'Le fichier de données statiques met trop de temps à charger.' : 'Le serveur met trop de temps à répondre. Vérifie que le serveur tourne (npm run dev ou npm start).'}
            </p>
            <button className="btn btn-gold" style={{ marginTop: 10 }} onClick={() => window.location.reload()}>Recharger</button>
          </div>
        )}
      </div>
    </div>
  );
}

function Protected() {
  const { user, loading } = useApp();
  if (loading) return <Splash />;
  if (!user) return <Navigate to="/auth" replace />;
  return <Layout />;
}

function AuthGate() {
  const { user, loading } = useApp();
  if (loading) return <Splash />;
  if (user) return <Navigate to="/" replace />;
  return <AuthPage />;
}

function NotFoundPage() {
  return (
    <div style={{ paddingTop: 40 }}>
      <Empty
        emblem="✧"
        title="Cette dimension n'existe pas"
        text="La page demandée s'est perdue dans le multivers. Reviens à un point connu."
        action={<Link to="/" className="btn btn-gold">Retour au tableau de bord</Link>}
      />
    </div>
  );
}

function ThemeSync() {
  const { user } = useApp();
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = user?.theme ?? 'obsidian';
    if (user?.settings?.reducedMotion) root.dataset.motion = 'reduced';
    else delete root.dataset.motion;
    if (user?.settings?.compact) root.dataset.compact = 'true';
    else delete root.dataset.compact;
  }, [user?.theme, user?.settings?.reducedMotion, user?.settings?.compact]);
  return null;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);
  return null;
}

function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.kind}`} onClick={() => dismissToast(toast.id)} role="status">
          <span className="ticon" style={{ color: toast.kind === 'error' ? 'var(--red)' : 'var(--gold)' }}>
            <Icon name={toast.kind === 'error' ? 'alert' : toast.kind === 'gold' ? 'trophy' : 'info'} size={18} />
          </span>
          <span>{toast.message}</span>
        </div>
      ))}
    </div>
  );
}

function StaticRoutes() {
  return (
    <Routes>
      <Route path="/auth" element={<Navigate to="/shop" replace />} />
      <Route element={<Protected />}>
        <Route path="/" element={<Navigate to="/shop" replace />} />
        <Route path="/shop" element={<ShopPage />} />
        <Route path="/open/:slug" element={<Suspense fallback={<div className="loading-block"><div className="spinner" /><span>Préparation du sceau</span></div>}><BoosterPage /></Suspense>} />
        <Route path="/market" element={<MarketPage />} />
        <Route path="/collection" element={<CollectionPage />} />
        <Route path="/inventory" element={<InventoryPage />} />
        <Route path="/catalog" element={<EncyclopediaPage />} />
        <Route path="/catalog/:category" element={<EncyclopediaPage />} />
        <Route path="/universe/:slug" element={<WorkDetailPage />} />
        <Route path="/character/:slug" element={<CharacterDetailPage />} />
        <Route path="/card/:id" element={<Suspense fallback={<div className="loading-block"><div className="spinner" /><span>Chargement de la carte</span></div>}><CardDetailPage /></Suspense>} />
        <Route path="*" element={<Navigate to="/shop" replace />} />
      </Route>
    </Routes>
  );
}

function ServerRoutes() {
  return (
    <Routes>
      <Route path="/auth" element={<AuthGate />} />
      <Route element={<Protected />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/shop" element={<ShopPage />} />
        <Route path="/open/:slug" element={<Suspense fallback={<div className="loading-block"><div className="spinner" /><span>Préparation du sceau</span></div>}><BoosterPage /></Suspense>} />
        <Route path="/catalog" element={<EncyclopediaPage />} />
        <Route path="/catalog/:category" element={<EncyclopediaPage />} />
        <Route path="/universe/:slug" element={<WorkDetailPage />} />
        <Route path="/character/:slug" element={<CharacterDetailPage />} />
        <Route path="/card/:id" element={<Suspense fallback={<div className="loading-block"><div className="spinner" /><span>Chargement de la carte</span></div>}><CardDetailPage /></Suspense>} />
        <Route path="/collection" element={<CollectionPage />} />
        <Route path="/inventory" element={<InventoryPage />} />
        <Route path="/market" element={<MarketPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/u/:username" element={<ProfilePage />} />
        <Route path="/leaderboards" element={<LeaderboardsPage />} />
        <Route path="/missions" element={<MissionsPage />} />
        <Route path="/achievements" element={<AchievementsPage />} />
        <Route path="/events" element={<EventsPage />} />
        <Route path="/events/:slug" element={<EventDetailPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <Router>
      <AppProvider>
        <ThemeSync />
        <ScrollToTop />
        {STATIC_DEMO ? <StaticRoutes /> : <ServerRoutes />}
        <Toasts />
      </AppProvider>
    </Router>
  );
}
