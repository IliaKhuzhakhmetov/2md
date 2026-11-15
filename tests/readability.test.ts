import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown } from '../src/markdown';
import type { Data, Snapshot } from '../src/model';

function snapshot(properties: Data, type = 'FRAME'): Snapshot {
  return {
    schemaVersion: 1,
    documentColorProfile: 'SRGB',
    file: 'Demo',
    page: 'Page',
    rootId: '1',
    nodes: [
      {
        id: '1',
        name: 'Example',
        type,
        parentId: null,
        depth: 0,
        children: [],
        properties,
        css: {},
        resolvedVariables: {},
      },
    ],
    assets: [],
    styles: {},
    variables: {},
    collections: {},
    warnings: [],
    includeAssets: false,
  };
}

test('ordinary layers separate size, layout and appearance without duplicating root type', () => {
  const s = snapshot({
    width: 320,
    height: 80,
    layoutMode: 'HORIZONTAL',
    itemSpacing: 12,
    paddingTop: 8,
    paddingRight: 16,
    paddingBottom: 8,
    paddingLeft: 16,
    fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, hex: '#FFFFFF' } }],
    cornerRadius: 8,
    visible: false,
    opacity: 0,
  });
  const before = structuredClone(s);
  const md = renderMarkdown(s);
  assert.match(md, /- visible: false\n- size:\n  - width: 320px\n  - height: 80px/);
  assert.match(
    md,
    /- layout:\n  - display: flex\n  - flex-direction: row\n  - gap: 12px\n  - padding: 8px 16px/,
  );
  assert.match(
    md,
    /- appearance:\n  - opacity: 0\n  - border-radius: 8px\n  - background: #FFFFFF/,
  );
  assert.doesNotMatch(md, /- type: Frame/);
  assert.deepEqual(s, before);
});

test('text uses a font block with exact content, units, axes and structured settings', () => {
  const s = snapshot(
    {
      characters: 'Hello\nworld',
      fontName: {
        family: 'Geist',
        style: 'SemiBold',
        variationSettings: { wght: 600, opsz: 14.123456789 },
      },
      fontWeight: 600,
      fontSize: 16,
      lineHeight: { unit: 'PIXELS', value: 24 },
      letterSpacing: { unit: 'PERCENT', value: 2 },
      openTypeFeatures: { liga: true, ss01: false },
      hyperlink: { type: 'URL', value: 'https://example.test/path' },
      textDecoration: 'NONE',
    },
    'TEXT',
  );
  const md = renderMarkdown(s, { sizeUnit: 'rem', remBase: 16 });
  assert.match(md, /- text:\n  - content: `"Hello\\nworld"`\n  - font:\n    - family: Geist/);
  assert.match(md, /    - size: 1rem \(source: 16px\)/);
  assert.match(md, /    - weight: 600/);
  assert.match(md, /    - style: SemiBold/);
  assert.match(md, /    - axes:\n      - opsz: 14.123456789/);
  assert.match(md, /  - line-height: 1.5rem \(source: 24px\)/);
  assert.match(md, /  - letter-spacing: 2%/);
  assert.match(md, /  - opentype-features:\n    - liga: true\n    - ss01: false/);
  assert.match(md, /  - hyperlink:\n    - type: URL\n    - value: https:\/\/example.test\/path/);
  assert.doesNotMatch(
    md,
    /font-family:|font-size:|font-weight:|font-style:|"liga"|text-decoration:/,
  );
});

test('mixed text segments have separate property blocks and keep explicit default overrides', () => {
  const s = snapshot({ characters: 'A😀', fontSize: 'MIXED', paragraphSpacing: 12 }, 'TEXT');
  s.nodes[0].textRuns = [
    {
      start: 0,
      end: 1,
      characters: 'A',
      fontName: { family: 'Geist', style: 'Regular' },
      fontSize: 12,
      paragraphSpacing: 12,
    },
    {
      start: 1,
      end: 3,
      characters: '😀',
      fontName: { family: 'Geist', style: 'Bold' },
      fontSize: 18,
      paragraphSpacing: 0,
    },
  ];
  const md = renderMarkdown(s);
  assert.match(md, /  - mixed-styles: 2 segments\n    - 0:1 `"A"`\n      - font:/);
  assert.match(md, /    - 1:3 `"😀"`\n      - font:/);
  assert.match(md, /      - paragraph-spacing: 0/);
  assert.doesNotMatch(md, / → |; font-|MIXED/);
});

