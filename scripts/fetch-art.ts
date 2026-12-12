import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

/**
 * Build server/image-manifest.json from AniList (anime/manga) and Wikipedia (games).
 * The manifest stores remote URLs only. The server proxies and caches the files.
 *
 * All:       npx tsx scripts/fetch-art.ts
 * Anime:     npx tsx scripts/fetch-art.ts --anilist
 * Games:     npx tsx scripts/fetch-art.ts --games --from=0 --to=27
 * Covers:    npx tsx scripts/fetch-art.ts --games --covers-only
 */

type Kind = 'anime' | 'manga' | 'game';

interface WorkRow {
  id: number;
  slug: string;
  name: string;
  kind: Kind;
  year: number | null;
}

interface CharacterRow {
  id: number;
  slug: string;
  name: string;
  work_id: number;
}

interface AniListName {
  full: string;
  native?: string | null;
  alternative?: string[] | null;
}

interface AniListCharacter {
  name: AniListName;
  image?: { large?: string | null } | null;
}

interface WikiPage {
  title?: string;
  description?: string;
  missing?: boolean;
  index?: number;
  thumbnail?: { source?: string };
  original?: { source?: string };
  pageprops?: { disambiguation?: string };
  images?: { title?: string }[];
  imageinfo?: { thumburl?: string; url?: string }[];
}

const DB_PATH = process.env.COLLECTOR_DB || path.join(process.cwd(), 'data/collector.db');
const OUT = path.join(process.cwd(), 'server/image-manifest.json');
const USER_AGENT = 'COLLECTOR/1.0 (catalogue illustration sync; https://github.com/Aless-m28/Collector)';
const ANILIST_URL = 'https://graphql.anilist.co';
const WIKI_URL = 'https://en.wikipedia.org/w/api.php';

const ANILIST_QUERY = `query ($search: String!, $type: MediaType!) {
  Media(search: $search, type: $type) {
    id
    title { romaji english }
    synonyms
    coverImage { extraLarge large }
    characters(page: 1, perPage: 50, sort: [ROLE, RELEVANCE, ID]) {
      nodes {
        name { full native alternative }
        image { large }
      }
    }
  }
}`;

const db = new DatabaseSync(DB_PATH);
const works = db.prepare('SELECT id, slug, name, kind, year FROM works ORDER BY kind, popularity DESC').all() as unknown as WorkRow[];
const characters = db.prepare('SELECT id, slug, name, work_id FROM characters').all() as unknown as CharacterRow[];
db.close();

const byWork = new Map<number, CharacterRow[]>();
for (const character of characters) {
  const list = byWork.get(character.work_id) ?? [];
  list.push(character);
  byWork.set(character.work_id, list);
}

const args = process.argv.slice(2);
const onlyAniList = args.includes('--anilist');
const onlyGames = args.includes('--games');
const coversOnly = args.includes('--covers-only');
const fandomOnly = args.includes('--fandom-only');
const fromArg = args.find((arg) => arg.startsWith('--from='));
const toArg = args.find((arg) => arg.startsWith('--to='));
const concurrencyArg = args.find((arg) => arg.startsWith('--concurrency='));
const from = fromArg ? Math.max(0, Number(fromArg.split('=')[1]) || 0) : 0;
const concurrency = concurrencyArg ? Math.max(1, Math.min(8, Number(concurrencyArg.split('=')[1]) || 5)) : 5;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function mapLimit<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function run() {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await worker(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return results;
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function cleanImage(source?: string | null): string | null {
  if (!source) return null;
  try {
    const url = new URL(source);
    for (const key of [...url.searchParams.keys()]) {
      if (key.startsWith('utm_')) url.searchParams.delete(key);
    }
    if (url.protocol !== 'https:') return null;
    if (['s4.anilist.co', 'upload.wikimedia.org', 'static.wikia.nocookie.net'].includes(url.hostname)) return url.toString();
    return null;
  } catch {
    return null;
  }
}

async function requestJson(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<any> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const response = await fetch(url, {
        method: init.method,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
          ...(init.headers ?? {}),
        },
        body: init.body,
        signal: AbortSignal.timeout(25000),
      });
      if (response.status === 429 || response.status >= 500) {
        lastError = new Error(`HTTP ${response.status}`);
        await sleep(1500 * attempt);
        continue;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < 4) await sleep(1000 * attempt);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('requête impossible');
}

/* ---------------- AniList (anime + manga) ---------------- */

const ALIASES: Record<string, string[]> = {
  'speed o sound sonic': ['onsoku no sonic', 'sonic'],
  'silver fang': ['bang'],
  'mumen rider': ['mumen rider', 'license less rider'],
  'eren yeager': ['eren jaeger'],
  'hinata hyuga': ['hinata hyuuga'],
  'goku': ['gokuu son', 'son gokuu', 'son goku'],
  'gohan': ['gohan son', 'son gohan'],
  'krillin': ['kuririn'],
  'frieza': ['freeza'],
  'majin buu': ['majin boo', 'buu', 'boo'],
  'levi ackerman': ['levi'],
  'zeke yeager': ['zeke jaeger'],
  'historia reiss': ['historia reiss', 'krista lenz'],
  'kyojuro rengoku': ['kyoujurou rengoku', 'rengoku kyoujurou'],
  'yuji itadori': ['yuuji itadori'],
  'satoru gojo': ['satoru gojou'],
  'marshall d teach': ['teach marshall'],
};

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 9;
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const saved = previous[j];
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = saved;
    }
  }
  return previous[b.length];
}

