import { build } from 'esbuild';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page, TestInfo } from '@playwright/test';

const enabled = process.env.COVERAGE_UI === '1';
const bundlePath = resolve('outputs/quality/ui-coverage.js');

export async function pluginHtml(): Promise<string> {
  const html = await readFile('dist/ui.html', 'utf8');
  if (!enabled) return html;
  const result = await build({
    entryPoints: ['src/ui.ts'],
    bundle: true,
    format: 'iife',
    target: 'es2020',
    sourcemap: 'inline',
    outfile: bundlePath,
    write: false,
  });
  // c8 filters mapped paths before resolving them; absolute sources avoid silently
  // dropping the browser's function/branch ranges while retaining line defaults.
  const source = result.outputFiles[0].text
    .replace(/sourceMappingURL=data:application\/json;base64,([A-Za-z0-9+/=]+)/, (_, encoded) => {
      const map = JSON.parse(Buffer.from(encoded, 'base64').toString());
      map.sources = map.sources.map((path: string) => resolve(dirname(bundlePath), path));
      return `sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString('base64')}`;
    })
    .replace(/<\/script/gi, '<\\/script');
  if (enabled) {
    await mkdir('outputs/quality', { recursive: true });
    await writeFile(bundlePath, source);
  }
  return html.replace(/<script>[\s\S]*?<\/script>/, () => `<script>${source}</script>`);
}

export async function startCoverage(page: Page): Promise<void> {
  if (enabled)
    await page.coverage.startJSCoverage({ resetOnNavigation: false, reportAnonymousScripts: true });
}

export async function stopCoverage(page: Page, info: TestInfo): Promise<void> {
  if (!enabled) return;
  const entries = await page.coverage.stopJSCoverage();
  const result = entries
    .filter((entry) => entry.source?.includes('// src/ui.ts'))
    .map((entry) => ({
      scriptId: entry.scriptId,
      url: pathToFileURL(bundlePath).href,
      functions: entry.functions,
    }));
  if (result.length !== 1) throw new Error(`Expected one covered UI bundle, got ${result.length}.`);
  const directory = process.env.NODE_V8_COVERAGE!;
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, `browser-${info.testId}-${info.retry}.json`),
    JSON.stringify({ result }),
  );
}
