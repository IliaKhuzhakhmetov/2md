import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderMarkdown } from '../src/markdown';
import type { Snapshot, RenderOptions } from '../src/model';

const cases = JSON.parse(
  readFileSync(new URL('./fixtures/export-regressions.json', import.meta.url), 'utf8'),
) as { name: string; snapshot: Snapshot; options: RenderOptions; markdown: string }[];
for (const example of cases) {
  example.snapshot.assets = example.snapshot.assets.map((asset) =>
    asset.encoding === 'binary' ? { ...asset, data: new Uint8Array(asset.data) } : asset,
  );
  test(`preserves the pre-refactor export: ${example.name}`, () => {
    assert.equal(renderMarkdown(example.snapshot, example.options), example.markdown);
  });
}
