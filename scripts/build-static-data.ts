import fs from 'node:fs';
import path from 'node:path';
import { all, get } from '../server/db';
import { CARD_COLUMNS, CARD_FROM, mapCard } from '../server/queries';
import type { Character, CharacterRole, Palette, Work, WorkKind } from '../shared/types';

function palette(row: any): Palette {
  return {
    primary: row.palette_primary,
    secondary: row.palette_secondary,
    accent: row.palette_accent,
  };
}

function mapWork(row: any): Work {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    kind: row.kind as WorkKind,
    franchise: row.franchise,
    description: row.description,
    year: row.year,
    genre: row.genre,
    popularity: row.popularity,
    palette: palette(row),
    glyph: row.glyph,
    imageUrl: row.image_url,
    imageCredit: row.image_credit ?? null,
    imageSource: row.image_source ?? null,
    totalCards: Number(row.total_cards ?? 0),
    ownedCards: 0,
    characterCount: Number(row.character_count ?? 0),
  };
}

function mapCharacter(row: any): Character {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    role: row.role as CharacterRole,
    description: row.description,
    popularity: row.popularity,
    palette: palette(row),
    glyph: row.glyph,
    imageUrl: row.image_url,
    imageCredit: row.image_credit ?? null,
    imageSource: row.image_source ?? null,
    work: { id: row.work_id, slug: row.work_slug, name: row.work_name, kind: row.work_kind as WorkKind },
    cardCount: Number(row.card_count ?? 0),
    ownedCards: 0,
  };
}

const works = all<any>(`
  SELECT w.*,
    (SELECT COUNT(*) FROM cards c WHERE c.work_id = w.id AND c.serial_max IS NULL AND c.event_id IS NULL) AS total_cards,
    (SELECT COUNT(*) FROM characters ch WHERE ch.work_id = w.id) AS character_count
  FROM works w
  ORDER BY w.id
`).map(mapWork);

const characters = all<any>(`
  SELECT ch.*, w.slug AS work_slug, w.name AS work_name, w.kind AS work_kind,
    (SELECT COUNT(*) FROM cards c WHERE c.character_id = ch.id) AS card_count
  FROM characters ch
  JOIN works w ON w.id = ch.work_id
  ORDER BY ch.id
`).map(mapCharacter);

const cards = all<any>(`SELECT ${CARD_COLUMNS} ${CARD_FROM} ORDER BY c.id`).map(mapCard);

const row = get<any>(`SELECT
  (SELECT COUNT(*) FROM works) AS works,
  (SELECT COUNT(*) FROM characters) AS characters,
  (SELECT COUNT(*) FROM cards) AS cards,
  (SELECT COUNT(*) FROM cards WHERE serial_max IS NULL AND event_id IS NULL) AS base_cards,
  (SELECT COUNT(*) FROM works WHERE kind = 'anime') AS anime,
  (SELECT COUNT(*) FROM works WHERE kind = 'manga') AS manga,
  (SELECT COUNT(*) FROM works WHERE kind = 'game') AS games,
  (SELECT COUNT(*) FROM cards WHERE event_id IS NOT NULL) AS event_cards
`);

if (!row || !row.works || !cards.length) {
  throw new Error('Base vide. Lance npm run seed avant de construire les données statiques.');
}

const payload = {
  generatedAt: new Date().toISOString(),
  counts: {
    works: Number(row.works),
    characters: Number(row.characters),
    cards: Number(row.cards),
    baseCards: Number(row.base_cards),
    anime: Number(row.anime),
    manga: Number(row.manga),
    games: Number(row.games),
    eventCards: Number(row.event_cards),
  },
  works,
  characters,
  cards,
};

const outDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'static-data.json'), JSON.stringify(payload));

const bytes = fs.statSync(path.join(outDir, 'static-data.json')).size;
console.log(`[collector] static data: ${cards.length} cartes, ${characters.length} personnages, ${works.length} univers (${(bytes / 1024 / 1024).toFixed(2)} Mo)`);
