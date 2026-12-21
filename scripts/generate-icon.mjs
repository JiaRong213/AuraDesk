import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const electronBinary = require('electron');
const workerPath = path.join(__dirname, 'icon-worker.cjs');

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const res = spawnSync(electronBinary, [workerPath], {
  stdio: 'inherit',
  env,
});

if (res.status !== 0) {
  process.exit(res.status ?? 1);
}
