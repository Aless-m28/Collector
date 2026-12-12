import React, { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

interface BoundaryState {
  error: Error | null;
}

class ErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[collector] render error', error, info);
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#050507', color: '#efede6', fontFamily: 'system-ui, sans-serif', padding: 24 }}>
        <div style={{ maxWidth: 520, textAlign: 'center' }}>
          <div style={{ fontFamily: 'Georgia, serif', fontSize: 30, letterSpacing: '0.3em', color: '#f4dea0' }}>COLLECTOR</div>
          <h1 style={{ fontSize: 22, fontWeight: 500, marginTop: 24 }}>Le multivers n'a pas pu s'ouvrir</h1>
          <p style={{ color: '#a09daa', lineHeight: 1.7 }}>
            Une erreur d'affichage a interrompu la page. Recharge pour réessayer. Si le problème continue, vide le cache du navigateur.
          </p>
          <pre style={{ whiteSpace: 'pre-wrap', color: '#6f6c7c', fontSize: 12, marginTop: 18 }}>{this.state.error.message}</pre>
          <button
            onClick={() => window.location.reload()}
            style={{ marginTop: 18, border: '1px solid #d4af37', background: '#d4af37', color: '#0a0a0c', borderRadius: 10, padding: '12px 20px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
          >
            Recharger la page
          </button>
          <div style={{ marginTop: 14, fontSize: 13 }}>
            <a href="/auth" style={{ color: '#d4af37' }}>Revenir à la connexion</a>
          </div>
        </div>
      </div>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
