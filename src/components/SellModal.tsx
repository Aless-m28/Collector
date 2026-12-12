import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useApp } from '../store';
import { Icon, Modal } from './ui';

export function SellModal({ open, onClose, userCardId, cardName, defaultPrice, onDone }: {
  open: boolean;
  onClose: () => void;
  userCardId: number | null;
  cardName: string;
  defaultPrice: number;
  onDone: () => void;
}) {
  const { toast, play } = useApp();
  const [kind, setKind] = useState<'fixed' | 'auction'>('fixed');
  const [price, setPrice] = useState(defaultPrice);
  const [hours, setHours] = useState(24);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setKind('fixed');
      setPrice(Math.max(5, Math.round(defaultPrice / 5) * 5 || 10));
      setHours(24);
      setError(null);
    }
  }, [open, defaultPrice]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!userCardId) return;
    setBusy(true);
    setError(null);
    try {
      await api.post('/market/list', {
        userCardId,
        kind,
        price: Math.max(1, Math.round(price)),
        ...(kind === 'auction' ? { hours } : {}),
      });
      toast(`${cardName} est ${kind === 'auction' ? 'aux enchères' : 'en vente'} pour ${Math.round(price).toLocaleString('fr-FR')} coins.`, 'gold');
      play('coin');
      onDone();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise en vente impossible');
    } finally {
      setBusy(false);
    }
  }

  const fee = Math.round(Math.max(1, price) * 0.05);

  return (
    <Modal open={open} onClose={onClose} title="Mettre en vente">
      <form className="stack" onSubmit={submit}>
        <div className="glass" style={{ padding: 12, fontSize: 12 }}>
          <span className="dim">Carte : </span><span className="strong">{cardName}</span>
          {userCardId && <span className="dim tiny mono" style={{ marginLeft: 8 }}>#{userCardId}</span>}
        </div>
        <div className="field">
          <span className="label">Type de vente</span>
          <div className="segmented" style={{ width: '100%' }}>
            <button type="button" style={{ flex: 1 }} className={kind === 'fixed' ? 'active' : ''} onClick={() => setKind('fixed')}>Prix fixe</button>
            <button type="button" style={{ flex: 1 }} className={kind === 'auction' ? 'active' : ''} onClick={() => setKind('auction')}>Enchère</button>
          </div>
        </div>
        <div className="field">
          <label className="label" htmlFor="sell-price">{kind === 'fixed' ? 'Prix demandé (coins)' : 'Prix de départ (coins)'}</label>
          <input id="sell-price" className="input mono" type="number" min={1} max={100000000} value={price} onChange={(event) => setPrice(Number(event.target.value))} required />
          <span className="form-hint">Valeur indicative de la carte : ◈ {defaultPrice.toLocaleString('fr-FR')}. Frais de vente : 5 % ({fee.toLocaleString('fr-FR')} coins).</span>
        </div>
        {kind === 'auction' && (
          <div className="field">
            <label className="label" htmlFor="sell-hours">Durée de l’enchère</label>
            <select id="sell-hours" className="select" value={hours} onChange={(event) => setHours(Number(event.target.value))}>
              <option value={6}>6 heures</option>
              <option value={12}>12 heures</option>
              <option value={24}>24 heures</option>
              <option value={48}>48 heures</option>
              <option value={72}>72 heures</option>
            </select>
            <span className="form-hint">Incrément minimum des enchères : 5 % du prix de départ. Tu ne peux pas annuler une enchère qui a reçu une offre.</span>
          </div>
        )}
        {error && <div className="form-error">{error}</div>}
        <button className="btn btn-gold" type="submit" disabled={busy || !userCardId}>
          {busy ? <span className="spinner" /> : <Icon name="market" size={15} />} Publier l’annonce
        </button>
      </form>
    </Modal>
  );
}
