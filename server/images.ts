import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { run, tx } from './db';

interface ImageManifest {
  works?: Record<string, string>;
  characters?: Record<string, string>;
}

let cached: ImageManifest | null = null;

function readCompressed(file: string): ImageManifest | null {
  try {
    const compressed = fs.readFileSync(file, 'utf8').trim();
    const parsed = JSON.parse(gunzipSync(Buffer.from(compressed, 'base64')).toString('utf8')) as ImageManifest;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function merge(base: ImageManifest, extra: ImageManifest): ImageManifest {
  return {
    works: { ...(base.works ?? {}), ...(extra.works ?? {}) },
    characters: { ...(base.characters ?? {}), ...(extra.characters ?? {}) },
  };
}

function readManifest(): ImageManifest {
  if (cached) return cached;
  const file = path.resolve(process.cwd(), 'server/image-manifest.json');
  let parsed: ImageManifest | null = null;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as ImageManifest;
    if (!parsed || typeof parsed !== 'object') parsed = null;
  } catch {
    parsed = readCompressed(`${file}.gz.b64`);
  }
  const extra = readCompressed(path.resolve(process.cwd(), 'server/image-manifest-extra.json.gz.b64'));
  cached = parsed && extra ? merge(parsed, extra) : parsed ?? {};
  return cached;
}

function validUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url.startsWith('https://')) return false;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Apply the committed image manifest without overwriting images added by an admin.
 * Works for a fresh seed and for an existing database (called after catalogue sync).
 */
export function applyImageManifest(): { works: number; characters: number; cards: number } {
  const manifest = readManifest();
  const works = Object.entries(manifest.works ?? {}).filter(([, url]) => validUrl(url));
  const characters = Object.entries(manifest.characters ?? {}).filter(([, url]) => validUrl(url));
  if (!works.length && !characters.length) return { works: 0, characters: 0, cards: 0 };

  let changedWorks = 0;
  let changedCharacters = 0;
  let changedCards = 0;

  tx(() => {
    for (const [slug, url] of works) {
      changedWorks += run(
        "UPDATE works SET image_url = ? WHERE slug = ? AND (image_url IS NULL OR image_url = '')",
        url, slug,
      ).changes;
    }
    for (const [slug, url] of characters) {
      changedCharacters += run(
        "UPDATE characters SET image_url = ? WHERE slug = ? AND (image_url IS NULL OR image_url = '')",
        url, slug,
      ).changes;
    }
    changedCards += run(
      `UPDATE cards
       SET image_url = (SELECT ch.image_url FROM characters ch WHERE ch.id = cards.character_id)
       WHERE character_id IS NOT NULL
         AND (image_url IS NULL OR image_url = '')
         AND EXISTS (
           SELECT 1 FROM characters ch
           WHERE ch.id = cards.character_id AND ch.image_url IS NOT NULL AND ch.image_url != ''
         )`,
    ).changes;
    changedCards += run(
      `UPDATE cards
       SET image_url = (SELECT w.image_url FROM works w WHERE w.id = cards.work_id)
       WHERE character_id IS NULL
         AND (image_url IS NULL OR image_url = '')
         AND EXISTS (
           SELECT 1 FROM works w
           WHERE w.id = cards.work_id AND w.image_url IS NOT NULL AND w.image_url != ''
         )`,
    ).changes;
  });

  if (changedWorks || changedCharacters || changedCards) {
    console.log(`[collector] images : ${changedWorks} univers, ${changedCharacters} personnages, ${changedCards} cartes`);
  }
  return { works: changedWorks, characters: changedCharacters, cards: changedCards };
}