function titleMatches(media: any, targetName: string): boolean {
  const target = normalize(targetName);
  const candidates = [media?.title?.romaji, media?.title?.english, ...(media?.synonyms ?? [])]
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .map(normalize);
  if (candidates.includes(target)) return true;
  if (target.length < 5) return false;
  return candidates.some((candidate) => candidate.startsWith(`${target} `) || candidate === target || (target.length >= 8 && candidate.includes(target)));
}

function sameCharacter(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const at = a.split(' ').filter((token) => token.length > 1);
  const bt = b.split(' ').filter((token) => token.length > 1);
  if (!at.length || !bt.length) return false;
  const [small, large] = at.length <= bt.length ? [at, bt] : [bt, at];
  if (small.every((token) => large.includes(token))) return true;
  if (at.length === bt.length) {
    const sortedA = [...at].sort().join(' ');
    const sortedB = [...bt].sort().join(' ');
    if (editDistance(sortedA, sortedB) <= 1) return true;
  }
  return false;
}

function characterImage(nodes: AniListCharacter[], name: string): string | null {
  const target = normalize(name);
  const variants = [target, ...(ALIASES[target] ?? []).map(normalize)];
  const names = (character: AniListCharacter) => [
    character.name?.full,
    character.name?.native,
    ...(character.name?.alternative ?? []),
  ].filter((value): value is string => typeof value === 'string' && value.length > 0).map(normalize);

  for (const variant of variants) {
    const exact = nodes.find((character) => names(character).includes(variant));
    const image = cleanImage(exact?.image?.large);
    if (image) return image;
  }
  for (const variant of variants) {
    const ordered = nodes.find((character) => names(character).some((candidate) => sameCharacter(candidate, variant)));
    const image = cleanImage(ordered?.image?.large);
    if (image) return image;
  }
  if (target.length >= 6) {
    const close = nodes.find((character) => names(character).some((candidate) => editDistance(candidate, target) <= 1));
    const image = cleanImage(close?.image?.large);
    if (image) return image;
  }
  return null;
}

async function aniListMedia(search: string, type: 'ANIME' | 'MANGA'): Promise<any | null> {
  const data = await requestJson(ANILIST_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: ANILIST_QUERY, variables: { search, type } }),
  });
  if (Array.isArray(data?.errors) && data.errors.length) throw new Error(data.errors[0]?.message ?? 'AniList error');
  return data?.data?.Media ?? null;
}

const ANILIST_CHARACTERS_QUERY = `query ($id: Int!, $page: Int!) {
  Media(id: $id) {
    characters(page: $page, perPage: 50, sort: [ROLE, RELEVANCE, ID]) {
      nodes { name { full native alternative } image { large } }
    }
  }
}`;

