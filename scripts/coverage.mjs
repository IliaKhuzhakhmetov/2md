import { spawnSync } from 'node:child_process';

// c8 supplies NODE_V8_COVERAGE to both Node and browser test hooks.
for (const args of [['test'], ['run', 'test:ui']]) {
  const result = spawnSync('npm', args, {
    stdio: 'inherit',
    env: { ...process.env, COVERAGE_UI: '1' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
