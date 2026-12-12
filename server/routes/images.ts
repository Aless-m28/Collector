import { Router } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs/promises';
import { IMAGE_PROXY_HOSTS } from '../../shared/images';

const ALLOWED_HOSTS = new Set(IMAGE_PROXY_HOSTS);
const MAX_BYTES = 8 * 1024 * 1024;
const DATA_DIR = path.dirname(path.resolve(process.env.COLLECTOR_DB || path.join(process.cwd(), 'data/collector.db')));
const CACHE_DIR = path.join(DATA_DIR, 'image-cache');
const CACHE_CONTROL = 'public, max-age=604800, immutable';
const USER_AGENT = 'COLLECTOR/1.0 (catalogue illustration proxy)';

type ImageResult = { body: Buffer; type: string };
const inflight = new Map<string, Promise<ImageResult>>();

async function download(target: URL): Promise<ImageResult> {
  const response = await fetch(target, {
    redirect: 'follow',
    signal: AbortSignal.timeout(15000),
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'image/avif,image/webp,image/png,image/jpeg,image/svg+xml,image/*;q=0.9,*/*;q=0.5',
    },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const finalHost = new URL(response.url).hostname;
  if (!ALLOWED_HOSTS.has(finalHost)) throw new Error('redirection refusée');
  const type = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!type.startsWith('image/')) throw new Error('contenu non image');
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > MAX_BYTES) throw new Error('image trop lourde');
  const body = Buffer.from(await response.arrayBuffer());
  if (body.byteLength > MAX_BYTES) throw new Error('image trop lourde');
  return { body, type };
}

async function cachedImage(target: URL): Promise<ImageResult> {
  const key = crypto.createHash('sha1').update(target.toString()).digest('hex');
  const file = path.join(CACHE_DIR, key);
  try {
    const [body, type] = await Promise.all([fs.readFile(file), fs.readFile(`${file}.type`, 'utf8')]);
    return { body, type: type.trim() };
  } catch {
    /* not cached yet */
  }

  const cacheKey = target.toString();
  let task = inflight.get(cacheKey);
  if (!task) {
    task = download(target).finally(() => inflight.delete(cacheKey));
    inflight.set(cacheKey, task);
  }
  const result = await task;
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await Promise.all([fs.writeFile(file, result.body), fs.writeFile(`${file}.type`, result.type)]);
  } catch {
    /* cache is optional */
  }
  return result;
}

export const imagesRouter = Router();

imagesRouter.get('/image', async (req, res) => {
  const raw = typeof req.query.url === 'string' ? req.query.url : '';
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    res.status(400).end();
    return;
  }
  if (target.protocol !== 'https:' || !ALLOWED_HOSTS.has(target.hostname)) {
    res.status(400).end();
    return;
  }
  try {
    const image = await cachedImage(target);
    res.setHeader('Content-Type', image.type);
    res.setHeader('Cache-Control', CACHE_CONTROL);
    res.send(image.body);
  } catch {
    res.status(502).end();
  }
});
