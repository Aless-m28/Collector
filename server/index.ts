import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { attachUser, rateLimit } from './auth';
import { seedDatabase, syncCatalog, syncProgression } from './seed';
import { authRouter } from './routes/auth';
import { catalogRouter } from './routes/catalog';
import { collectionRouter } from './routes/collection';
import { economyRouter } from './routes/economy';
import { boosterRouter } from './routes/booster';
import { marketRouter } from './routes/market';
import { socialRouter } from './routes/social';
import { adminRouter } from './routes/admin';
import { imagesRouter } from './routes/images';

try {
  seedDatabase();
} catch (error) {
  console.error("[collector] initialisation du catalogue impossible ; la base existante est conservée.", error);
}
try {
  const catalogSync = syncCatalog();
  if (catalogSync.worksAdded > 0) {
    console.log(`[collector] catalogue étendu : +${catalogSync.worksAdded} univers, +${catalogSync.cardsAdded} cartes`);
  }
} catch (error) {
  console.error("[collector] synchronisation du catalogue impossible ; la base existante est conservée.", error);
}
try {
  // Adds the daily free booster, the monthly quests and the new achievements on older databases.
  syncProgression();
} catch (error) {
  console.error("[collector] mise à jour des quêtes et succès impossible ; la base existante est conservée.", error);
}

const COMPRESSIBLE = /^(?:text\/|application\/(?:json|javascript|xml|manifest\+json|ld\+json)|image\/svg\+xml)/i;

/**
 * Compress text responses with gzip: the JS, CSS and JSON bodies travel about 70% smaller.
 * Images and other binary bodies pass through untouched.
 */
function gzipResponses(req: express.Request, res: express.Response, next: express.NextFunction): void {
  if (req.method !== 'GET') return next();
  if (req.headers.range) return next();
  if (!/\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) return next();

  const rawWrite = res.write.bind(res);
  const rawEnd = res.end.bind(res);
  let started = false;
  let stream: zlib.Gzip | null = null;
  let finished = false;
  let pendingDone: (() => void) | null = null;

  function begin(): boolean {
    started = true;
    const type = String(res.getHeader('Content-Type') ?? '');
    if (res.getHeader('Content-Encoding')) return false;
    if (res.statusCode < 200 || res.statusCode === 204 || res.statusCode === 304) return false;
    if (!COMPRESSIBLE.test(type)) return false;
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    res.removeHeader('Content-Length');
    const gzip = zlib.createGzip({ level: 6 });
    gzip.on('data', (chunk: Buffer) => rawWrite(chunk));
    gzip.on('end', () => {
      if (finished) return;
      finished = true;
      rawEnd();
      pendingDone?.();
    });
    gzip.on('error', () => res.destroy());
    stream = gzip;
    return true;
  }

  const toBuffer = (chunk: unknown, encoding?: unknown): Buffer =>
    Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8');

  res.write = ((chunk: unknown, encodingOrCallback?: unknown, callback?: unknown) => {
    if (!started && !begin()) return rawWrite(chunk as never, encodingOrCallback as never, callback as never);
    if (!stream) return rawWrite(chunk as never, encodingOrCallback as never, callback as never);
    stream.write(toBuffer(chunk, encodingOrCallback));
    return true;
  }) as typeof res.write;

  res.end = ((chunk?: unknown, encodingOrCallback?: unknown, callback?: unknown) => {
    if (!started) begin();
    if (!stream) return rawEnd(chunk as never, encodingOrCallback as never, callback as never);
    const done = typeof encodingOrCallback === 'function' ? encodingOrCallback : typeof callback === 'function' ? callback : null;
    if (done) pendingDone = done as () => void;
    if (chunk) stream.write(toBuffer(chunk, encodingOrCallback));
    stream.end();
    return res;
  }) as typeof res.end;

  next();
}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));
app.use(cookieParser());
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(gzipResponses);
app.use(attachUser);
app.use('/api', rateLimit('api', 900, 60000));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'collector', time: new Date().toISOString() });
});

app.use('/api', imagesRouter);
app.use('/api', authRouter);
app.use('/api', catalogRouter);
app.use('/api', collectionRouter);
app.use('/api', economyRouter);
app.use('/api', boosterRouter);
app.use('/api', marketRouter);
app.use('/api', socialRouter);
app.use('/api', adminRouter);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Route API inconnue' });
});

const clientDir = path.resolve(process.cwd(), 'dist/client');
if (fs.existsSync(clientDir)) {
  app.use(express.static(clientDir, {
    maxAge: 0,
    setHeaders: (res, filePath) => {
      if (filePath.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      else if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-store');
    },
  }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.sendFile(path.join(clientDir, 'index.html'));
  });
} else {
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.status(503).type('html').send(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>COLLECTOR — client non compilé</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#050507;color:#efede6;font:16px/1.6 system-ui,sans-serif;text-align:center}main{max-width:560px;padding:32px}code{color:#d4af37;background:#12121a;padding:4px 8px;border-radius:6px}</style></head><body><main><h1 style="font-weight:500;letter-spacing:.18em">COLLECTOR</h1><p>Le client n'est pas encore compilé.</p><p>Construis le site, puis relance le serveur :</p><p><code>npm run build</code></p><p style="color:#a09daa;font-size:14px">Le serveur API fonctionne déjà sur ce port. Cette page évite un écran blanc.</p></main></body></html>`);
  });
}

app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = Number(error?.status ?? 500);
  if (status >= 500) console.error('[collector]', error);
  res.status(status).json({ error: status >= 500 ? 'Erreur interne du serveur' : error.message });
});

const port = Number(process.env.PORT ?? (process.env.NODE_ENV === 'production' ? 3000 : 3001));
const server = app.listen(port, '0.0.0.0', () => {
  console.log(`COLLECTOR API listening on http://0.0.0.0:${port}`);
});
server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`[collector] le port ${port} est déjà utilisé. Arrête l'autre serveur puis relance npm run dev ou npm start.`);
  } else {
    console.error('[collector] le serveur ne peut pas démarrer.', error);
  }
  process.exit(1);
});