async function aniListCharacters(id: number, page: number): Promise<AniListCharacter[]> {
  const data = await requestJson(ANILIST_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: ANILIST_CHARACTERS_QUERY, variables: { id, page } }),
  });
  if (Array.isArray(data?.errors) && data.errors.length) throw new Error(data.errors[0]?.message ?? 'AniList error');
  return (data?.data?.Media?.characters?.nodes ?? []) as AniListCharacter[];
}

/* ---------------- Wikipedia (games) ---------------- */

const wikiCache = new Map<string, any>();

function wikiUrl(params: Record<string, string>): string {
  const url = new URL(WIKI_URL);
  const merged: Record<string, string> = {
    action: 'query',
    format: 'json',
    formatversion: '2',
    ...params,
  };
  for (const [key, value] of Object.entries(merged)) url.searchParams.set(key, value);
  return url.toString();
}

async function wikiQuery(params: Record<string, string>): Promise<any> {
  const url = wikiUrl(params);
  if (wikiCache.has(url)) return wikiCache.get(url);
  const data = await requestJson(url);
  wikiCache.set(url, data);
  return data;
}

function pageImage(page: WikiPage | undefined): string | null {
  return cleanImage(page?.original?.source) ?? cleanImage(page?.thumbnail?.source);
}

function pageDescription(page: WikiPage | undefined): string {
  return (page?.description ?? '').toLowerCase();
}

async function wikiPage(title: string): Promise<WikiPage | null> {
  const data = await wikiQuery({
    titles: title,
    redirects: '1',
    prop: 'pageimages|description|pageprops',
    piprop: 'original|thumbnail',
    pithumbsize: '1200',
    pilicense: 'any',
  });
  const page = data?.query?.pages?.[0] as WikiPage | undefined;
  return page && !page.missing ? page : null;
}

async function wikiSearch(search: string, validate: (page: WikiPage) => boolean): Promise<WikiPage | null> {
  const data = await wikiQuery({
    generator: 'search',
    gsrsearch: search,
    gsrlimit: '5',
    prop: 'pageimages|description',
    piprop: 'original|thumbnail',
    pithumbsize: '1200',
    pilicense: 'any',
  });
  const pages = ([...((data?.query?.pages ?? []) as WikiPage[])]).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  for (const page of pages) {
    if (pageImage(page) && validate(page)) return page;
  }
  return null;
}

async function wikiFirstImage(pageTitle: string): Promise<string | null> {
  const data = await wikiQuery({ titles: pageTitle, redirects: '1', prop: 'images', imlimit: '30' });
  const page = data?.query?.pages?.[0] as WikiPage | undefined;
  const files = (page?.images ?? [])
    .map((item) => item.title)
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .filter((value) => /cover|box|key art|poster|logo|artwork|art/i.test(value))
    .filter((value) => !/commons|wiki|icon|symbol|question|edit|ambox|padlock|sound|audio/i.test(value))
    .slice(0, 5);

  for (const file of files) {
    const info = await wikiQuery({ titles: file, prop: 'imageinfo', iiprop: 'url', iiurlwidth: '1200' });
    const infoPage = info?.query?.pages?.[0] as WikiPage | undefined;
    const entry = infoPage?.imageinfo?.[0];
    const image = cleanImage(entry?.thumburl) ?? cleanImage(entry?.url);
    if (image) return image;
  }
  return null;
}

async function wikipediaWorkCover(work: WorkRow): Promise<string | null> {
  const exact = await wikiPage(work.name);
  const exactImage = pageImage(exact ?? undefined);
  const exactDescription = pageDescription(exact ?? undefined);
  const exactTitle = normalize(exact?.title ?? '');
  const workName = normalize(work.name);
  const disambiguation = Boolean(exact?.pageprops?.disambiguation);

  if (exact && exactImage && !disambiguation) {
    if (!exactDescription || /video game|game|series/.test(exactDescription) || exactTitle.includes(workName) || workName.includes(exactTitle)) {
      return exactImage;
    }
  }

  const search = await wikiSearch(`${work.name} video game`, (page) => {
    const description = pageDescription(page);
    const title = normalize(page.title ?? '');
    return /video game|game/.test(description) || title.includes(workName) || workName.includes(title);
  });
  const searchImage = pageImage(search ?? undefined);
  if (searchImage) return searchImage;

  const pageTitle = exact?.title ?? search?.title;
  if (pageTitle) {
    const fallback = await wikiFirstImage(pageTitle);
    if (fallback) return fallback;
  }
  return null;
}

