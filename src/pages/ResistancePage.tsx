import { useState } from 'react';
import { api, useApi, useDocumentTitle } from '../lib/api';
import { useApp } from '../store';
import { ErrorBox, Icon, Loading, Modal, Stat } from '../components/ui';

interface PurgePlan {
  mode: 'duplicates' | 'purge';
  copies: number;
  cards: number;
  coins: number;
  protectedCount: number;
  remaining: number;
}

interface ResistancePreview {
  duplicates: PurgePlan;
  purge: PurgePlan;
  totalBelowLegendary: number;
}

export default function ResistancePage() {
  useDocumentTitle('Résistance');
  const { data, loading, error, reload } = useApi<ResistancePreview>('/resistance/preview');
  const { refresh, toast, play } = useApp();
  const [busy, setBusy] = useState<'duplicates' | 'purge' | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const duplicates = data?.duplicates;
  const purge = data?.purge;

  async function apply(mode: 'duplicates' | 'purge') {
    setBusy(mode);
    setActionError(null);
    try {
      const result = await api.post<{ copies: number; coins: number }>('/resistance/apply', {
        mode,
        ...(mode === 'purge' ? { confirm: confirmation } : {}),
      });
      toast(`Résistance : ${result.copies} cartes défaussées · +${result.coins.toLocaleString('fr-FR')} coins`, 'gold');
      play('coin');
      setConfirmOpen(false);
      setConfirmation('');
      await refresh();
      reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'La Résistance a échoué.');
      play('error');
    } finally {
      setBusy(null);
    }
  }

  function askDuplicates() {
    if (!duplicates?.copies) return;
    if (window.confirm(
      `Défausser ${duplicates.copies} doublons pour ◈ ${duplicates.coins.toLocaleString('fr-FR')} ?\n\nLes cartes Légendaire+, les favoris et les cartes en vente sont conservés.`,
    )) {
      void apply('duplicates');
    }
  }

  return (
    <div>
      <div className="page-head">
        <div className="eyebrow">Tri du coffre</div>
        <h1 className="page-title">La <em>Résistance</em></h1>
        <p className="page-sub">
          Le coffre se vide, les reliques restent. La Résistance défausse les cartes sous Légendaire
          et convertit chaque exemplaire en coins.
        </p>
      </div>

      {loading && <Loading label="Analyse du coffre" />}
      {error && <ErrorBox message={error} onRetry={reload} />}

      {!loading && !error && data && (
        <>
          <div className="stat-grid" style={{ marginBottom: 22 }}>
            <Stat label="Cartes sous Légendaire" value={data.totalBelowLegendary} sub="Candidates à la défausse" />
            <Stat label="Légendaire+" value="Protégées" gold sub="Jamais défaussées" />
            <Stat label="Favoris & ventes" value={duplicates?.protectedCount ?? 0} sub="Toujours conservés" />
            <Stat
              label="Gain des doublons"
              value={`◈ ${(duplicates?.coins ?? 0).toLocaleString('fr-FR')}`}
              sub={`${duplicates?.copies ?? 0} exemplaires en trop`}
            />
          </div>

          <div className="notice" style={{ marginBottom: 20 }}>
            <Icon name="shield" size={16} style={{ flex: 'none', marginTop: 1 }} />
            <div>
              <b>Règle de la Résistance :</b> les cartes Légendaire, Mythic, Ancient, Divine et Secret restent toujours
              dans ton coffre. Les favoris et les cartes en vente sont aussi protégés.
            </div>
          </div>

          {actionError && <div style={{ marginBottom: 14 }}><ErrorBox message={actionError} /></div>}

          <div className="grid-2">
            <article className="panel panel-pad panel-corner">
              <div className="row-between" style={{ gap: 8, marginBottom: 8 }}>
                <span className="eyebrow">Mode doux</span>
                <span className="tag" style={{ color: 'var(--green)', borderColor: 'rgba(95,211,155,.35)' }}>Sans risque</span>
              </div>
              <h3 className="display" style={{ fontSize: 24 }}>Défausser les doublons</h3>
              <p className="muted small" style={{ marginTop: 6, minHeight: 44 }}>
                Garde une copie de chaque carte sous Légendaire. Les copies en trop partent et rapportent des coins.
              </p>
              <div className="kv"><span className="k">Doublons à défausser</span><span className="v">{duplicates?.copies ?? 0}</span></div>
              <div className="kv"><span className="k">Cartes concernées</span><span className="v">{duplicates?.cards ?? 0}</span></div>
              <div className="kv"><span className="k">Coins gagnés</span><span className="v gold">◈ {(duplicates?.coins ?? 0).toLocaleString('fr-FR')}</span></div>
              <div className="kv"><span className="k">Exemplaires restants</span><span className="v">{duplicates?.remaining ?? 0}</span></div>
              <button
                className="btn btn-gold btn-block"
                style={{ marginTop: 14 }}
                onClick={askDuplicates}
                disabled={busy !== null || !duplicates?.copies}
              >
                {busy === 'duplicates' ? <span className="spinner" /> : <Icon name="cards" size={15} />}
                Défausser les doublons
              </button>
            </article>

            <article className="panel panel-pad panel-corner" style={{ borderColor: 'rgba(255,93,93,.32)' }}>
              <div className="row-between" style={{ gap: 8, marginBottom: 8 }}>
                <span className="eyebrow">Mode total</span>
                <span className="tag" style={{ color: '#ff8f8f', borderColor: 'rgba(255,93,93,.4)' }}>Destructif</span>
              </div>
              <h3 className="display" style={{ fontSize: 24 }}>Résistance totale</h3>
              <p className="muted small" style={{ marginTop: 6, minHeight: 44 }}>
                Défausse <b>toutes</b> les cartes sous Légendaire, y compris la dernière copie. Seuls les
                Légendaire+ restent dans le coffre.
              </p>
              <div className="kv"><span className="k">Cartes à défausser</span><span className="v">{purge?.copies ?? 0}</span></div>
              <div className="kv"><span className="k">Cartes concernées</span><span className="v">{purge?.cards ?? 0}</span></div>
              <div className="kv"><span className="k">Coins gagnés</span><span className="v gold">◈ {(purge?.coins ?? 0).toLocaleString('fr-FR')}</span></div>
              <div className="kv"><span className="k">Légendaire+ restantes</span><span className="v">Protégées</span></div>
              <button
                className="btn btn-danger btn-block"
                style={{ marginTop: 14 }}
                onClick={() => { setConfirmation(''); setActionError(null); setConfirmOpen(true); }}
                disabled={busy !== null || !purge?.copies}
              >
                {busy === 'purge' ? <span className="spinner" /> : <Icon name="trash" size={15} />}
                Lancer la Résistance totale
              </button>
            </article>
          </div>

          <p className="tiny dim" style={{ marginTop: 16 }}>
            Les coins sont calculés sur la valeur de chaque carte : 35 % pour les doublons, 50 % pour la purge totale.
            Aucune carte Légendaire+ n’est supprimée, même si elle est en double.
          </p>
        </>
      )}

      <Modal
        open={confirmOpen}
        onClose={() => { if (busy === null) setConfirmOpen(false); }}
        title="Confirmer la Résistance totale"
      >
        <div className="stack">
          <div className="glass" style={{ padding: 12, fontSize: 13, borderColor: 'rgba(255,93,93,.35)' }}>
            <b style={{ color: '#ff8f8f' }}>{purge?.copies ?? 0} cartes</b> sous Légendaire seront supprimées,
            dont les dernières copies. Seuls les Légendaire+ restent.
          </div>
          <div className="field">
            <label className="label" htmlFor="resistance-confirm">Écris RESISTANCE pour confirmer</label>
            <input
              id="resistance-confirm"
              className="input mono"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value.toUpperCase())}
              placeholder="RESISTANCE"
              autoFocus
            />
          </div>
          {actionError && <div className="form-error">{actionError}</div>}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-ghost grow" onClick={() => setConfirmOpen(false)} disabled={busy !== null}>
              Annuler
            </button>
            <button
              className="btn btn-danger grow"
              onClick={() => void apply('purge')}
              disabled={confirmation !== 'RESISTANCE' || busy !== null}
            >
              {busy === 'purge' ? <span className="spinner" /> : <Icon name="trash" size={15} />}
              Défausser {purge?.copies ?? 0} cartes
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
