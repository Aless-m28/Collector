import { spawn } from 'node:child_process';

const children = [];

function start(command, args, name) {
  const child = spawn(command, args, { stdio: 'inherit', shell: process.platform === 'win32', env: process.env });
  child.on('exit', (code) => {
    console.log(`[${name}] exited with code ${code}`);
    if (code !== 0) {
      console.error(`[${name}] s'est arrêté. Lis l'erreur ci-dessus, puis relance npm run dev.`);
      stop(code ?? 1);
    }
  });
  children.push(child);
  return child;
}

function stop(code = 0) {
  for (const child of children) {
    if (!child.killed) child.kill('SIGINT');
  }
  setTimeout(() => process.exit(code), 200);
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

start(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'watch', 'server/index.ts'], 'api');
start(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '0.0.0.0', '--port', '3000'], 'web');
