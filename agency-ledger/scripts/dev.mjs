/**
 * Runs the API (restarting on change) and the Vite dev server together.
 * Open http://localhost:5173 — Vite proxies /api to the API on port 3000.
 */
import { spawn } from 'node:child_process';

const procs = [
  ['api', process.execPath, ['--watch', '--disable-warning=ExperimentalWarning', 'server/index.ts']],
  ['web', process.execPath, ['node_modules/vite/bin/vite.js']],
].map(([name, cmd, args]) => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
  const prefix = (line) => `[${name}] ${line}`;
  for (const stream of [p.stdout, p.stderr]) {
    let buf = '';
    stream.on('data', (chunk) => {
      buf += chunk;
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const l of lines) console.log(prefix(l));
    });
  }
  p.on('exit', (code) => {
    console.log(prefix(`exited with ${code}`));
    shutdown();
  });
  return p;
});

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  for (const p of procs) p.kill();
  process.exit();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
