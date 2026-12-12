import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { attachUser, rateLimit } from './auth';
import { seedDatabase, syncCatalog } from './seed';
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