function characterPageValid(page: WikiPage, name: string, work: WorkRow): boolean {
  if (!pageImage(page)) return false;
  const title = normalize(page.title ?? '');
  const target = normalize(name);
  const titleHasName = title === target || title.startsWith(`${target} `) || title.endsWith(` ${target}`) || title.includes(` ${target} `);
  if (!titleHasName) return false;
  const description = pageDescription(page);
  const workName = normalize(work.name);
  const fictional = /fictional|video game character|character|protagonist|antagonist|species|creature|mob|boss|npc/.test(description);
  const wrong = /given name|surname|actor|actress|singer|politician|footballer|person|plant|animal|village|disambiguation|film|album|song|genus|disambiguation page/.test(description);
  const workInTitle = title.includes(workName) || workName.includes(title);
  return (fictional || workInTitle) && !wrong;
}

async function wikipediaCharacterImage(name: string, work: WorkRow): Promise<string | null> {
  const exact = await wikiPage(name);
  if (exact && characterPageValid(exact, name, work)) return pageImage(exact);
  const search = await wikiSearch(`${name} ${work.name}`, (page) => characterPageValid(page, name, work));
  return pageImage(search ?? undefined);
}

/* ---------------- Fandom (game characters) ---------------- */

const FANDOM_WIKIS: Record<string, string> = {
  'minecraft': 'minecraft',
  'grand-theft-auto-v': 'gta',
  'zelda-breath-of-the-wild': 'zelda',
  'the-witcher-3-wild-hunt': 'witcher',
  'elden-ring': 'eldenring',
  'red-dead-redemption-2': 'reddead',
  'god-of-war-2018': 'godofwar',
  'the-last-of-us': 'thelastofus',
  'final-fantasy-vii': 'finalfantasy',
  'skyrim': 'elderscrolls',
  'baldurs-gate-3': 'baldursgate',
  'league-of-legends': 'leagueoflegends',
  'cyberpunk-2077': 'cyberpunk',
  'world-of-warcraft': 'wowpedia',
  'dark-souls': 'darksouls',
  'persona-5': 'megamitensei',
  'genshin-impact': 'genshin-impact',
  'god-of-war-ragnarok': 'godofwar',
  'resident-evil-4': 'residentevil',
  'hollow-knight': 'hollowknight',
  'bloodborne': 'bloodborne',
  'hades': 'hades',
  'nier-automata': 'nier',
  'mass-effect-2': 'masseffect',
  'fallout-new-vegas': 'fallout',
  'super-mario-odyssey': 'mario',
  'undertale': 'undertale',
  'sekiro-shadows-die-twice': 'sekiro',
  'portal-2': 'half-life',
  'final-fantasy-xiv': 'finalfantasy',
  'honkai-star-rail': 'honkai-star-rail',
  'kingdom-hearts': 'kingdomhearts',
  'metal-gear-solid-v': 'metalgear',
  'silent-hill-2': 'silenthill',
  'ghost-of-tsushima': 'ghostoftsushima',
  'uncharted-4': 'uncharted',
  'devil-may-cry-5': 'devilmaycry',
  'dragon-age-origins': 'dragonage',
  'overwatch-2': 'overwatch',
  'horizon-zero-dawn': 'horizon',
  'pokemon-scarlet-violet': 'pokemon',
  'stardew-valley': 'stardewvalley',
  'doom-eternal': 'doom',
  'alan-wake-2': 'alanwake',
  'monster-hunter-world': 'monsterhunter',
  'persona-3-reload': 'megamitensei',
  'valorant': 'valorant',
  'death-stranding': 'deathstranding',
  'halo-infinite': 'halo',
  'apex-legends': 'apexlegends',
  'diablo-iv': 'diablo',
  'control': 'control',
  'metroid-dread': 'metroid',
  'bayonetta-3': 'bayonetta',
};

