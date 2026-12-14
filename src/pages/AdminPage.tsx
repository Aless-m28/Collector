import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AdminStats, Card, GameEvent, MarketSale, Palette, Rarity, Variant, CharacterRole, WorkKind } from '@shared/types';
import { RARITIES, RARITY, ROLE_LABEL, VARIANTS, VARIANT, formatDate } from '@shared/config';
import { api, useApi, useDebounced, useDocumentTitle } from '../lib/api';
import { useApp } from '../store';
import { Avatar, Empty, ErrorBox, Icon, Loading, Modal, Stat, Tabs } from '../components/ui';

/* ------------------------------------------------------------------ */
/* Local API shapes                                                    */
/* ------------------------------------------------------------------ */

interface AdminStatsData extends AdminStats {
  proceduralCoverage: number;
}

interface AdminWork {
  id: number;
  slug: string;
  name: string;
  kind: WorkKind;
  description: string;
  year: number | null;
  genre: string | null;
  popularity: number;
  glyph: string;
  imageUrl: string | null;
  palette: Palette;
  cardCount: number;
  characterCount: number;
}

interface AdminCharacter {
  id: number;
  slug: string;
  name: string;
  role: CharacterRole;
  description: string;
  popularity: number;
  workId: number;
  workName: string;
  glyph: string;
  imageUrl: string | null;
  cardCount: number;
}

interface AdminBooster {
  id: number;
  slug: string;
  name: string;
  category: string;
  priceCoins: number;
  priceGems: number;
  cardsPerPack: number;
  odds: Record<string, number>;
  active: boolean;
  art: string;
  packCount: number;
}

interface AdminUserRow {
  id: number;
  username: string;
  email: string;
  coins: number;
  gems: number;
  xp: number;
  level: number;
  isAdmin: boolean;
  banned: boolean;
  createdAt: string;
}

interface AdminTransaction {
  id: number;
  kind: string;
  price: number;
  fee: number;
  createdAt: string;
  buyer: string;
  seller: string;
  cardName: string;
  rarity: Rarity | null;
  variant: Variant | null;
}

interface ImageTarget {
  id: number;
  name: string;
  kind: string;
}

/* ------------------------------------------------------------------ */
/* Form state                                                          */
/* ------------------------------------------------------------------ */

type WorkForm = {
  mode: 'create' | 'edit';
  id?: number;
  name: string;
  kind: WorkKind;
  description: string;
  year: string;
  genre: string;
  franchise: string;
  popularity: number;
  glyph: string;
  palette: [string, string, string];
  imageUrl: string;
};

type CharacterForm = {
  mode: 'create' | 'edit';
  id?: number;
  workId: number;
  name: string;
  role: CharacterRole;
  description: string;
  popularity: number;
  forms: string;
  imageUrl: string;
};

type CardForm = {
  mode: 'create' | 'edit';
  id?: number;
  workId: number;
  characterId: string;
  name: string;
  description: string;
  rarity: Rarity;
  variant: Variant;
  edition: string;
  value: number;
  serialMax: string;
  imageUrl: string;
};

type UserForm = {
  mode: 'create' | 'edit';
  id?: number;
  username: string;
  email: string;
  password: string;
  title: string;
  coinsDelta: number;
  gemsDelta: number;
  banned: boolean;
  coins: number;
  gems: number;
};

type EventForm = {
  name: string;
  description: string;
  days: number;
  banner: string;
  theme: string;
  rewardTitle: string;
};

type BoosterDraft = {
  priceCoins: number;
  priceGems: number;
  active: boolean;
  odds: Record<string, number>;
};

const EMPTY_WORK_FORM: WorkForm = {
  mode: 'create',
  name: '',
  kind: 'anime',
  description: '',
  year: '',
  genre: '',
  franchise: '',
  popularity: 60,
  glyph: '',
  palette: ['#d4af37', '#7c5cff', '#3aa0ff'],
  imageUrl: '',
};

