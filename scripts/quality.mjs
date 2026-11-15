import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// Companion tools require these conventional paths; keep their files in outputs/.
for (const [name, directory] of Object.entries({
  '.metrics': 'metrics',
  coverage: 'coverage',
  target: 'target',
})) {
  const destination = `outputs/quality/${directory}`;
  mkdirSync(destination, { recursive: true });
  if (!existsSync(name)) symlinkSync(destination, name, 'dir');
}

const [tool, ...args] = process.argv.slice(2);
if (!['dryer', 'crapper', 'mutator'].includes(tool)) {
  throw new Error('Expected dryer, crapper or mutator.');
}
if (args.includes('--use-existing-coverage') && !existsSync('coverage/lcov.info')) {
  throw new Error('Coverage is missing. Run npm run coverage before analyzing it.');
}
const local = join(homedir(), '.local', 'bin', tool);
const command = existsSync(local) ? local : tool;
const result = spawnSync(command, args, { stdio: 'inherit' });
if (result.error) {
  console.error(`Could not run ${tool}: ${result.error.message}. See docs/quality.md.`);
}
process.exitCode = result.status ?? 1;
