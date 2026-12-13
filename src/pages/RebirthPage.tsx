import { useState } from 'react';
import { api, useApi, useDocumentTitle } from '../lib/api';
import { useApp } from '../store';
import { ErrorBox, Icon, Loading, Modal, Stat } from '../components/ui';

interface RebirthPlan {
  mode: 'duplicates' | 'total';
  copies: number;
  cards: number;
  coins: number;
  protectedCount: number;
  remaining: number;
}

interface RebirthPreview {
  duplicates: RebirthPlan;
  total: RebirthPlan;
  totalBelowLegendary: number;
}

export default function RebirthPage() {
  useDocumentTitle('Rebirth');
  const { data, loading, error, reload } = useApi<RebirthPreview>('/rebirth/preview');
  const { refresh, toast, play } = useApp();
  const [busy, setBusy] = useState<'duplicates' | 'total' | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const duplicates = data?.duplicates;
  const total = data?.total;

  async function apply(mode: 'duplicates' | 'total') {
    setBusy(mode);
    setActionError(null);
    try {
      const result = await api.post<{ copies: number; coins: number }>('/rebirth/apply', {
        mode,
        ...(mode === 'total' ? { confirm: confirmation } : {}),
      });
      toast(`Rebirth : ${result.copies} cartes dissoutes · +${result.coins.toLocaleString('fr-FR')} coins`, 'gold');
      play('coin');
      setConfirmOpen(false);
      setConfirmation('');
      await refresh();
      reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Le Rebirth a échoué.');
      play('error');
    } finally {
      setBusy(null);
    }
  }

  function askDuplicates() {
    if (!duplicates?.copies) return;
    if (window.confirm(
      `Dissoudre ${duplicates.copies} doublons pour ◈ ${duplicates.coins.toLocaleString('fr-FR')} ?\n\nLes cartes Légendaire+, les favoris et les cartes en vente sont conservés.`,
    )) {
      void apply('duplicates');
    }
  }

  return (
    <div>
      <div className="page-head">
        <div className="eyebrow">Renaissance du coffre</div>
        <h1 className="page-title">Le <em>Rebirth</em></h1>
        <p className="page-sub">
          Le coffre renaît, les reliques restent. Le Rebirth dissout les cartes sous Légendaire
          et rend des coins pour chaque exemplaire.
        </p>
      </div>

      {loading && <Loading label="Analyse du coffre" />}
      {error && <ErrorBox message={error} onRetry={reload} />}

      {!loading && !error && data && (
        <>
          <div className="stat-grid" style={{ marginBottom: 22 }}>
            <Stat label="Cartes sous Légendaire" value={data.totalBelowLegendary} sub="Candidates au Rebirth" />
            <Stat label="Légendaire+" value="Protégées" gold sub="Jamais dissoutes" />
            <Stat label="Favoris & ventes" value={duplicates?.protectedCount ?? 0} sub="Toujours conservés" />
            <Stat
              label="Gain des doublons"
              value={`◈ ${(duplicates?.coins ?? 0).toLocaleString('fr-FR')}`}
              sub={`${duplicates?.copies ?? 0} exemplaires en trop`}
            />
          </div>

          <div className="notice" style={{ marginBottom: 20 }}>
            <Icon name="sparkle" size={16} style={{ flex: 'none', marginTop: 1 }} />
            <div>
              <b>Règle du Rebirth :</b> les cartes Légendaire, Mythic, Ancient, Divine et Secret restent toujours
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
              <h3 className="display" style={{ fontSize: 24 }}>Rebirth des doublons</h3>
              <p className="muted small" style={{ marginTop: 6, minHeight: 44 }}>
                Garde une copie de chaque carte sous Légendaire. Les copies en trop renaissent en coins.
              </p>
              <div className="kv"><span className="k">Doublons à dissoudre</span><span className="v">{duplicates?.copies ?? 0}</span></div>
              <div className="kv"><span className="k">Cartes concernées</span><span className="v">{duplicates?.cards ?? 0}</span></div>
              <div className="kv"><span className="k">Coins gagnés</span><span className="v gold">◈ {(duplicates?.coins ?? 0).toLocaleString('fr-FR')}</span></div>
              <div className="kv"><span className="k">Exemplaires restants</span><span className="v">{duplicates?.remaining ?? 0}</span></div>
              <button
                className="btn btn-gold btn-block"
                style={{ marginTop: 14 }}
                onClick={askDuplicates}
                disabled={busy !== null || !duplicates?.copies}
              >
                {busy === 'duplicates' ? <span className="spinner" /> : <Icon name="refresh" size={15} />}
                Lancer le Rebirth des doublons
              </button>
            </article>

            <article className="panel panel-pad panel-corner" style={{ borderColor: 'rgba(255,93,93,.32)' }}>
              <div className="row-between" style={{ gap: 8, marginBottom: 8 }}>
                <span className="eyebrow">Mode total</span>
                <span className="tag" style={{ color: '#ff8f8f', borderColor: 'rgba(255,93,93,.4)' }}>Destructif</span>
              </div>
              <h3 className="display" style={{ fontSize: 24 }}>Rebirth total</h3>
              <p className="muted small" style={{ marginTop: 6, minHeight: 44 }}>
                Dissout <b>toutes</b> les cartes sous Légendaire, y compris la dernière copie. Seuls les
                Légendaire+ restent dans le coffre.
              </p>
              <div className="kv"><span className="k">Cartes à dissoudre</span><span className="v">{total?.copies ?? 0}</span></div>
              <div className="kv"><span className="k">Cartes concernées</span><span className="v">{total?.cards ?? 0}</span></div>
              <div className="kv"><span className="k">Coins gagnés</span><span className="v gold">◈ {(total?.coins ?? 0).toLocaleString('fr-FR')}</span></div>
              <div className="kv"><span className="k">Légendaire+ restantes</span><span className="v">Protégées</span></div>
              <button
                className="btn btn-danger btn-block"
                style={{ marginTop: 14 }}
                onClick={() => { setConfirmation(''); setActionError(null); setConfirmOpen(true); }}
                disabled={busy !== null || !total?.copies}
              >
                {busy === 'total' ? <span className="spinner" /> : <Icon name="trash" size={15} />}
                Lancer le Rebirth total
              </button>
            </article>
          </div>

          <p className="tiny dim" style={{ marginTop: 16 }}>
            Les coins sont calculés sur la valeur de chaque carte : 35 % pour les doublons, 50 % pour le Rebirth total.
            Aucune carte Légendaire+ n’est dissoute, même si elle est en double.
          </p>
        </>
      )}

      <Modal
        open={confirmOpen}
        onClose={() => { if (busy === null) setConfirmOpen(false); }}
        title="Confirmer le Rebirth total"
      >
        <div className="stack">
          <div className="glass" style={{ padding: 12, fontSize: 13, borderColor: 'rgba(255,93,93,.35)' }}>
            <b style={{ color: '#ff8f8f' }}>{total?.copies ?? 0} cartes</b> sous Légendaire seront dissoutes,
            dont les dernières copies. Seuls les Légendaire+ restent.
          </div>
          <div className="field">
            <label className="label" htmlFor="rebirth-confirm">Écris REBIRTH pour confirmer</label>
            <input
              id="rebirth-confirm"
              className="input mono"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value.toUpperCase())}
              placeholder="REBIRTH"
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
              onClick={() => void apply('total')}
              disabled={confirmation !== 'REBIRTH' || busy !== null}
            >
              {busy === 'total' ? <span className="spinner" /> : <Icon name="trash" size={15} />}
              Dissoudre {total?.copies ?? 0} cartes
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