const fandomBroken = new Set<string>();

function fandomTitleMatches(title: string, name: string): boolean {
  const titleTokens = normalize(title).split(' ').filter((token) => token.length > 1 && token !== 'the');
  const nameTokens = normalize(name).split(' ').filter((token) => token.length > 1 && token !== 'the');
  if (!titleTokens.length || !nameTokens.length) return false;
  const [small, large] = titleTokens.length <= nameTokens.length ? [titleTokens, nameTokens] : [nameTokens, titleTokens];
  return small.every((token) => large.includes(token));
}

async function fandomPage(sub: string, title: string): Promise<WikiPage | null> {
  if (fandomBroken.has(sub)) return null;
  const url = new URL(`https://${sub}.fandom.com/api.php`);
  const params: Record<string, string> = {
    action: 'query', format: 'json', formatversion: '2', redirects: '1',
    titles: title, prop: 'pageimages', piprop: 'original|thumbnail', pithumbsize: '1000',
  };
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  try {
    const data = await requestJson(url.toString());
    const page = data?.query?.pages?.[0] as WikiPage | undefined;
    return page && !page.missing ? page : null;
  } catch {
    fandomBroken.add(sub);
    return null;
  }
}

async function fandomSearch(sub: string, name: string): Promise<WikiPage | null> {
  if (fandomBroken.has(sub)) return null;
  const url = new URL(`https://${sub}.fandom.com/api.php`);
  const params: Record<string, string> = {
    action: 'query', format: 'json', formatversion: '2', generator: 'search',
    gsrsearch: name, gsrlimit: '4', prop: 'pageimages', piprop: 'original|thumbnail', pithumbsize: '1000',
  };
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  try {
    const data = await requestJson(url.toString());
    const pages = ([...((data?.query?.pages ?? []) as WikiPage[])]).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
    for (const page of pages) {
      if (pageImage(page) && fandomTitleMatches(page.title ?? '', name)) return page;
    }
    return null;
  } catch {
    fandomBroken.add(sub);
    return null;
  }
}

async function fandomCharacterImage(name: string, work: WorkRow): Promise<string | null> {
  const sub = FANDOM_WIKIS[work.slug];
  if (!sub) return null;
  const exact = await fandomPage(sub, name);
  if (exact && fandomTitleMatches(exact.title ?? '', name)) {
    const image = pageImage(exact);
    if (image) return image;
  }
  const search = await fandomSearch(sub, name);
  return pageImage(search ?? undefined);
}

/* ---------------- Build the manifest ---------------- */

let existingManifest: { works?: Record<string, string>; characters?: Record<string, string> } = {};
try {
  existingManifest = JSON.parse(fs.readFileSync(OUT, 'utf8'));
} catch {
  /* first run */
}

const worksOut: Record<string, string> = { ...(existingManifest.works ?? {}) };
const charactersOut: Record<string, string> = { ...(existingManifest.characters ?? {}) };
const missedWorks: string[] = [];
const missedCharacters: string[] = [];

const animeManga = works.filter((work) => work.kind === 'anime' || work.kind === 'manga');
const games = works.filter((work) => work.kind === 'game');
const gamesToProcess = onlyGames ? games.slice(from, toArg ? Number(toArg.split('=')[1]) || games.length : games.length) : games;

function sortRecord(record: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));
}

function writeManifest(): void {
  const manifest = {
    generatedAt: new Date().toISOString(),
    sources: ['AniList', 'Wikipedia', 'Fandom'],
    works: sortRecord(worksOut),
    characters: sortRecord(charactersOut),
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, `${JSON.stringify(manifest, null, 2)}\n`);
  fs.writeFileSync(`${OUT}.gz.b64`, gzipSync(fs.readFileSync(OUT)).toString('base64'));
}

