import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { run, tx } from './db';

export interface ImageCreditMeta {
  author?: string;
  license?: string;
  source?: string;
}

export interface ImageManifest {
  works?: Record<string, string>;
  characters?: Record<string, string>;
  credits?: Record<string, ImageCreditMeta>;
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
    credits: { ...(base.credits ?? {}), ...(extra.credits ?? {}) },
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

function creditFields(manifest: ImageManifest, url: string): [string | null, string | null] {
  const meta = manifest.credits?.[url];
  if (!meta) return [null, null];
  const label = [meta.author, meta.license].filter(Boolean).join(' · ');
  return [label || null, meta.source ?? null];
}

/**
 * Apply the committed free-image manifest to the catalogue.
 * Works, characters and cards are aligned on openly licensed images with their
 * author/licence credit and source page. Safe to call after every seed/sync.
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
      const [credit, source] = creditFields(manifest, url);
      changedWorks += run(
        'UPDATE works SET image_url = ?, image_credit = ?, image_source = ? WHERE slug = ?',
        url, credit, source, slug,
      ).changes;
    }
    for (const [slug, url] of characters) {
      const [credit, source] = creditFields(manifest, url);
      changedCharacters += run(
        'UPDATE characters SET image_url = ?, image_credit = ?, image_source = ? WHERE slug = ?',
        url, credit, source, slug,
      ).changes;
    }
    changedCards += run(
      `UPDATE cards
       SET image_url = COALESCE(
             (SELECT ch.image_url FROM characters ch WHERE ch.id = cards.character_id),
             (SELECT w.image_url FROM works w WHERE w.id = cards.work_id)
           ),
           image_credit = COALESCE(
             (SELECT ch.image_credit FROM characters ch WHERE ch.id = cards.character_id),
             (SELECT w.image_credit FROM works w WHERE w.id = cards.work_id)
           ),
           image_source = COALESCE(
             (SELECT ch.image_source FROM characters ch WHERE ch.id = cards.character_id),
             (SELECT w.image_source FROM works w WHERE w.id = cards.work_id)
           )`,
    ).changes;
  });

  if (changedWorks || changedCharacters || changedCards) {
    console.log(`[collector] images libres : ${changedWorks} univers, ${changedCharacters} personnages, ${changedCards} cartes`);
  }
  return { works: changedWorks, characters: changedCharacters, cards: changedCards };
}
