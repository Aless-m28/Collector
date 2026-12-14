import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, HashRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppProvider, useApp } from './store';
import { STATIC_DEMO } from './lib/staticData';
import { Layout } from './components/Layout';
import { Crest, Empty, Icon } from './components/ui';
import { IntroCinematic } from './components/Cinematic';

// Every page is a separate chunk: the shell and the first screen stay small,
// and three.js only downloads on the pages that draw a pack or a card.
const AuthPage = lazy(() => import('./pages/AuthPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const ShopPage = lazy(() => import('./pages/ShopPage'));
const EncyclopediaPage = lazy(() => import('./pages/EncyclopediaPage'));
const WorkDetailPage = lazy(() => import('./pages/WorkDetailPage'));
const CharacterDetailPage = lazy(() => import('./pages/CharacterDetailPage'));
const CollectionPage = lazy(() => import('./pages/CollectionPage'));
const InventoryPage = lazy(() => import('./pages/InventoryPage'));
const MarketPage = lazy(() => import('./pages/MarketPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const LeaderboardsPage = lazy(() => import('./pages/LeaderboardsPage'));
const MissionsPage = lazy(() => import('./pages/MissionsPage'));
const AchievementsPage = lazy(() => import('./pages/AchievementsPage'));
const RebirthPage = lazy(() => import('./pages/RebirthPage'));
const EventsPage = lazy(() => import('./pages/EventsPage'));
const EventDetailPage = lazy(() => import('./pages/EventDetailPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const BoosterPage = lazy(() => import('./pages/BoosterPage'));
const CardDetailPage = lazy(() => import('./pages/CardDetailPage'));
const SoloHomePage = lazy(() => import('./pages/SoloHomePage'));
const ForgePage = lazy(() => import('./pages/ForgePage'));
const HQPage = lazy(() => import('./pages/HQPage'));

const Router = STATIC_DEMO ? HashRouter : BrowserRouter;

function Page({ children, label = 'Ouverture du multivers…' }: { children: ReactNode; label?: string }) {
  return (
    <Suspense fallback={<div className="loading-block"><div className="spinner" /><span>{label}</span></div>}>
      {children}
    </Suspense>
  );
}

function Splash() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 6000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className="splash">
      <div className="splash-aurora" aria-hidden="true" />
      <div className="splash-dust" aria-hidden="true">
        {Array.from({ length: 16 }, (_, index) => (
          <span
            key={index}
            style={{
              left: `${(index * 29) % 100}%`,
              bottom: `${(index * 17) % 55}%`,
              animationDelay: `${(index % 7) * 0.8}s`,
              animationDuration: `${8 + (index % 5) * 2}s`,
            }}
          />
        ))}
      </div>
      <div style={{ textAlign: 'center', maxWidth: 380, padding: 24, position: 'relative', zIndex: 2 }}>
        <div className="splash-core">
          <span className="splash-ring" />
          <span className="splash-ring late" />
          <Crest size={56} />
        </div>
        <div className="brand-name splash-title" style={{ marginTop: 12 }}>COLLECTOR</div>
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
  return <Suspense fallback={<Splash />}><AuthPage /></Suspense>;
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
        <Route path="/" element={<Page><SoloHomePage /></Page>} />
        <Route path="/shop" element={<Page><ShopPage /></Page>} />
        <Route path="/boosters" element={<Page><ShopPage /></Page>} />
        <Route path="/forge" element={<Page label="Allumage de la Forge"><ForgePage /></Page>} />
        <Route path="/hq" element={<Page label="Allumage du Quartier Général"><HQPage /></Page>} />
        <Route path="/open/:slug" element={<Page label="Préparation du sceau"><BoosterPage /></Page>} />
        <Route path="/missions" element={<Page><MissionsPage /></Page>} />
        <Route path="/achievements" element={<Page><AchievementsPage /></Page>} />
        <Route path="/market" element={<Page><MarketPage /></Page>} />
        <Route path="/collection" element={<Page><CollectionPage /></Page>} />
        <Route path="/inventory" element={<Page><InventoryPage /></Page>} />
        <Route path="/catalog" element={<Page><EncyclopediaPage /></Page>} />
        <Route path="/catalog/:category" element={<Page><EncyclopediaPage /></Page>} />
        <Route path="/universe/:slug" element={<Page><WorkDetailPage /></Page>} />
        <Route path="/character/:slug" element={<Page><CharacterDetailPage /></Page>} />
        <Route path="/card/:id" element={<Page label="Chargement de la carte"><CardDetailPage /></Page>} />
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
        <Route path="/" element={<Page><DashboardPage /></Page>} />
        <Route path="/shop" element={<Page><ShopPage /></Page>} />
        <Route path="/boosters" element={<Page><ShopPage /></Page>} />
        <Route path="/open/:slug" element={<Page label="Préparation du sceau"><BoosterPage /></Page>} />
        <Route path="/catalog" element={<Page><EncyclopediaPage /></Page>} />
        <Route path="/catalog/:category" element={<Page><EncyclopediaPage /></Page>} />
        <Route path="/universe/:slug" element={<Page><WorkDetailPage /></Page>} />
        <Route path="/character/:slug" element={<Page><CharacterDetailPage /></Page>} />
        <Route path="/card/:id" element={<Page label="Chargement de la carte"><CardDetailPage /></Page>} />
        <Route path="/collection" element={<Page><CollectionPage /></Page>} />
        <Route path="/inventory" element={<Page><InventoryPage /></Page>} />
        <Route path="/market" element={<Page><MarketPage /></Page>} />
        <Route path="/profile" element={<Page><ProfilePage /></Page>} />
        <Route path="/u/:username" element={<Page><ProfilePage /></Page>} />
        <Route path="/leaderboards" element={<Page><LeaderboardsPage /></Page>} />
        <Route path="/missions" element={<Page><MissionsPage /></Page>} />
        <Route path="/achievements" element={<Page><AchievementsPage /></Page>} />
        <Route path="/rebirth" element={<Page><RebirthPage /></Page>} />
        <Route path="/events" element={<Page><EventsPage /></Page>} />
        <Route path="/events/:slug" element={<Page><EventDetailPage /></Page>} />
        <Route path="/settings" element={<Page><SettingsPage /></Page>} />
        <Route path="/admin" element={<Page><AdminPage /></Page>} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

function GlobalCinematics() {
  const { introOpen, closeIntro } = useApp();
  return <IntroCinematic open={introOpen} onDone={closeIntro} />;
}

export default function App() {
  return (
    <Router>
      <AppProvider>
        <ThemeSync />
        <ScrollToTop />
        {STATIC_DEMO ? <StaticRoutes /> : <ServerRoutes />}
        <Toasts />
        <GlobalCinematics />
      </AppProvider>
    </Router>
  );
}
