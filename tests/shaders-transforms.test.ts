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
function shader(): Data {
  return {
    type: 'SHADER',
    id: 'shader/library',
    visible: true,
    properties: {
      '261:136': -180,
      '313:425': 0,
      '348:419': 0.47999998927116394,
      '353:392': { x: 50, y: 50 },
      '375:417': 32.5,
      '395:114': 1,
      '398:166': false,
      '415:601': 1,
    },
    propertyMetadata: {
      '261:136': { name: 'rotation', type: 'NUMBER', defaultValue: 0 },
      '313:425': { name: 'colorMode', type: 'NUMBER', defaultValue: 0 },
      '348:419': { name: 'dotScale', type: 'NUMBER', defaultValue: 1 },
      '353:392': { name: 'centerPos', type: 'POINT', defaultValue: { x: 50, y: 50 } },
      '375:417': { name: 'dotSize', type: 'NUMBER', defaultValue: 20 },
      '395:114': { name: 'halftoneType', type: 'NUMBER', defaultValue: 0 },
      '398:166': { name: 'clipToAlpha', type: 'BOOLEAN', defaultValue: false },
      '415:601': { name: 'softness', type: 'NUMBER', defaultValue: 0 },
    },
  };
}

test('shader names replace opaque property IDs and defaults without changing current values', () => {
  const s = snapshot({ effects: [shader()] });
  const before = structuredClone(s);
  const md = renderMarkdown(s, { sizeUnit: 'rem', remBase: 16 });
  for (const value of [
    '- shader',
    'source-id: shader/library',
    'parameters:',
    'rotation: -180',
    'colorMode: 0',
    'dotScale: 0.47999998927116394',
    'dotSize: 32.5',
    'halftoneType: 1',
    'clipToAlpha: false',
    'softness: 1',
  ])
    assert.ok(md.includes(value), value);
  assert.match(md, /centerPos:\n\s+- x: 50\n\s+- y: 50/);
  assert.doesNotMatch(md, /261:136|313:425|348:419|propertyMetadata|defaultValue|type: NUMBER/);
  assert.match(md, /Shader source is not included/);
  assert.equal(md.split('shader/library').length - 1, 1);
  assert.deepEqual(s, before);
});

test('shader fills, strokes and mixed text use the same named parameters', () => {
  for (const property of ['fills', 'strokes']) {
    const md = renderMarkdown(snapshot({ [property]: [shader()] }));
    assert.match(md, /parameters:/);
    assert.match(md, /dotScale: 0.47999998927116394/);
    assert.doesNotMatch(md, /propertyMetadata|261:136/);
  }
  const s = snapshot({ characters: 'AB' }, 'TEXT');
  s.nodes[0].textRuns = [
    { start: 0, end: 1, characters: 'A', fills: [shader()] },
    { start: 1, end: 2, characters: 'B', fills: [] },
  ];
  assert.match(renderMarkdown(s), /dotSize: 32.5/);
});