const EMPTY_EVENT_FORM: EventForm = {
  name: '',
  description: '',
  days: 7,
  banner: 'eclipse',
  theme: '#7c5cff',
  rewardTitle: 'Élu du Multivers',
};

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function AdminPage() {
  useDocumentTitle('Administration');
  const { user, toast, refresh, play } = useApp();

  const [tab, setTab] = useState('overview');
  const [catalogueTab, setCatalogueTab] = useState<'works' | 'characters' | 'cards'>('works');
  const [nonce, setNonce] = useState(0);
  const [pending, setPending] = useState<string | null>(null);

  const [workQuery, setWorkQuery] = useState('');
  const [characterQuery, setCharacterQuery] = useState('');
  const [cardQuery, setCardQuery] = useState('');
  const [accountQuery, setAccountQuery] = useState('');
  const debouncedCharacters = useDebounced(characterQuery);
  const debouncedCards = useDebounced(cardQuery);
  const debouncedAccounts = useDebounced(accountQuery);

  const bump = () => setNonce((value) => value + 1);
  const isAdmin = Boolean(user?.isAdmin);

  const stats = useApi<AdminStatsData>(isAdmin ? '/admin/stats' : null, [nonce]);
  const works = useApi<AdminWork[]>(isAdmin && tab === 'catalogue' ? '/admin/works' : null, [nonce]);
  const characters = useApi<AdminCharacter[]>(
    isAdmin && tab === 'catalogue' && (catalogueTab === 'characters' || catalogueTab === 'cards')
      ? `/admin/characters?q=${encodeURIComponent(debouncedCharacters)}`
      : null,
    [nonce, debouncedCharacters],
  );
  const cards = useApi<Card[]>(
    isAdmin && tab === 'catalogue' && catalogueTab === 'cards'
      ? `/admin/cards?q=${encodeURIComponent(debouncedCards)}`
      : null,
    [nonce, debouncedCards],
  );
  const boosters = useApi<AdminBooster[]>(isAdmin && tab === 'boosters' ? '/admin/boosters' : null, [nonce]);
  const events = useApi<GameEvent[]>(isAdmin && tab === 'events' ? '/events' : null, [nonce]);
  const accounts = useApi<AdminUserRow[]>(
    isAdmin && tab === 'accounts' ? `/admin/users?q=${encodeURIComponent(debouncedAccounts)}` : null,
    [nonce, debouncedAccounts],
  );
  const transactions = useApi<AdminTransaction[]>(isAdmin && tab === 'transactions' ? '/admin/transactions' : null, [nonce]);

  /* ---------------- modal / draft state ---------------- */
  const [workForm, setWorkForm] = useState<WorkForm | null>(null);
  const [characterForm, setCharacterForm] = useState<CharacterForm | null>(null);
  const [cardForm, setCardForm] = useState<CardForm | null>(null);
  const [userForm, setUserForm] = useState<UserForm | null>(null);
  const [eventForm, setEventForm] = useState<EventForm | null>(null);
  const [announceDraft, setAnnounceDraft] = useState('');
  const [announceConfirm, setAnnounceConfirm] = useState(false);

  const [boosterDrafts, setBoosterDrafts] = useState<Record<number, BoosterDraft>>({});
  const [imageDrafts, setImageDrafts] = useState<Record<string, string>>({});
  const [imageStatus, setImageStatus] = useState<Record<string, string>>({});
  const [imageFilter, setImageFilter] = useState<'all' | 'character' | 'card' | 'work'>('all');

  useEffect(() => {
    if (!boosters.data) return;
    const drafts: Record<number, BoosterDraft> = {};
    for (const booster of boosters.data) {
      drafts[booster.id] = {
        priceCoins: booster.priceCoins,
        priceGems: booster.priceGems,
        active: booster.active,
        odds: { ...booster.odds },
      };
    }
    setBoosterDrafts(drafts);
  }, [boosters.data]);

  const filteredWorks = useMemo(() => {
    const query = workQuery.trim().toLowerCase();
    if (!works.data) return [];
    if (!query) return works.data;
    return works.data.filter((work) => work.name.toLowerCase().includes(query) || work.slug.includes(query));
  }, [works.data, workQuery]);

  const filteredImages = useMemo(() => {
    const list = stats.data?.missingImages ?? [];
    return imageFilter === 'all' ? list : list.filter((image) => image.kind === imageFilter);
  }, [stats.data, imageFilter]);

  /* ---------------- helpers ---------------- */
  async function perform<T>(key: string, action: () => Promise<T>, successMessage: string): Promise<T | null> {
    setPending(key);
    try {
      const result = await action();
      toast(successMessage, 'gold');
      play('success');
      bump();
      return result;
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Action impossible', 'error');
      play('error');
      return null;
    } finally {
      setPending(null);
    }
  }

  const numberOr = (value: string, fallback = 0) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  };

  /* ---------------- work actions ---------------- */
  function openCreateWork() {
    setWorkForm({ ...EMPTY_WORK_FORM });
  }

  function openEditWork(work: AdminWork) {
    setWorkForm({
      mode: 'edit',
      id: work.id,
      name: work.name,
      kind: work.kind,
      description: work.description,
      year: work.year ? String(work.year) : '',
      genre: work.genre ?? '',
      franchise: '',
      popularity: work.popularity,
      glyph: work.glyph,
      palette: [work.palette.primary, work.palette.secondary, work.palette.accent],
      imageUrl: work.imageUrl ?? '',
    });
  }

  async function submitWork() {
    if (!workForm) return;
    const form = workForm;
    const yearValue = form.year.trim() ? numberOr(form.year) : undefined;
    const palette = form.palette;
    if (form.mode === 'create') {
      const result = await perform('work-submit', () => api.post<{ id: number }>('/admin/works', {
        name: form.name.trim(),
        kind: form.kind,
        description: form.description.trim(),
        year: yearValue,
        genre: form.genre.trim() || undefined,
        franchise: form.franchise.trim() || undefined,
        popularity: form.popularity,
        glyph: form.glyph.trim() || undefined,
        palette,
        imageUrl: form.imageUrl.trim() || undefined,
      }), 'Univers créé. Trois cartes d’emblème ont été générées.');
      if (result) setWorkForm(null);
    } else if (form.id) {
      const result = await perform('work-submit', () => api.patch(`/admin/works/${form.id}`, {
        name: form.name.trim(),
        description: form.description.trim(),
        genre: form.genre.trim(),
        popularity: form.popularity,
        glyph: form.glyph.trim(),
        palette,
        imageUrl: form.imageUrl.trim() || null,
      }), 'Univers mis à jour.');
      if (result) setWorkForm(null);
    }
  }

  /* ---------------- character actions ---------------- */
  function openCreateCharacter() {
    const firstWork = works.data?.[0];
    if (!firstWork) {
      toast('Crée d’abord un univers.', 'error');
      return;
    }
    setCharacterForm({
      mode: 'create',
      workId: firstWork.id,
      name: '',
      role: 'main',
      description: '',
      popularity: 60,
      forms: '',
      imageUrl: '',
    });
  }

  function openEditCharacter(character: AdminCharacter) {
    setCharacterForm({
      mode: 'edit',
      id: character.id,
      workId: character.workId,
      name: character.name,
      role: character.role,
      description: character.description,
      popularity: character.popularity,
      forms: '',
      imageUrl: character.imageUrl ?? '',
    });
  }

  async function submitCharacter() {
    if (!characterForm) return;
    const form = characterForm;
    if (!form.name.trim()) {
      toast('Le nom du personnage est requis.', 'error');
      return;
    }
    if (form.mode === 'create') {
      const result = await perform('character-submit', () => api.post<{ id: number }>('/admin/characters', {
        workId: form.workId,
        name: form.name.trim(),
        role: form.role,
        description: form.description.trim(),
        popularity: form.popularity,
        forms: form.forms.split(',').map((item) => item.trim()).filter(Boolean),
        imageUrl: form.imageUrl.trim() || undefined,
      }), 'Personnage créé avec ses cartes.');
      if (result) setCharacterForm(null);
    } else if (form.id) {
      const result = await perform('character-submit', () => api.patch(`/admin/characters/${form.id}`, {
        name: form.name.trim(),
        description: form.description.trim(),
        role: form.role,
        imageUrl: form.imageUrl.trim() || null,
      }), 'Personnage mis à jour.');
      if (result) setCharacterForm(null);
    }
  }

  /* ---------------- card actions ---------------- */
  function openCreateCard() {
    const firstWork = works.data?.[0];
    if (!firstWork) {
      toast('Crée d’abord un univers.', 'error');
      return;
    }
    setCardForm({
      mode: 'create',
      workId: firstWork.id,
      characterId: '',
      name: '',
      description: '',
      rarity: 'rare',
      variant: 'standard',
      edition: 'Core Set',
      value: 500,
      serialMax: '',
      imageUrl: '',
    });
  }

  function openEditCard(card: Card) {
    setCardForm({
      mode: 'edit',
      id: card.id,
      workId: card.workId,
      characterId: card.characterId ? String(card.characterId) : '',
      name: card.name,
      description: card.description,
      rarity: card.rarity,
      variant: card.variant,
      edition: card.edition,
      value: card.value,
      serialMax: card.serialMax ? String(card.serialMax) : '',
      imageUrl: card.imageUrl ?? '',
    });
  }

  async function submitCard() {
    if (!cardForm) return;
    const form = cardForm;
    if (!form.name.trim()) {
      toast('Le nom de la carte est requis.', 'error');
      return;
    }
    if (form.mode === 'create') {
      const result = await perform('card-submit', () => api.post<{ id: number }>('/admin/cards', {
        workId: form.workId,
        characterId: form.characterId ? Number(form.characterId) : null,
        name: form.name.trim(),
        description: form.description.trim(),
        rarity: form.rarity,
        variant: form.variant,
        edition: form.edition.trim() || 'Core Set',
        value: form.value,
        serialMax: form.serialMax.trim() ? numberOr(form.serialMax) : null,
        imageUrl: form.imageUrl.trim() || undefined,
      }), 'Carte créée dans le catalogue.');
      if (result) setCardForm(null);
    } else if (form.id) {
      const result = await perform('card-submit', () => api.patch(`/admin/cards/${form.id}`, {
        name: form.name.trim(),
        description: form.description.trim(),
        value: form.value,
        serialMax: form.serialMax.trim() ? numberOr(form.serialMax) : null,
        imageUrl: form.imageUrl.trim() || null,
      }), 'Carte mise à jour.');
      if (result) setCardForm(null);
    }
  }

  /* ---------------- account actions ---------------- */
  function openEditAccount(account: AdminUserRow) {
    setUserForm({
      mode: 'edit',
      id: account.id,
      username: account.username,
      email: account.email,
      password: '',
      title: '',
      coinsDelta: 0,
      gemsDelta: 0,
      banned: account.banned,
      coins: account.coins,
      gems: account.gems,
    });
  }

  function openCreateAccount() {
    setUserForm({
      mode: 'create',
      username: '',
      email: '',
      password: '',
      title: '',
      coinsDelta: 0,
      gemsDelta: 0,
      banned: false,
      coins: 0,
      gems: 0,
    });
  }

  async function submitAccount() {
    if (!userForm) return;
    const form = userForm;
    if (form.mode === 'create') {
      if (!form.username.trim() || !form.email.trim() || form.password.length < 8) {
        toast('Pseudonyme, e-mail et mot de passe (8 caractères minimum) requis.', 'error');
        return;
      }
      const result = await perform('account-submit', () => api.post<{ id: number }>('/admin/users', {
        username: form.username.trim(),
        email: form.email.trim(),
        password: form.password,
      }), 'Compte créé.');
      if (result) setUserForm(null);
    } else if (form.id) {
      const result = await perform('account-submit', () => api.patch(`/admin/users/${form.id}`, {
        coinsDelta: Math.round(form.coinsDelta),
        gemsDelta: Math.round(form.gemsDelta),
        banned: form.banned,
        ...(form.title.trim() ? { title: form.title.trim() } : {}),
      }), 'Compte mis à jour.');
      if (result) {
        setUserForm(null);
        void refresh();
      }
    }
  }

  /* ---------------- boosters ---------------- */
  async function saveBooster(booster: AdminBooster) {
    const draft = boosterDrafts[booster.id];
    if (!draft) return;
    const result = await perform(`booster-${booster.id}`, () => api.patch(`/admin/boosters/${booster.id}`, {
      priceCoins: Math.max(0, Math.round(draft.priceCoins)),
      priceGems: Math.max(0, Math.round(draft.priceGems)),
      active: draft.active,
      odds: draft.odds,
    }), `${booster.name} mis à jour.`);
    if (result) boosters.reload();
  }

  function updateBoosterDraft(id: number, patch: Partial<BoosterDraft>) {
    setBoosterDrafts((current) => ({
      ...current,
      [id]: { ...current[id], ...patch },
    }));
  }

  function updateBoosterOdds(id: number, rarity: string, value: number) {
    setBoosterDrafts((current) => ({
      ...current,
      [id]: { ...current[id], odds: { ...current[id].odds, [rarity]: value } },
    }));
  }

  /* ---------------- events ---------------- */
  async function submitEvent() {
    if (!eventForm) return;
    const form = eventForm;
    if (form.name.trim().length < 3) {
      toast('Le nom de l’événement est requis.', 'error');
      return;
    }
    const result = await perform('event-submit', () => api.post('/admin/events', {
      name: form.name.trim(),
      description: form.description.trim(),
      days: form.days,
      banner: form.banner,
      theme: form.theme,
      rewardTitle: form.rewardTitle.trim() || 'Élu du Multivers',
    }), 'Événement créé.');
    if (result) {
      setEventForm(null);
      events.reload();
    }
  }

  /* ---------------- images ---------------- */
  async function validateImage(target: ImageTarget) {
    const key = `${target.kind}-${target.id}`;
    const url = imageDrafts[key]?.trim();
    if (!url) {
      toast('Renseigne une URL d’image.', 'error');
      return null;
    }
    const result = await perform(`check-${key}`, () => api.post<{ ok: boolean; status: number; contentType: string }>('/admin/validate-image', { url }), 'Image vérifiée.');
    if (result) {
      setImageStatus((current) => ({
        ...current,
        [key]: result.ok ? `Accessible · ${result.contentType}` : `Inaccessible (${result.status || 'erreur'})`,
      }));
    }
    return result;
  }

  async function saveImage(target: ImageTarget) {
    const key = `${target.kind}-${target.id}`;
    const url = imageDrafts[key]?.trim();
    if (!url) {
      toast('Renseigne une URL d’image.', 'error');
      return;
    }
    const valid = await validateImage(target);
    if (!valid?.ok) {
      toast('Image non validée : rien n’est enregistré.', 'error');
      return;
    }
    const endpoint = target.kind === 'work' ? `/admin/works/${target.id}`
      : target.kind === 'character' ? `/admin/characters/${target.id}`
      : `/admin/cards/${target.id}`;
    const result = await perform(`save-${key}`, () => api.patch(endpoint, { imageUrl: url }), 'Illustration enregistrée.');
    if (result) {
      setImageDrafts((current) => ({ ...current, [key]: '' }));
      stats.reload();
    }
  }

  /* ---------------- announce ---------------- */
  async function sendAnnouncement() {
    const message = announceDraft.trim();
    if (message.length < 3) {
      toast('Message trop court.', 'error');
      return;
    }
    const result = await perform('announce', () => api.post<{ sent: number }>('/admin/announce', { message }), 'Annonce envoyée.');
    if (result) {
      setAnnounceConfirm(false);
      setAnnounceDraft('');
    }
  }

  /* ---------------- guard ---------------- */
  if (!isAdmin) {
    return (
      <Empty
        emblem="☩"
        title="Accès réservé"
        text="Cette salle est protégée. Seuls les archivistes disposant des droits d’administration peuvent modifier le catalogue et surveiller le marché."
        action={<Link to="/" className="btn btn-ghost">Retour au tableau de bord</Link>}
      />
    );
  }

  const serverError = stats.error ?? works.error ?? characters.error ?? cards.error ?? boosters.error ?? accounts.error ?? transactions.error;

  return (
    <div>
      <div className="page-head">
        <div className="eyebrow">Salle des archives</div>
        <h1 className="page-title">Administration <em>du multivers</em></h1>
        <p className="page-sub">
          Catalogue, probabilités, comptes et transactions. Chaque action est vérifiée côté serveur et inscrite au registre.
        </p>
      </div>

      <Tabs
        active={tab}
        onChange={setTab}
        items={[
          { key: 'overview', label: 'Vue d’ensemble' },
          { key: 'catalogue', label: 'Catalogue' },
          { key: 'boosters', label: 'Boosters' },
          { key: 'events', label: 'Événements' },
          { key: 'accounts', label: 'Comptes' },
          { key: 'transactions', label: 'Transactions' },
          { key: 'announce', label: 'Annonce' },
        ]}
      />

      {serverError && <div style={{ marginTop: 16 }}><ErrorBox message={serverError} onRetry={bump} /></div>}

      {tab === 'overview' && (
        <div className="stack" style={{ marginTop: 22, gap: 22 }}>
          {stats.loading && !stats.data ? <Loading label="Lecture des archives" /> : stats.data && (
            <>
              <div className="stat-grid">
                <Stat label="Comptes" value={stats.data.users.toLocaleString('fr-FR')} sub={`+${stats.data.newUsers7d} cette semaine`} gold />
                <Stat label="Cartes au catalogue" value={stats.data.cards.toLocaleString('fr-FR')} sub={`${stats.data.opensToday} booster(s) ouvert(s) aujourd’hui`} />
                <Stat label="Univers" value={stats.data.works} sub={`${stats.data.characters} personnages`} />
                <Stat label="Annonces actives" value={stats.data.listings} sub={`${stats.data.transactions} transactions`} />
                <Stat label="Volume 24 h" value={`${stats.data.volume24h.toLocaleString('fr-FR')} ◈`} sub="coins échangés" />
                <Stat label="Événements ouverts" value={stats.data.activeEvents} sub="cycles en cours" />
                <Stat label="Coins en circulation" value={stats.data.coinsInCirculation.toLocaleString('fr-FR')} sub="toutes collections" />
                <Stat label="Gems en circulation" value={stats.data.gemsInCirculation.toLocaleString('fr-FR')} sub="monnaie premium" />
              </div>

              <div className="grid-2-1">
                <section className="panel panel-pad">
                  <div className="row-between" style={{ marginBottom: 12 }}>
                    <div>
                      <div className="eyebrow">Transactions récentes</div>
                      <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 24, marginTop: 6 }}>Flux du marché</h3>
                    </div>
                    <button className="btn btn-sm btn-ghost" onClick={() => setTab('transactions')}>Tout voir <Icon name="arrowRight" size={13} /></button>
                  </div>
                  <div className="table-wrap">
                    <table className="data">
                      <thead><tr><th>Carte</th><th>Acheteur</th><th>Vendeur</th><th>Prix</th><th>Date</th></tr></thead>
                      <tbody>
                        {(stats.data.recentTransactions as MarketSale[]).map((transaction) => (
                          <tr key={transaction.id}>
                            <td>
                              <div className="strong">{transaction.card?.name ?? '—'}</div>
                              <div className="tiny dim">{transaction.card ? RARITY[transaction.card.rarity]?.label : ''}</div>
                            </td>
                            <td>{transaction.buyer}</td>
                            <td>{transaction.seller}</td>
                            <td className="mono gold">{transaction.price.toLocaleString('fr-FR')} ◈</td>
                            <td className="tiny muted">{formatDate(transaction.createdAt)}</td>
                          </tr>
                        ))}
                        {stats.data.recentTransactions.length === 0 && <tr><td colSpan={5} className="muted">Aucune transaction.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="panel panel-pad">
                  <div className="eyebrow">Couverture visuelle</div>
                  <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 24, margin: '6px 0 10px' }}>Illustrations</h3>
                  <div className="notice" style={{ marginBottom: 14 }}>
                    Chaque univers, personnage et carte dispose d’une illustration générative originale, déterministe et servie localement. La couverture est donc complète même sans image externe.
                  </div>
                  <div className="kv-list">
                    <div className="kv"><span className="k">Art génératif actif</span><span className="v">{stats.data.proceduralCoverage}%</span></div>
                    <div className="kv"><span className="k">Images personnalisées</span><span className="v">{stats.data.imageCoverage}%</span></div>
                    <div className="kv"><span className="k">Entités sans image externe</span><span className="v">{stats.data.missingImages.length}</span></div>
                  </div>
                  <p className="small muted" style={{ marginTop: 12 }}>
                    Les images personnalisées sont optionnelles et vérifiées avant enregistrement. Utilise uniquement des ressources dont les droits sont disponibles.
                  </p>
                  <button className="btn btn-sm btn-gold" style={{ marginTop: 12 }} onClick={bump} disabled={pending === 'refresh'}>
                    <Icon name="refresh" size={13} /> Actualiser l’audit
                  </button>
                </section>
              </div>

              <section className="panel panel-pad">
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                  <div>
                    <div className="eyebrow">Audit des illustrations</div>
                    <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 24, marginTop: 6 }}>Images personnalisées à compléter</h3>
                  </div>
                  <div className="segmented">
                    {(['all', 'character', 'card', 'work'] as const).map((kind) => (
                      <button key={kind} className={imageFilter === kind ? 'active' : ''} onClick={() => setImageFilter(kind)}>
                        {kind === 'all' ? 'Tout' : kind === 'character' ? 'Personnages' : kind === 'card' ? 'Cartes' : 'Univers'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="stack-sm">
                  {filteredImages.slice(0, 25).map((image) => {
                    const key = `${image.kind}-${image.id}`;
                    return (
                      <div key={key} className="row-between" style={{ gap: 8, flexWrap: 'wrap', padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                        <div style={{ minWidth: 190, flex: '1 1 200px' }}>
                          <div className="small strong">{image.name}</div>
                          <div className="tiny dim">{image.kind === 'character' ? 'Personnage' : image.kind === 'card' ? 'Carte' : 'Univers'} · #{image.id}</div>
                        </div>
                        <input
                          className="input"
                          style={{ height: 32, fontSize: 11.5, flex: '2 1 280px' }}
                          placeholder="https://…/illustration.webp"
                          value={imageDrafts[key] ?? ''}
                          onChange={(event) => setImageDrafts((current) => ({ ...current, [key]: event.target.value }))}
                        />
                        <div className="row" style={{ gap: 6 }}>
                          <button className="btn btn-sm btn-ghost" onClick={() => void validateImage(image)} disabled={pending === `check-${key}`}>
                            {pending === `check-${key}` ? 'Test…' : 'Vérifier'}
                          </button>
                          <button className="btn btn-sm" onClick={() => void saveImage(image)} disabled={pending === `save-${key}`}>
                            {pending === `save-${key}` ? 'Envoi…' : 'Enregistrer'}
                          </button>
                        </div>
                        <span className="tiny dim" style={{ flexBasis: '100%' }}>{imageStatus[key] ?? 'Art génératif utilisé en attendant.'}</span>
                      </div>
                    );
                  })}
                  {filteredImages.length === 0 && <p className="muted small">Aucune entité dans cette catégorie.</p>}
                  {filteredImages.length > 25 && <p className="tiny dim">25 entrées affichées sur {filteredImages.length}. Les lots suivants sont visibles dans le catalogue.</p>}
                </div>
              </section>
            </>
          )}
        </div>
      )}

      {tab === 'catalogue' && (
        <div style={{ marginTop: 22 }}>
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
            <div className="segmented">
              <button className={catalogueTab === 'works' ? 'active' : ''} onClick={() => setCatalogueTab('works')}>Univers</button>
              <button className={catalogueTab === 'characters' ? 'active' : ''} onClick={() => setCatalogueTab('characters')}>Personnages</button>
              <button className={catalogueTab === 'cards' ? 'active' : ''} onClick={() => setCatalogueTab('cards')}>Cartes</button>
            </div>
            <button
              className="btn btn-gold btn-sm"
              onClick={catalogueTab === 'works' ? openCreateWork : catalogueTab === 'characters' ? openCreateCharacter : openCreateCard}
            >
              <Icon name="plus" size={14} />
              {catalogueTab === 'works' ? 'Nouvel univers' : catalogueTab === 'characters' ? 'Nouveau personnage' : 'Nouvelle carte'}
            </button>
          </div>

          {catalogueTab === 'works' && (
            <>
              <div className="filters">
                <div className="search-input">
                  <Icon name="search" size={15} />
                  <input className="input" placeholder="Filtrer les univers…" value={workQuery} onChange={(event) => setWorkQuery(event.target.value)} />
                </div>
                <span className="filter-count">{filteredWorks.length} univers</span>
              </div>
              {works.loading && !works.data ? <Loading label="Chargement du catalogue" /> : (
                <div className="table-wrap">
                  <table className="data">
                    <thead><tr><th>Univers</th><th>Type</th><th>Année</th><th>Popularité</th><th>Cartes</th><th>Personnages</th><th>Image</th><th /></tr></thead>
                    <tbody>
                      {filteredWorks.slice(0, 50).map((work) => (
                        <tr key={work.id}>
                          <td>
                            <Link to={`/universe/${work.slug}`} className="strong link">{work.name}</Link>
                            <div className="tiny dim">{work.slug}</div>
                          </td>
                          <td><span className="tag">{work.kind}</span></td>
                          <td className="mono tiny">{work.year ?? '—'}</td>
                          <td className="mono">{work.popularity}</td>
                          <td className="mono">{work.cardCount}</td>
                          <td className="mono">{work.characterCount}</td>
                          <td>{work.imageUrl ? <span className="tag" style={{ color: 'var(--green)' }}>Externe</span> : <span className="tiny dim">Générative</span>}</td>
                          <td><button className="btn btn-sm btn-ghost" onClick={() => openEditWork(work)}><Icon name="edit" size={12} /> Éditer</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {works.data && filteredWorks.length === 0 && <Empty title="Aucun univers" text="Aucun univers ne correspond à ce filtre." />}
            </>
          )}

          {catalogueTab === 'characters' && (
            <>
              <div className="filters">
                <div className="search-input">
                  <Icon name="search" size={15} />
                  <input className="input" placeholder="Rechercher un personnage ou un univers…" value={characterQuery} onChange={(event) => setCharacterQuery(event.target.value)} />
                </div>
                <span className="filter-count">{characters.data?.length ?? 0} personnages</span>
              </div>
              {characters.loading && !characters.data ? <Loading label="Chargement des personnages" /> : (
                <div className="table-wrap">
                  <table className="data">
                    <thead><tr><th>Personnage</th><th>Univers</th><th>Rôle</th><th>Popularité</th><th>Cartes</th><th>Image</th><th /></tr></thead>
                    <tbody>
                      {(characters.data ?? []).slice(0, 50).map((character) => (
                        <tr key={character.id}>
                          <td>
                            {character.slug ? <Link to={`/character/${character.slug}`} className="strong link">{character.name}</Link> : <span className="strong">{character.name}</span>}
                            <div className="tiny dim">#{character.id}</div>
                          </td>
                          <td>{character.workName}</td>
                          <td><span className="tag">{ROLE_LABEL[character.role] ?? character.role}</span></td>
                          <td className="mono">{character.popularity}</td>
                          <td className="mono">{character.cardCount}</td>
                          <td>{character.imageUrl ? <span className="tag" style={{ color: 'var(--green)' }}>Externe</span> : <span className="tiny dim">Générative</span>}</td>
                          <td><button className="btn btn-sm btn-ghost" onClick={() => openEditCharacter(character)}><Icon name="edit" size={12} /> Éditer</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {catalogueTab === 'cards' && (
            <>
              <div className="filters">
                <div className="search-input">
                  <Icon name="search" size={15} />
                  <input className="input" placeholder="Rechercher une carte…" value={cardQuery} onChange={(event) => setCardQuery(event.target.value)} />
                </div>
                <span className="filter-count">{cards.data?.length ?? 0} cartes</span>
              </div>
              {cards.loading && !cards.data ? <Loading label="Chargement des cartes" /> : (
                <div className="table-wrap">
                  <table className="data">
                    <thead><tr><th>Carte</th><th>Univers</th><th>Rareté</th><th>Édition</th><th>Valeur</th><th>Série</th><th /></tr></thead>
                    <tbody>
                      {(cards.data ?? []).slice(0, 50).map((card) => (
                        <tr key={card.id}>
                          <td>
                            <Link to={`/card/${card.id}`} className="strong link">{card.name}</Link>
                            <div className="tiny dim">{card.characterName ?? 'Carte d’univers'}</div>
                          </td>
                          <td className="small">{card.workName}</td>
                          <td><span className="tag" style={{ color: RARITY[card.rarity].color, borderColor: RARITY[card.rarity].color }}>{RARITY[card.rarity].label}</span></td>
                          <td className="tiny">{VARIANT[card.variant].label}</td>
                          <td className="mono">{card.value.toLocaleString('fr-FR')} ◈</td>
                          <td className="mono tiny">{card.serialMax ? `/ ${card.serialMax}` : 'illimitée'}</td>
                          <td><button className="btn btn-sm btn-ghost" onClick={() => openEditCard(card)}><Icon name="edit" size={12} /> Éditer</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'boosters' && (
        <div className="stack" style={{ marginTop: 22 }}>
          <div className="notice violet">
            Les probabilités sont des poids relatifs. Le serveur normalise ces valeurs et tire chaque carte à l’ouverture. Les joueurs ne peuvent pas les modifier.
          </div>
          {boosters.loading && !boosters.data ? <Loading label="Chargement des boosters" /> : (
            (boosters.data ?? []).map((booster) => {
              const draft = boosterDrafts[booster.id];
              if (!draft) return null;
              const oddsTotal = Object.values(draft.odds).reduce((sum, value) => sum + Math.max(0, value), 0);
              return (
                <section key={booster.id} className="panel panel-pad">
                  <div className="row-between" style={{ flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
                    <div>
                      <div className="eyebrow">{booster.category}</div>
                      <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 24, marginTop: 4 }}>{booster.name}</h3>
                      <div className="tiny dim">{booster.slug} · {booster.cardsPerPack} cartes · {booster.packCount.toLocaleString('fr-FR')} ouvertures</div>
                    </div>
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={draft.active}
                        onChange={(event) => updateBoosterDraft(booster.id, { active: event.target.checked })}
                      />
                      <span className="track" />
                      <span className="small">{draft.active ? 'Actif' : 'Inactif'}</span>
                    </label>
                  </div>
                  <div className="admin-form">
                    <div className="field">
                      <label className="label">Prix en coins</label>
                      <input className="input" type="number" min={0} value={draft.priceCoins} onChange={(event) => updateBoosterDraft(booster.id, { priceCoins: Number(event.target.value) })} />
                    </div>
                    <div className="field">
                      <label className="label">Prix en gems</label>
                      <input className="input" type="number" min={0} value={draft.priceGems} onChange={(event) => updateBoosterDraft(booster.id, { priceGems: Number(event.target.value) })} />
                    </div>
                    <div className="field">
                      <label className="label">Total des poids</label>
                      <input className="input" readOnly value={oddsTotal} />
                    </div>
                  </div>
                  <div className="grid-3" style={{ marginTop: 12, gap: 8 }}>
                    {RARITIES.map((rarity) => (
                      <div key={rarity} className="field">
                        <label className="label" style={{ color: RARITY[rarity].color }}>{RARITY[rarity].label}</label>
                        <input
                          className="input"
                          style={{ height: 34, fontSize: 12 }}
                          type="number"
                          min={0}
                          value={draft.odds[rarity] ?? 0}
                          onChange={(event) => updateBoosterOdds(booster.id, rarity, Number(event.target.value))}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="row" style={{ marginTop: 14, justifyContent: 'flex-end', gap: 8 }}>
                    <span className="small dim">Somme normalisée : {oddsTotal.toLocaleString('fr-FR')}</span>
                    <button className="btn btn-gold btn-sm" onClick={() => void saveBooster(booster)} disabled={pending === `booster-${booster.id}`}>
                      {pending === `booster-${booster.id}` ? 'Sauvegarde…' : 'Enregistrer ce booster'}
                    </button>
                  </div>
                </section>
              );
            })
          )}
        </div>
      )}

      {tab === 'events' && (
        <div style={{ marginTop: 22 }}>
          <div className="row-between" style={{ marginBottom: 16 }}>
            <div>
              <div className="eyebrow">Cycles temporaires</div>
              <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 26, marginTop: 5 }}>Événements</h3>
            </div>
            <button className="btn btn-gold btn-sm" onClick={() => setEventForm({ ...EMPTY_EVENT_FORM })}>
              <Icon name="plus" size={14} /> Créer un événement
            </button>
          </div>
          <div className="grid-2">
            {(events.data ?? []).map((event) => (
              <Link key={event.id} to={`/events/${event.slug}`} className="panel panel-pad panel-hover" style={{ display: 'block' }}>
                <div className="row-between" style={{ alignItems: 'flex-start' }}>
                  <div>
                    <div className="eyebrow">{event.active ? 'En cours' : 'Terminé'}</div>
                    <h4 style={{ fontFamily: 'var(--font-display)', fontSize: 24, marginTop: 5 }}>{event.name}</h4>
                  </div>
                  <span className="tag">{event.objectives.length} objectifs</span>
                </div>
                <p className="small muted clamp-2" style={{ marginTop: 8 }}>{event.description}</p>
                <div className="row-between tiny dim" style={{ marginTop: 12 }}>
                  <span>{formatDate(event.startsAt)} → {formatDate(event.endsAt)}</span>
                  <span className="gold">{event.ranking[0]?.username ?? 'Aucun participant'}</span>
                </div>
              </Link>
            ))}
            {events.data && events.data.length === 0 && <Empty title="Aucun événement" text="Crée le premier cycle du multivers." />}
          </div>
        </div>
      )}

      {tab === 'accounts' && (
        <div style={{ marginTop: 22 }}>
          <div className="filters">
            <div className="search-input">
              <Icon name="search" size={15} />
              <input className="input" placeholder="Rechercher un pseudo ou un e-mail…" value={accountQuery} onChange={(event) => setAccountQuery(event.target.value)} />
            </div>
            <span className="filter-count">{accounts.data?.length ?? 0} comptes</span>
            <button className="btn btn-sm btn-gold" onClick={openCreateAccount}><Icon name="plus" size={13} /> Créer un compte</button>
          </div>
          <div className="notice" style={{ marginBottom: 12 }}>
            Les ajustements de solde créent une entrée au registre. Ne crédite jamais un compte sans motif vérifiable.
          </div>
          {accounts.loading && !accounts.data ? <Loading label="Chargement des comptes" /> : (
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Compte</th><th>Niveau</th><th>Coins</th><th>Gems</th><th>Statut</th><th>Inscription</th><th /></tr></thead>
                <tbody>
                  {(accounts.data ?? []).slice(0, 50).map((account) => (
                    <tr key={account.id}>
                      <td>
                        <div className="row" style={{ gap: 8 }}>
                          <Avatar name={account.username} size="sm" />
                          <div>
                            <Link to={`/u/${account.username}`} className="strong link">{account.username}</Link>
                            <div className="tiny dim">{account.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="mono">{account.level}</td>
                      <td className="mono">{account.coins.toLocaleString('fr-FR')}</td>
                      <td className="mono">{account.gems.toLocaleString('fr-FR')}</td>
                      <td>
                        {account.banned ? <span className="tag" style={{ color: 'var(--red)' }}>Suspendu</span>
                          : account.isAdmin ? <span className="tag" style={{ color: 'var(--gold)' }}>Archiviste</span>
                            : <span className="tag">Actif</span>}
                      </td>
                      <td className="tiny dim">{formatDate(account.createdAt)}</td>
                      <td><button className="btn btn-sm btn-ghost" onClick={() => openEditAccount(account)}><Icon name="edit" size={12} /> Gérer</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'transactions' && (
        <div style={{ marginTop: 22 }}>
          <div className="row-between" style={{ marginBottom: 14 }}>
            <div>
              <div className="eyebrow">Registre public</div>
              <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 26, marginTop: 4 }}>Dernières transactions</h3>
            </div>
            <button className="btn btn-sm btn-ghost" onClick={bump}><Icon name="refresh" size={13} /> Actualiser</button>
          </div>
          {transactions.loading && !transactions.data ? <Loading label="Lecture du registre" /> : (
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>#</th><th>Type</th><th>Carte</th><th>Acheteur</th><th>Vendeur</th><th>Prix</th><th>Frais</th><th>Date</th></tr></thead>
                <tbody>
                  {(transactions.data ?? []).map((transaction) => (
                    <tr key={transaction.id}>
                      <td className="mono tiny">{transaction.id}</td>
                      <td><span className="tag">{transaction.kind}</span></td>
                      <td>{transaction.cardName}{transaction.rarity ? <span className="tiny dim"> · {RARITY[transaction.rarity].label}</span> : null}</td>
                      <td>{transaction.buyer}</td>
                      <td>{transaction.seller}</td>
                      <td className="mono gold">{transaction.price.toLocaleString('fr-FR')}</td>
                      <td className="mono tiny">{transaction.fee.toLocaleString('fr-FR')}</td>
                      <td className="tiny dim">{formatDate(transaction.createdAt)}</td>
                    </tr>
                  ))}
                  {transactions.data?.length === 0 && <tr><td colSpan={8} className="muted">Aucune transaction.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'announce' && (
        <div style={{ marginTop: 22, maxWidth: 720 }}>
          <section className="panel panel-pad">
            <div className="eyebrow">Communication globale</div>
            <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 26, margin: '6px 0 10px' }}>Annonce à tous les collectionneurs</h3>
            <p className="small muted" style={{ marginBottom: 14 }}>
              Le message sera envoyé dans la cloche de chaque compte. Il ne peut pas être rappelé. Relis-le avant de confirmer.
            </p>
            <textarea
              className="textarea"
              maxLength={300}
              placeholder="Ex. : Le Sceau des Lames reste ouvert jusqu’à dimanche. Bonne chasse."
              value={announceDraft}
              onChange={(event) => setAnnounceDraft(event.target.value)}
            />
            <div className="row-between" style={{ marginTop: 10 }}>
              <span className="tiny dim">{announceDraft.length} / 300</span>
              <button className="btn btn-gold" onClick={() => setAnnounceConfirm(true)} disabled={announceDraft.trim().length < 3}>
                <Icon name="send" size={14} /> Préparer l’envoi
              </button>
            </div>
          </section>
        </div>
      )}

      {stats.data && tab !== 'overview' && (
        <p className="tiny dim" style={{ marginTop: 26 }}>
          {stats.data.users} comptes · {stats.data.cards.toLocaleString('fr-FR')} cartes · {stats.data.works} univers · {stats.data.characters} personnages
        </p>
      )}

      {/* ---------------- Modals ---------------- */}

      <Modal
        open={workForm !== null}
        onClose={() => setWorkForm(null)}
        title={workForm?.mode === 'create' ? 'Nouvel univers' : 'Modifier l’univers'}
        width="wide"
        footer={(
          <>
            <button className="btn btn-ghost" onClick={() => setWorkForm(null)}>Annuler</button>
            <button className="btn btn-gold" onClick={() => void submitWork()} disabled={pending === 'work-submit' || !workForm?.name.trim()}>
              {pending === 'work-submit' ? 'Enregistrement…' : workForm?.mode === 'create' ? 'Créer l’univers' : 'Enregistrer'}
            </button>
          </>
        )}
      >
        {workForm && (
          <div className="stack">
            <div className="admin-form">
              <div className="field"><label className="label">Nom</label><input className="input" value={workForm.name} onChange={(event) => setWorkForm({ ...workForm, name: event.target.value })} /></div>
              <div className="field"><label className="label">Type</label>
                <select className="select" value={workForm.kind} onChange={(event) => setWorkForm({ ...workForm, kind: event.target.value as WorkKind })} disabled={workForm.mode === 'edit'}>
                  <option value="anime">Anime</option><option value="manga">Manga</option><option value="game">Jeu vidéo</option>
                </select>
              </div>
              <div className="field"><label className="label">Année</label><input className="input" type="number" value={workForm.year} onChange={(event) => setWorkForm({ ...workForm, year: event.target.value })} disabled={workForm.mode === 'edit'} /></div>
              <div className="field"><label className="label">Genre</label><input className="input" value={workForm.genre} onChange={(event) => setWorkForm({ ...workForm, genre: event.target.value })} /></div>
              <div className="field"><label className="label">Popularité (1-100)</label><input className="input" type="number" min={1} max={100} value={workForm.popularity} onChange={(event) => setWorkForm({ ...workForm, popularity: numberOr(event.target.value, 50) })} /></div>
              <div className="field"><label className="label">Glyphe</label><input className="input" maxLength={4} value={workForm.glyph} onChange={(event) => setWorkForm({ ...workForm, glyph: event.target.value })} /></div>
            </div>
            <div className="field"><label className="label">Description</label><textarea className="textarea" value={workForm.description} onChange={(event) => setWorkForm({ ...workForm, description: event.target.value })} /></div>
            <div className="admin-form">
              {[0, 1, 2].map((index) => (
                <div className="field" key={index}>
                  <label className="label">Palette {index + 1}</label>
                  <input
                    className="input"
                    type="color"
                    style={{ padding: 4, height: 40 }}
                    value={workForm.palette[index]}
                    onChange={(event) => {
                      const palette = [...workForm.palette] as [string, string, string];
                      palette[index] = event.target.value;
                      setWorkForm({ ...workForm, palette });
                    }}
                  />
                </div>
              ))}
            </div>
            <div className="field">
              <label className="label">Illustration personnalisée (optionnelle)</label>
              <input className="input" placeholder="https://…" value={workForm.imageUrl} onChange={(event) => setWorkForm({ ...workForm, imageUrl: event.target.value })} />
              <span className="form-hint">Sans URL, l’art génératif original de l’univers est utilisé.</span>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={characterForm !== null}
        onClose={() => setCharacterForm(null)}
        title={characterForm?.mode === 'create' ? 'Nouveau personnage' : 'Modifier le personnage'}
        width="wide"
        footer={(
          <>
            <button className="btn btn-ghost" onClick={() => setCharacterForm(null)}>Annuler</button>
            <button className="btn btn-gold" onClick={() => void submitCharacter()} disabled={pending === 'character-submit' || !characterForm?.name.trim()}>
              {pending === 'character-submit' ? 'Enregistrement…' : characterForm?.mode === 'create' ? 'Créer le personnage' : 'Enregistrer'}
            </button>
          </>
        )}
      >
        {characterForm && (
          <div className="stack">
            <div className="admin-form">
              <div className="field"><label className="label">Univers</label>
                <select className="select" value={characterForm.workId} onChange={(event) => setCharacterForm({ ...characterForm, workId: Number(event.target.value) })} disabled={characterForm.mode === 'edit'}>
                  {(works.data ?? []).map((work) => <option key={work.id} value={work.id}>{work.name}</option>)}
                </select>
              </div>
              <div className="field"><label className="label">Nom</label><input className="input" value={characterForm.name} onChange={(event) => setCharacterForm({ ...characterForm, name: event.target.value })} /></div>
              <div className="field"><label className="label">Rôle</label>
                <select className="select" value={characterForm.role} onChange={(event) => setCharacterForm({ ...characterForm, role: event.target.value as CharacterRole })}>
                  {Object.entries(ROLE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <div className="field"><label className="label">Popularité (1-100)</label><input className="input" type="number" min={1} max={100} value={characterForm.popularity} onChange={(event) => setCharacterForm({ ...characterForm, popularity: numberOr(event.target.value, 50) })} /></div>
            </div>
            <div className="field"><label className="label">Description</label><textarea className="textarea" value={characterForm.description} onChange={(event) => setCharacterForm({ ...characterForm, description: event.target.value })} /></div>
            <div className="field">
              <label className="label">Formes / alias (séparés par des virgules)</label>
              <input className="input" value={characterForm.forms} onChange={(event) => setCharacterForm({ ...characterForm, forms: event.target.value })} disabled={characterForm.mode === 'edit'} />
              <span className="form-hint">Non utilisé : chaque personnage reçoit une seule carte, la rareté suit sa popularité.</span>
            </div>
            <div className="field">
              <label className="label">Illustration personnalisée (optionnelle)</label>
              <input className="input" placeholder="https://…" value={characterForm.imageUrl} onChange={(event) => setCharacterForm({ ...characterForm, imageUrl: event.target.value })} />
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={cardForm !== null}
        onClose={() => setCardForm(null)}
        title={cardForm?.mode === 'create' ? 'Nouvelle carte' : 'Modifier la carte'}
        width="wide"
        footer={(
          <>
            <button className="btn btn-ghost" onClick={() => setCardForm(null)}>Annuler</button>
            <button className="btn btn-gold" onClick={() => void submitCard()} disabled={pending === 'card-submit' || !cardForm?.name.trim()}>
              {pending === 'card-submit' ? 'Enregistrement…' : cardForm?.mode === 'create' ? 'Créer la carte' : 'Enregistrer'}
            </button>
          </>
        )}
      >
        {cardForm && (
          <div className="stack">
            <div className="admin-form">
              <div className="field"><label className="label">Univers</label>
                <select className="select" value={cardForm.workId} onChange={(event) => setCardForm({ ...cardForm, workId: Number(event.target.value), characterId: '' })} disabled={cardForm.mode === 'edit'}>
                  {(works.data ?? []).map((work) => <option key={work.id} value={work.id}>{work.name}</option>)}
                </select>
              </div>
              <div className="field"><label className="label">Personnage (optionnel)</label>
                <select className="select" value={cardForm.characterId} onChange={(event) => setCardForm({ ...cardForm, characterId: event.target.value })} disabled={cardForm.mode === 'edit'}>
                  <option value="">Carte d’univers</option>
                  {(characters.data ?? []).filter((character) => character.workId === cardForm.workId).map((character) => (
                    <option key={character.id} value={character.id}>{character.name}</option>
                  ))}
                </select>
              </div>
              <div className="field"><label className="label">Rareté</label>
                <select className="select" value={cardForm.rarity} onChange={(event) => setCardForm({ ...cardForm, rarity: event.target.value as Rarity })} disabled={cardForm.mode === 'edit'}>
                  {RARITIES.map((rarity) => <option key={rarity} value={rarity}>{RARITY[rarity].label}</option>)}
                </select>
              </div>
              <div className="field"><label className="label">Variante</label>
                <select className="select" value={cardForm.variant} onChange={(event) => setCardForm({ ...cardForm, variant: event.target.value as Variant })} disabled={cardForm.mode === 'edit'}>
                  {VARIANTS.map((variant) => <option key={variant} value={variant}>{VARIANT[variant].label}</option>)}
                </select>
              </div>
              <div className="field"><label className="label">Valeur (coins)</label><input className="input" type="number" min={1} value={cardForm.value} onChange={(event) => setCardForm({ ...cardForm, value: numberOr(event.target.value, 1) })} /></div>
              <div className="field"><label className="label">Série maximale</label><input className="input" type="number" min={1} placeholder="Illimitée" value={cardForm.serialMax} onChange={(event) => setCardForm({ ...cardForm, serialMax: event.target.value })} /></div>
            </div>
            <div className="field"><label className="label">Nom</label><input className="input" value={cardForm.name} onChange={(event) => setCardForm({ ...cardForm, name: event.target.value })} /></div>
            <div className="field"><label className="label">Édition</label><input className="input" value={cardForm.edition} onChange={(event) => setCardForm({ ...cardForm, edition: event.target.value })} /></div>
            <div className="field"><label className="label">Description</label><textarea className="textarea" value={cardForm.description} onChange={(event) => setCardForm({ ...cardForm, description: event.target.value })} /></div>
            <div className="field">
              <label className="label">Illustration personnalisée (optionnelle)</label>
              <input className="input" placeholder="https://…" value={cardForm.imageUrl} onChange={(event) => setCardForm({ ...cardForm, imageUrl: event.target.value })} />
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={userForm !== null}
        onClose={() => setUserForm(null)}
        title={userForm?.mode === 'create' ? 'Créer un compte' : `Gérer ${userForm?.username ?? ''}`}
        footer={(
          <>
            <button className="btn btn-ghost" onClick={() => setUserForm(null)}>Annuler</button>
            <button className="btn btn-gold" onClick={() => void submitAccount()} disabled={pending === 'account-submit'}>
              {pending === 'account-submit' ? 'Enregistrement…' : userForm?.mode === 'create' ? 'Créer le compte' : 'Appliquer'}
            </button>
          </>
        )}
      >
        {userForm && userForm.mode === 'create' && (
          <div className="stack">
            <div className="field"><label className="label">Pseudonyme</label><input className="input" value={userForm.username} onChange={(event) => setUserForm({ ...userForm, username: event.target.value })} /></div>
            <div className="field"><label className="label">E-mail</label><input className="input" type="email" value={userForm.email} onChange={(event) => setUserForm({ ...userForm, email: event.target.value })} /></div>
            <div className="field"><label className="label">Mot de passe (8 caractères minimum)</label><input className="input" type="password" value={userForm.password} onChange={(event) => setUserForm({ ...userForm, password: event.target.value })} /></div>
          </div>
        )}
        {userForm && userForm.mode === 'edit' && (
          <div className="stack">
            <div className="notice">
              Solde actuel : <strong>{userForm.coins.toLocaleString('fr-FR')} coins</strong> et <strong>{userForm.gems} gems</strong>. Les montants saisis sont des deltas.
            </div>
            <div className="admin-form">
              <div className="field"><label className="label">Ajustement coins (+/-)</label><input className="input" type="number" value={userForm.coinsDelta} onChange={(event) => setUserForm({ ...userForm, coinsDelta: numberOr(event.target.value) })} /></div>
              <div className="field"><label className="label">Ajustement gems (+/-)</label><input className="input" type="number" value={userForm.gemsDelta} onChange={(event) => setUserForm({ ...userForm, gemsDelta: numberOr(event.target.value) })} /></div>
            </div>
            <div className="field"><label className="label">Titre (optionnel)</label><input className="input" maxLength={60} value={userForm.title} onChange={(event) => setUserForm({ ...userForm, title: event.target.value })} /></div>
            <label className="switch">
              <input type="checkbox" checked={userForm.banned} onChange={(event) => setUserForm({ ...userForm, banned: event.target.checked })} />
              <span className="track" />
              <span className="small">Suspendre ce compte</span>
            </label>
          </div>
        )}
      </Modal>

      <Modal
        open={eventForm !== null}
        onClose={() => setEventForm(null)}
        title="Créer un événement"
        footer={(
          <>
            <button className="btn btn-ghost" onClick={() => setEventForm(null)}>Annuler</button>
            <button className="btn btn-gold" onClick={() => void submitEvent()} disabled={pending === 'event-submit' || !eventForm?.name.trim()}>
              {pending === 'event-submit' ? 'Création…' : 'Créer le cycle'}
            </button>
          </>
        )}
      >
        {eventForm && (
          <div className="stack">
            <div className="field"><label className="label">Nom</label><input className="input" value={eventForm.name} onChange={(event) => setEventForm({ ...eventForm, name: event.target.value })} /></div>
            <div className="field"><label className="label">Description</label><textarea className="textarea" value={eventForm.description} onChange={(event) => setEventForm({ ...eventForm, description: event.target.value })} /></div>
            <div className="admin-form">
              <div className="field"><label className="label">Durée (jours)</label><input className="input" type="number" min={1} max={60} value={eventForm.days} onChange={(event) => setEventForm({ ...eventForm, days: numberOr(event.target.value, 7) })} /></div>
              <div className="field"><label className="label">Ambiance</label>
                <select className="select" value={eventForm.banner} onChange={(event) => setEventForm({ ...eventForm, banner: event.target.value })}>
                  <option value="eclipse">Éclipse</option><option value="neon">Néon</option><option value="blades">Lames</option>
                  <option value="aurora">Aurore</option><option value="void">Vide</option>
                </select>
              </div>
              <div className="field"><label className="label">Couleur</label><input className="input" type="color" style={{ padding: 4 }} value={eventForm.theme} onChange={(event) => setEventForm({ ...eventForm, theme: event.target.value })} /></div>
            </div>
            <div className="field"><label className="label">Titre exclusif</label><input className="input" value={eventForm.rewardTitle} onChange={(event) => setEventForm({ ...eventForm, rewardTitle: event.target.value })} /></div>
            <p className="form-hint">Trois objectifs standards sont créés : ouvrir 5 boosters, trouver 8 cartes et trouver 2 cartes Epic+.</p>
          </div>
        )}
      </Modal>

      <Modal
        open={announceConfirm}
        onClose={() => setAnnounceConfirm(false)}
        title="Confirmer l’annonce"
        footer={(
          <>
            <button className="btn btn-ghost" onClick={() => setAnnounceConfirm(false)}>Annuler</button>
            <button className="btn btn-gold" onClick={() => void sendAnnouncement()} disabled={pending === 'announce'}>
              {pending === 'announce' ? 'Envoi…' : 'Envoyer à tous les comptes'}
            </button>
          </>
        )}
      >
        <div className="stack">
          <div className="notice">
            Ce message sera ajouté aux notifications de {stats.data?.users ?? 0} compte(s). Cette action est définitive.
          </div>
          <blockquote className="panel panel-pad" style={{ fontStyle: 'italic', color: 'var(--text)' }}>{announceDraft}</blockquote>
        </div>
      </Modal>
    </div>
  );
}
