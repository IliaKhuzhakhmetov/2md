# Checks and publishing

## Standard checks

```sh
npm ci
npx playwright install chromium
npm run format:check
npm run check
npm run test:ui
```

`check` runs type checking and Node tests, then rebuilds `dist/`. Run it after changes; also run `test:ui` after UI or bridge changes. Playwright tests the built plugin UI in Chromium. `format` applies Prettier to source, tests, and build scripts.

`npm run coverage` combines Node and Chromium coverage. It builds a separate UI bundle with source maps for reporting; normal builds omit those maps. Refresh coverage after source or test changes before running analysis that uses it.

## Optional analysis

After a successful `npm run coverage`, run `npx fallow@3.51.0 --fail-on-issues` to check unused code, duplication, and complexity. Fallow reads the combined Node and Chromium coverage report from `outputs/quality/coverage/coverage-final.json` when scoring functions.

The `quality:*` commands require Python 3.11+ and these tools:

| Tool | Repository | Tested revision |
| --- | --- | --- |
| dryer | https://github.com/unclebob/dryer | `66ff6d21a42c04afcad89c78a80066176d1294b0` |
| crapper | https://github.com/unclebob/crapper | `c757ec79a6c15dc815238bbd9c2f4601eb54d3cc` |
| mutator | https://github.com/unclebob/mutator | `830ec7e9c39664d753f8699015bc796df67727b9` |

Clone them into adjacent directories because mutator imports crapper. Create a virtual environment for each checkout and install it with `pip install -e .`. Put the entry points on PATH or under `~/.local/bin/`. The tools download language grammars on first use and are not bundled into the plugin.

| Command | Result |
| --- | --- |
| `npm run quality:dry` | Reports structural duplicates at similarity 0.8 or higher. Read the report: findings do not cause a failing exit code. |
| `npm run quality:crap` | Uses the latest coverage to report complexity and CRAP scores; fails at CRAP 10 or higher. Missing coverage is an error. |
| `npm run quality:mutate` | Runs Node tests for the exporter and Playwright for the UI. Exit code 3 means surviving mutants; 2 means a failed baseline. |

Review surviving mutants before changing code; some are equivalent or affect only scheduling. Do not edit source or tests during a mutation run. Each UI worker rebuilds its own `dist/` and stops at its first failing browser test. The npm command uses `--mutate-all` to avoid reusing old results; include it in direct calls after changing tests.

For a fresh run on one file:

```sh
node scripts/quality.mjs mutator --no-coverage --mutate-all --max-workers 3 --test-command 'node --import tsx --test tests/*.test.ts' src/collector.ts
```

Reports go in ignored `outputs/quality/`. The launcher creates `.metrics`, `coverage`, and `target` symlinks there unless real directories already exist. Chromium may need to run outside a restrictive macOS sandbox.

## Before publishing

1. Run the standard checks above.
2. Test in Figma: Auto Layout, FIXED/HUG/FILL sizing, absolute layers, hidden instance children, mixed text styles, cropped images, SVG, Copy, and both download formats. Change the selection during an export and confirm stale results are discarded. Confirm the design stays unchanged.
3. Confirm that `manifest.json` uses the project's Figma-issued plugin ID, `1703691056848732013`, and points to `dist/code.js` and `dist/ui.html`. Preserve this ID when publishing updates to 2md. If you publish a fork, obtain a separate ID from Figma.
4. Use `assets/cover/cover.png` for the Community cover and `assets/icons/icon-128.png` for the icon. After the listing is approved and publicly accessible, add its link to the README.

Mocked API tests and browser tests do not establish live Figma compatibility.