test('mixed text omits inactive defaults while preserving text, styling and diagnostics', () => {
  const defaults: Data = {
    paragraphSpacing: 0,
    paragraphIndent: 0,
    listSpacing: 0,
    indentation: 0,
    textWrapStyle: 'AUTO',
    hyperlink: null,
    openTypeFeatures: {},
    textStyleOverrides: [],
    textDecoration: 'NONE',
    textCase: 'ORIGINAL',
    listOptions: { type: 'NONE' },
    textTruncation: 'DISABLED',
    maxLines: null,
    leadingTrim: 'NONE',
    hangingPunctuation: false,
    hangingList: false,
    letterSpacing: { unit: 'PIXELS', value: 0 },
    textAlignVertical: 'TOP',
    fills: [],
  };
  const s = snapshot({ ...defaults, characters: 'A😀', fontSize: 'MIXED' }, 'TEXT');
  s.nodes[0].textRuns = [
    { ...defaults, start: 0, end: 1, characters: 'A', fontSize: 12 },
    { ...defaults, start: 1, end: 3, characters: '😀', fontSize: 18 },
  ];
  s.warnings.push('Example: unavailable text property');
  const before = structuredClone(s);
  const md = renderMarkdown(s);
  assert.match(
    md,
    /mixed-styles: 2 segments\n    - 0:1 `"A"`\n      - font:\n        - size: 12px\n    - 1:3 `"😀"`\n      - font:\n        - size: 18px/,
  );
  assert.doesNotMatch(
    md,
    /paragraph-spacing:|paragraph-indent:|list-spacing:|indentation:|text-wrap:|hyperlink:|opentype-features:|style-overrides:|text-decoration:|text-case:|list-options:|text-truncation:|max-lines:|leading-trim:|hanging-punctuation:|hanging-list:|letter-spacing:|text-align-vertical:|text-paints:/,
  );
  assert.match(md, /Example: unavailable text property/);
  assert.deepEqual(s, before);
});

test('mixed text keeps neutral values that distinguish a run from the base or another run', () => {
  const active: Data = {
    paragraphSpacing: 12,
    paragraphIndent: 4,
    listSpacing: 8,
    indentation: 1,
    textWrapStyle: 'BALANCE',
    hyperlink: { type: 'URL', value: 'https://example.test' },
    openTypeFeatures: { liga: false },
    textStyleOverrides: [1],
    textDecoration: 'UNDERLINE',
    textCase: 'UPPER',
    listOptions: { type: 'ORDERED' },
    letterSpacing: { unit: 'PIXELS', value: 2 },
    fills: [{ type: 'SOLID', color: { r: 1, g: 0, b: 0 } }],
  };
  const neutral: Data = {
    paragraphSpacing: 0,
    paragraphIndent: 0,
    listSpacing: 0,
    indentation: 0,
    textWrapStyle: 'AUTO',
    hyperlink: null,
    openTypeFeatures: {},
    textStyleOverrides: [],
    textDecoration: 'NONE',
    textCase: 'ORIGINAL',
    listOptions: { type: 'NONE' },
    letterSpacing: { unit: 'PIXELS', value: 0 },
    fills: [],
  };
  for (const activeOnBase of [true, false]) {
    const s = snapshot({ ...(activeOnBase ? active : {}), characters: 'AB' }, 'TEXT');
    s.nodes[0].textRuns = [
      { ...(activeOnBase ? {} : active), start: 0, end: 1, characters: 'A' },
      { ...neutral, start: 1, end: 2, characters: 'B' },
    ];
    const md = renderMarkdown(s);
    const secondRun = md.split('1:2 `"B"`')[1].split('## Export notes')[0];
    for (const field of [
      'paragraph-spacing: 0',
      'paragraph-indent: 0',
      'list-spacing: 0',
      'indentation: 0',
      'text-wrap: AUTO',
      'hyperlink: `null`',
      'opentype-features: `{}`',
      'style-overrides: `[]`',
      'text-decoration: NONE',
      'text-case: ORIGINAL',
      'type: NONE',
      'letter-spacing: 0px',
      'text-paints: `[]`',
    ]) {
      assert.ok(
        secondRun.includes(field),
        `${activeOnBase ? 'base' : 'sibling'} override: ${field}`,
      );
    }
  }
});

