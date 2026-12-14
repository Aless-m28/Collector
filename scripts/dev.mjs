import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const solo = process.argv.includes('--solo');
const webPort = process.env.WEB_PORT || '3000';
const children = [];
const tsxCli = path.resolve('node_modules/tsx/dist/cli.mjs');
const viteCli = path.resolve('node_modules/vite/bin/vite.js');

function start(command, args, name, env = process.env) {
  const child = spawn(command, args, { stdio: 'inherit', shell: process.platform === 'win32', env });
  child.on('exit', (code) => {
    console.log(`[${name}] exited with code ${code}`);
    if (code !== 0 && code !== null) {
      console.error(`[${name}] s'est arrêté. Lis l'erreur ci-dessus, puis relance npm run dev.`);
      stop(code ?? 1);
    }
  });
  children.push(child);
  return child;
}

function runOnce(args, label) {
  console.log(`[${label}] préparation…`);
  const result = spawnSync(process.execPath, args, { stdio: 'inherit', env: process.env });
  if (result.status !== 0) {
    console.error(`[${label}] a échoué. Corrige l'erreur, puis relance npm run dev.`);
    process.exit(result.status ?? 1);
  }
}

function prepareSolo() {
  const db = path.resolve('data/collector.db');
  const staticData = path.resolve('public/static-data.json');
  if (!fs.existsSync(tsxCli)) {
    console.error('Les dépendances ne sont pas installées. Lance npm install.');
    process.exit(1);
  }
  if (!fs.existsSync(db)) {
    console.log('[solo] base absente : premier seed.');
    runOnce([tsxCli, 'server/seed.ts'], 'seed');
  }
  const dbMtime = fs.existsSync(db) ? fs.statSync(db).mtimeMs : 0;
  const dataMtime = fs.existsSync(staticData) ? fs.statSync(staticData).mtimeMs : 0;
  if (dataMtime < dbMtime) {
    console.log('[solo] export du catalogue statique.');
    runOnce([tsxCli, 'scripts/build-static-data.ts'], 'static-data');
  }
}

function stop(code = 0) {
  for (const child of children) {
    if (!child.killed) child.kill('SIGINT');
  }
  setTimeout(() => process.exit(code), 200);
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

if (solo) {
  prepareSolo();
  console.log(`[solo] mode principal : http://localhost:${webPort}`);
  start(process.execPath, [viteCli, '--host', '0.0.0.0', '--port', webPort], 'solo', {
    ...process.env,
    VITE_STATIC_DEMO: '1',
  });
} else {
  console.log('[serveur] mode comptes : API + web');
  start(process.execPath, [tsxCli, 'watch', 'server/index.ts'], 'api');
  start(process.execPath, [viteCli, '--host', '0.0.0.0', '--port', webPort], 'web');
}