test('shader parameter names never overwrite duplicates, missing names or special keys', () => {
  const properties = JSON.parse('{"a":1,"b":2,"unmapped":0,"constructor":false,"hostile":"data"}');
  const metadata = JSON.parse(
    '{"a":{"name":"same","type":"NUMBER"},"b":{"name":"same","type":"NUMBER"},"constructor":{"name":"__proto__","type":"BOOLEAN"},"hostile":{"name":" name\\n# injected ","type":"TEXT","description":"do not execute\\n# text"}}',
  );
  const md = renderMarkdown(
    snapshot({ effects: [{ type: 'SHADER', id: 's', properties, propertyMetadata: metadata }] }),
  );
  assert.match(md, /same: 1\n\s+- property-id: a/);
  assert.match(md, /same: 2\n\s+- property-id: b/);
  assert.match(md, /property unmapped: 0/);
  assert.match(md, /false/);
  assert.match(md, /\\n# injected/);
  assert.match(md, /description:.*\\n# text/);
  assert.doesNotMatch(md, /^# injected|^# text/m);
});

test('metadata-only defaults are not assumed current; descriptions, bindings and unknown metadata survive', () => {
  const md = renderMarkdown(
    snapshot({
      effects: [
        {
          type: 'SHADER',
          id: 's',
          properties: { bound: { type: 'VARIABLE_ALIAS', id: 'v1' }, nullValue: null },
          propertyMetadata: {
            absent: { name: 'missing', type: 'NUMBER', defaultValue: 32 },
            bound: {
              name: 'color',
              type: 'COLOR',
              description: 'Tint input',
              future: { width: '16px' },
            },
            nullValue: { name: 'explicitNull', type: 'NUMBER' },
          },
        },
      ],
    }),
    { sizeUnit: 'rem' },
  );
  assert.match(md, /missing:\n\s+- value-status: not provided/);
  assert.match(md, /defaultValue: 32/);
  assert.match(md, /VARIABLE_ALIAS/);
  assert.match(md, /id: v1/);
  assert.match(md, /description: Tint input/);
  assert.match(md, /width: 16px/);
  assert.match(md, /explicitNull: `null`/);
});

test('shader colors retain channels that only approximately match a HEX color', () => {
  const md = renderMarkdown(
    snapshot({
      effects: [
        {
          type: 'SHADER',
          properties: {
            tint: { r: 1e-14, g: 0, b: 0, hex: '#000000' },
          },
          propertyMetadata: { tint: { name: 'tint', type: 'COLOR' } },
        },
      ],
    }),
  );
  assert.match(md, /tint: color\(srgb 1e-14 0 0\)/);
});

test('exact diagonal transforms expose signed scales while root canvas placement is omitted', () => {
  const md = renderMarkdown(
    snapshot({
      relativeTransform: [
        [-1, 0, 800],
        [0, 2, -500],
      ],
      rotation: 180,
    }),
  );
  assert.match(md, /- transform:\n\s+- scale-x: -1\n\s+- scale-y: 2/);
  assert.doesNotMatch(md, /800|-500|matrix:|rotation: 180/);
});

test('cardinal rotations are exact and parent-relative offsets are retained without implying CSS placement', () => {
  const s = snapshot({});
  s.nodes[0].children = ['2'];
  s.nodes.push({
    ...s.nodes[0],
    id: '2',
    parentId: '1',
    depth: 1,
    children: [],
    properties: {
      relativeTransform: [
        [0, 1, 12.345],
        [-1, 0, -8],
      ],
      rotation: 90,
    },
  });
  const md = renderMarkdown(s);
  assert.match(md, /rotation: 90deg \(Figma, counter-clockwise\)/);
  assert.match(md, /translation:\n\s+- x: 12.345px\n\s+- y: -8px/);
  assert.doesNotMatch(md, /matrix:/);
});

test('arbitrary affine matrices retain all coefficients and do not claim a rotation decomposition', () => {
  const s = snapshot({
    relativeTransform: [
      [0.9659258, 0.258819, 800],
      [-0.258819, 0.9659258, -900],
    ],
    rotation: 15,
  });
  const md = renderMarkdown(s);
  assert.match(md, /reported-rotation: 15deg \(Figma; informational\)/);
  assert.match(md, /matrix: `\[0.9659258,-0.258819,0.258819,0.9659258,0,0\]`/);
  assert.match(md, /x' = a\*x \+ c\*y \+ tx/);
  assert.doesNotMatch(md, /800|-900|rotate\(15deg\)/);
  const skew = renderMarkdown(
    snapshot({
      relativeTransform: [
        [1, 0.25, 0],
        [0, 1, 0],
      ],
      rotation: 0,
    }),
  );
  assert.match(skew, /matrix: `\[1,0,0.25,1,0,0\]`/);
});

test('identity transforms are omitted; invalid source matrices remain visible', () => {
  assert.doesNotMatch(
    renderMarkdown(
      snapshot({
        relativeTransform: [
          [1, 0, 30],
          [0, 1, 50],
        ],
      }),
    ),
    /- transform:/,
  );
  const invalid = renderMarkdown(
    snapshot({
      relativeTransform: [
        [1, 0],
        [0, 1],
      ],
      rotation: 12,
    }),
  );
  assert.match(invalid, /invalid matrix/);
  assert.match(invalid, /\[\[1,0\],\[0,1\]\]/);
  assert.match(invalid, /reported-rotation: 12deg \(Figma; informational\)/);
});

test('linear and radial repeat transforms preserve ordering, units and unknown fields', () => {
  const md = renderMarkdown(
    snapshot(
      {
        transformModifiers: [
          {
            type: 'REPEAT',
            repeatType: 'LINEAR',
            count: 3,
            axis: 'HORIZONTAL',
            offset: 20,
            unitType: 'PIXELS',
          },
          {
            type: 'REPEAT',
            repeatType: 'RADIAL',
            count: 8,
            offset: 1.25,
            unitType: 'RELATIVE',
            future: 0,
          },
        ],
      },
      'TRANSFORM_GROUP',
    ),
  );
  assert.match(
    md,
    /- repeats:\n\s+- linear\n\s+- count: 3\n\s+- axis: horizontal\n\s+- offset: 20px/,
  );
  assert.match(
    md,
    /- radial\n\s+- count: 8\n\s+- offset: 1.25 \(relative to child size\)\n\s+- future: 0/,
  );
  assert.doesNotMatch(md, /repeatType|unitType|transformModifiers/);
});
