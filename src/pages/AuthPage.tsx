import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../store';
import { api, useApi, useDocumentTitle } from '../lib/api';
import { Crest, Icon } from '../components/ui';

export default function AuthPage() {
  const { user, setUser, toast } = useApp();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: summary } = useApi<any>('/catalog/summary');
  useDocumentTitle('Connexion');

  useEffect(() => {
    if (user) navigate('/', { replace: true });
  }, [user, navigate]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const response = mode === 'login'
        ? await api.post('/auth/login', { login: identifier, password })
        : await api.post('/auth/register', { username, email, password });
      setUser(response.user);
      toast(mode === 'login' ? 'Connexion établie. Bienvenue dans le multivers.' : 'Compte créé. Ta dotation de bienvenue est créditée.', 'gold');
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connexion impossible');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth-visual">
        <div className="bg" />
        <Link to="/" className="brand" style={{ padding: 0 }}>
          <Crest size={40} />
          <div>
            <div className="brand-name">COLLECTOR</div>
            <div className="brand-sub">Ultimate Multiverse Collection</div>
          </div>
        </Link>
        <div className="auth-copy">
          <div className="eyebrow">Anime · Manga · Jeux vidéo</div>
          <h1>Possède les <em>mondes</em> qui t'ont construit.</h1>
          <p>
            Des centaines de personnages, des milliers de cartes, des illustrations originales uniques.
            Ouvre des sceaux, complète les univers, impose ta collection sur le marché.
          </p>
          <div className="auth-quotes">
            <div><b>{summary?.counts?.works?.toLocaleString('fr-FR') ?? '—'}</b><span>Univers</span></div>
            <div><b>{summary?.counts?.characters?.toLocaleString('fr-FR') ?? '—'}</b><span>Personnages</span></div>
            <div><b>{summary?.counts?.cards?.toLocaleString('fr-FR') ?? '—'}</b><span>Cartes</span></div>
          </div>
        </div>
        <div className="row small" style={{ color: 'var(--dim)', gap: 16 }}>
          <span className="row" style={{ gap: 6 }}><Icon name="shield" size={14} /> Transactions serveur</span>
          <span className="row" style={{ gap: 6 }}><Icon name="sparkle" size={14} /> Illustration générative</span>
        </div>
      </div>

      <div className="auth-panel">
        <div className="auth-card">
          <div className="eyebrow">Accès collectionneur</div>
          <h2 style={{ marginTop: 10 }}>{mode === 'login' ? 'Reprends ta collection' : 'Rejoins le multivers'}</h2>
          <p className="muted small" style={{ marginTop: 6 }}>
            {mode === 'login' ? 'Ton inventaire, tes achats et ta progression sont conservés.' : 'Un compte, une collection permanente. 1 200 coins et 30 gems offerts.'}
          </p>

          <div className="auth-tabs">
            <button className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(null); }}>Connexion</button>
            <button className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setError(null); }}>Inscription</button>
          </div>

          <form className="stack" onSubmit={submit}>
            {mode === 'login' ? (
              <div className="field">
                <label className="label" htmlFor="identifier">Pseudonyme ou e-mail</label>
                <input id="identifier" className="input" autoComplete="username" value={identifier} onChange={(event) => setIdentifier(event.target.value)} placeholder="ton pseudo" required />
              </div>
            ) : (
              <>
                <div className="field">
                  <label className="label" htmlFor="username">Pseudonyme</label>
                  <input id="username" className="input" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="3 à 24 caractères" minLength={3} maxLength={24} required />
                </div>
                <div className="field">
                  <label className="label" htmlFor="email">E-mail</label>
                  <input id="email" className="input" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="toi@exemple.com" required />
                </div>
              </>
            )}
            <div className="field">
              <label className="label" htmlFor="password">Mot de passe</label>
              <input id="password" className="input" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="8 caractères minimum" minLength={8} required />
            </div>
            {error && <div className="form-error">{error}</div>}
            <button className="btn btn-gold btn-lg btn-block" disabled={busy} type="submit">
              {busy ? <span className="spinner" /> : <Icon name="sparkle" size={16} />}
              {mode === 'login' ? 'Entrer dans la collection' : 'Créer mon compte'}
            </button>
          </form>

          <div className="auth-demo">
            <div className="strong" style={{ color: 'var(--muted)', marginBottom: 4 }}>Compte de démonstration</div>
            <div><code>aether@collector.gg</code> · mot de passe <code>Collector#2026</code></div>
            <div style={{ marginTop: 4 }}>Collection fournie, marché actif, classements réels.</div>
          </div>

          <p className="tiny dim" style={{ marginTop: 18, lineHeight: 1.6 }}>
            Les cartes, monnaies et probabilités sont gérées côté serveur. Aucune valeur monétaire réelle.
            Les illustrations sont générées originalement par le moteur de COLLECTOR.
          </p>
        </div>
      </div>
    </div>
  );
}