if (!onlyGames && !coversOnly) {
  for (const [index, work] of animeManga.entries()) {
    const localCharacters = byWork.get(work.id) ?? [];
    if (worksOut[work.slug] && localCharacters.every((character) => charactersOut[character.slug])) {
      if ((index + 1) % 10 === 0) console.log(`AniList ${index + 1}/${animeManga.length} (déjà fait)`);
      continue;
    }
    try {
      const type = work.kind === 'manga' ? 'MANGA' : 'ANIME';
      let media = await aniListMedia(work.name, type);
      if (!media || !titleMatches(media, work.name)) {
        const fallback = work.name.split(/[:−–-]/)[0]?.trim() ?? '';
        if (fallback.length >= 5 && normalize(fallback) !== normalize(work.name)) {
          const alt = await aniListMedia(fallback, type);
          if (alt && titleMatches(alt, work.name)) media = alt;
        }
      }
      if (!media || !titleMatches(media, work.name)) {
        missedWorks.push(`${work.kind}:${work.slug}:${work.name}`);
        writeManifest();
        continue;
      }
      const cover = cleanImage(media.coverImage?.extraLarge ?? media.coverImage?.large);
      if (cover) worksOut[work.slug] = cover;
      const nodes = [...((media.characters?.nodes ?? []) as AniListCharacter[])];
      let missing = localCharacters.filter((character) => !charactersOut[character.slug] && !characterImage(nodes, character.name));
      for (let page = 2; page <= 3 && missing.length; page++) {
        if (!media.id) break;
        const more = await aniListCharacters(media.id, page);
        if (!more.length) break;
        nodes.push(...more);
        missing = localCharacters.filter((character) => !charactersOut[character.slug] && !characterImage(nodes, character.name));
        await sleep(900);
      }
      for (const character of localCharacters) {
        if (charactersOut[character.slug]) continue;
        const image = characterImage(nodes, character.name);
        if (image) charactersOut[character.slug] = image;
        else missedCharacters.push(`${work.kind}:${work.slug}:${character.name}`);
      }
    } catch (error) {
      missedWorks.push(`${work.kind}:${work.slug}:${work.name} (${error instanceof Error ? error.message : 'erreur'})`);
    }
    writeManifest();
    if ((index + 1) % 10 === 0) console.log(`AniList ${index + 1}/${animeManga.length}`);
    await sleep(1000);
  }
}

if (!onlyAniList) {
  for (const [index, work] of gamesToProcess.entries()) {
    const localCharacters = byWork.get(work.id) ?? [];
    if (worksOut[work.slug] && (coversOnly || localCharacters.every((character) => charactersOut[character.slug]))) {
      if ((index + 1) % 5 === 0) console.log(`Wikipedia ${index + 1}/${gamesToProcess.length} (déjà fait)`);
      continue;
    }
    try {
      const cover = worksOut[work.slug] ?? (fandomOnly ? null : await wikipediaWorkCover(work));
      if (cover) worksOut[work.slug] = cover;
      else missedWorks.push(`game:${work.slug}:${work.name}`);

      if (!coversOnly) {
        await mapLimit(localCharacters, concurrency, async (character) => {
          if (charactersOut[character.slug]) return;
          const image = fandomOnly
            ? await fandomCharacterImage(character.name, work)
            : (await wikipediaCharacterImage(character.name, work)) ?? (await fandomCharacterImage(character.name, work));
          if (image) charactersOut[character.slug] = image;
          else missedCharacters.push(`game:${work.slug}:${character.name}`);
          await sleep(40);
        });
      }
    } catch (error) {
      missedWorks.push(`game:${work.slug}:${work.name} (${error instanceof Error ? error.message : 'erreur'})`);
    }
    writeManifest();
    if ((index + 1) % 5 === 0) console.log(`Wikipedia ${index + 1}/${gamesToProcess.length}`);
    await sleep(100);
  }
}

writeManifest();
console.log(`\nManifest: ${Object.keys(worksOut).length}/${works.length} univers, ${Object.keys(charactersOut).length}/${characters.length} personnages`);
console.log(`Univers manquants (${missedWorks.length}) : ${missedWorks.slice(0, 20).join(' | ')}`);
console.log(`Personnages manquants (${missedCharacters.length}) : ${missedCharacters.slice(0, 20).join(' | ')}`);

const { applyImageManifest } = await import('../server/images');
const applied = applyImageManifest();
console.log('SQLite mis à jour :', applied);