test('complex effects are readable, ordered and never duplicate or overwrite each other', () => {
  const s = snapshot({
    effects: [
      { type: 'LAYER_BLUR', visible: true, radius: 4 },
      { type: 'LAYER_BLUR', visible: false, radius: 8 },
      {
        type: 'DROP_SHADOW',
        color: { r: 0, g: 0, b: 0, a: 0.5 },
        offset: { x: 0, y: 2 },
        radius: 4,
        spread: 0,
        blendMode: 'MULTIPLY',
        showShadowBehindNode: true,
      },
      {
        type: 'FUTURE_EFFECT',
        payload: {
          amount: 0,
          enabled: false,
          items: [{ value: null }, { value: 'literal\n# injected' }],
          empty: [],
        },
      },
    ],
  });
  const md = renderMarkdown(s);
  assert.match(md, /- effects:\n\s+- layer-blur\n\s+- filter: blur\(4px\)/);
  assert.equal((md.match(/blur\(4px\)/g) || []).length, 1);
  assert.match(md, /blur\(8px\)/);
  assert.match(md, /visible: false/);
  assert.equal((md.match(/0px 2px 4px 0px/g) || []).length, 1);
  assert.match(md, /blend-mode: MULTIPLY/);
  assert.match(md, /amount: 0/);
  assert.match(md, /enabled: false/);
  assert.match(md, /value: `null`/);
  assert.match(md, /empty: `\[\]`/);
  assert.match(md, /literal\\n# injected/);
  assert.doesNotMatch(md, /effect-details|`\[\{|^# injected/m);
  assert.ok(md.indexOf('blur(4px)') < md.indexOf('blur(8px)'));
  assert.ok(md.indexOf('drop-shadow') < md.indexOf('FUTURE_EFFECT'));
});

test('grid records are nested while numeric matrices and unknown source units stay exact', () => {
  const s = snapshot({
    layoutMode: 'GRID',
    gridRowSizes: [
      { type: 'FIXED', value: 64 },
      { type: 'HUG', metadata: { width: '16px', empty: {}, enabled: false } },
    ],
    relativeTransform: [
      [0.9659258, 0.258819, 10.123456789],
      [-0.258819, 0.9659258, 0],
    ],
  });
  const md = renderMarkdown(s, { sizeUnit: 'rem' });
  assert.match(md, /gridRowSizes:\n\s+- 1:\n\s+- type: FIXED\n\s+- value: 64/);
  assert.match(md, /metadata:\n\s+- width: 16px/);
  assert.match(md, /empty: `\{\}`/);
  assert.match(md, /matrix: `\[0.9659258,-0.258819,0.258819,0.9659258,0,0\]`/);
  assert.doesNotMatch(md, /10.123456789/); // Root canvas translation is intentionally omitted.
});

test('unknown source keys and RGB-shaped records stay literal and cannot break alias lookup', () => {
  const payload = JSON.parse(
    '{"constructor":0,"toString":"literal","__proto__":{"safe":false},"a\\nb":1,"a b":2," vector ":{"r":1,"g":2,"b":3,"a":4}}',
  );
  const s = snapshot({ effects: [{ type: 'toString', constructor: 0, payload }] });
  const md = renderMarkdown(s);
  assert.match(md, /- toString/);
  assert.match(md, /- constructor: 0/);
  assert.match(md, /- toString: literal/);
  assert.match(md, /safe: false/);
  assert.match(md, /- `"a\\nb"`: 1/);
  assert.match(md, /- a b: 2/);
  assert.match(md, /- `" vector "`:\n\s+- r: 1\n\s+- g: 2\n\s+- b: 3\n\s+- a: 4/);
  assert.doesNotMatch(md, /color\(srgb 1 2 3/);
});

test('deep raw metadata is rendered iteratively without truncating the last value', () => {
  let nested: Data = { end: 'preserved' };
  for (let i = 0; i < 1200; i++) nested = { next: nested };
  const md = renderMarkdown(snapshot({ effects: [{ type: 'FUTURE_EFFECT', payload: nested }] }));
  assert.match(md, /end: preserved/);
  assert.equal((md.match(/- next:/g) || []).length, 1200);
});
