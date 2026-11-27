import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (process.platform === 'win32' && child.pid) spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    else child.kill('SIGTERM');
  }
  process.exitCode = code;
}
for (const workspace of ['inventory-be', 'inventory-manager', 'inventory-fe']) {
  const args = workspace === 'inventory-fe'
    ? ['--env-file=../.env', '--run', 'dev']
    : ['--watch', '--watch-path=.', '--watch-path=../.env', '--env-file=../.env', 'src/server.js'];
  const child = spawn(process.execPath, args, { cwd: `${root}/${workspace}`, stdio: 'inherit' });
  children.push(child);
  child.on('error', (error) => { console.error(error.message); stop(1); });
  child.on('exit', (code) => { if (!stopping) stop(code || 1); });
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
