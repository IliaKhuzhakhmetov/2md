import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown } from '../src/markdown';
import type { Data, Layer, Snapshot, RenderOptions } from '../src/model';

function render(
  properties: Data,
  overrides: Partial<Layer> = {},
  options: RenderOptions = {},
): string {
  const snapshot: Snapshot = {
    schemaVersion: 1,
    documentColorProfile: 'SRGB',
    file: 'File',
    page: 'Page',
    rootId: '1',
    nodes: [
      {
        id: '1',
        name: 'Frame',
        type: 'FRAME',
        parentId: null,
        depth: 0,
        children: [],
        properties,
        css: {},
        resolvedVariables: {},
        ...overrides,
      },
    ],
    assets: [],
    styles: {},
    variables: {},
    collections: {},
    warnings: [],
    includeAssets: false,
  };
  return renderMarkdown(snapshot, options);
}

test('auto layout preserves wrapping, partial padding, stroke layout and reverse paint order', () => {
  const md = render({
    layoutMode: 'HORIZONTAL',
    layoutWrap: 'WRAP',
    paddingTop: 0,
    paddingLeft: 3,
    counterAxisSpacing: 7,
    counterAxisAlignContent: 'SPACE_BETWEEN',
    strokesIncludedInLayout: true,
    itemReverseZIndex: true,
  });
  for (const field of [
    'flex-direction: row',
    'flex-wrap: wrap',
    'padding-top: 0px',
    'padding-left: 3px',
    'cross-axis-gap: 7px',
    'align-content: `"SPACE_BETWEEN"`',
    'stroke-in-layout: true',
    'reverse-z-order: true',
  ])
    assert.ok(md.includes(field), field);
  assert.doesNotMatch(md, /padding-right|padding-bottom/);
});

test('rotation without a matrix is reported only for a nonzero numeric angle', () => {
  assert.match(render({ rotation: 30 }), /rotation: 30deg \(Figma, counter-clockwise\)/);
  for (const rotation of [0, '30', null]) assert.doesNotMatch(render({ rotation }), /- rotation:/);
});

test('effect compaction retains unusual blur and offset metadata', () => {
  assert.match(
    render({ effects: [{ type: 'BACKGROUND_BLUR', radius: 4 }] }),
    /backdrop-filter: blur\(4px\)/,
  );
  assert.match(
    render({ effects: [{ type: 'LAYER_BLUR', radius: 3, blurType: 'NORMAL' }] }),
    /filter: blur\(3px\)/,
  );
  const md = render({
    effects: [
      { type: 'LAYER_BLUR', radius: 3, blurType: 'PROGRESSIVE' },
      {
        type: 'DROP_SHADOW',
        radius: 2,
        color: { r: 0, g: 0, b: 0 },
        offset: { x: 1, y: 2, extra: 9 },
      },
      { type: 'INNER_SHADOW', radius: 2, color: { r: 0, g: 0, b: 0 }, offset: { x: 1, y: 2 } },
    ],
  });
  assert.match(md, /blur-type: PROGRESSIVE/);
  assert.match(md, /extra: 9/);
  assert.match(md, /box-shadow: inset 1px 2px 2px 0px color\(srgb 0 0 0\)/);
});

test('text run compaction requires exact coverage and matching characters', () => {
  const run = { start: 0, end: 2, characters: 'Hi', fontSize: 18 };
  assert.doesNotMatch(
    render({ characters: 'Hi' }, { type: 'TEXT', textRuns: [run] }),
    /mixed-styles/,
  );
  for (const changed of [{ start: 1 }, { end: 1 }, { characters: 'No' }]) {
    assert.match(
      render({ characters: 'Hi' }, { type: 'TEXT', textRuns: [{ ...run, ...changed }] }),
      /mixed-styles: 1 segments/,
    );
  }
  assert.doesNotMatch(render({ characters: '' }, { type: 'TEXT', textRuns: [] }), /mixed-styles/);
});

test('non-finite matrix coefficients remain invalid instead of being presented as transforms', () => {
  for (const coefficient of [NaN, Infinity, -Infinity]) {
    const md = render({
      relativeTransform: [
        [coefficient, 0, 0],
        [0, 1, 0],
      ],
    });
    assert.match(md, /invalid matrix; original source retained/);
    assert.doesNotMatch(md, /- matrix:/);
  }
});

test('invalid rem bases are rejected before any converted output is produced', () => {
  for (const remBase of [NaN, Infinity, -Infinity, 0, -1]) {
    assert.throws(
      () => render({ width: 16 }, {}, { sizeUnit: 'rem', remBase }),
      /positive finite number/,
    );
  }
});
