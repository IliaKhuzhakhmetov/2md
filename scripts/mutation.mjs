import { spawnSync } from 'node:child_process';

// Node tests cannot exercise browser-only UI code. Each isolated mutation worker
// starts without dist/, so build its own artifact before launching Playwright.
const runs = [
  [
    '--test-command',
    'node --import tsx --test tests/*.test.ts',
    'src/archive.ts',
    'src/bridge.ts',
    'src/collector.ts',
    'src/main.ts',
    'src/markdown.ts',
  ],
  ['--test-command', 'npm run build && npm run test:ui -- --max-failures=1', 'src/ui.ts'],
];
let status = 0;
for (const args of runs) {
  const result = spawnSync(
    process.execPath,
    [
      'scripts/quality.mjs',
      'mutator',
      '--use-existing-coverage',
      '--mutate-all',
      '--max-workers',
      '3',
      ...args,
    ],
    { stdio: 'inherit' },
  );
  if (result.error) throw result.error;
  if (result.status === 2) process.exit(2); // A failed baseline invalidates the run.
  status = Math.max(status, result.status ?? 1);
}
process.exitCode = status;
