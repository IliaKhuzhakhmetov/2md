import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectFrame } from '../src/collector';

const root = (properties: Record<string, unknown> = {}) => ({
  id: '1:1',
  name: 'Frame',
  type: 'FRAME',
  width: 100,
  height: 100,
  children: [],
  ...properties,
});
const api = (properties: Record<string, unknown> = {}) => ({
  mixed: Symbol('mixed'),
  root: { name: 'File', documentColorProfile: 'SRGB' },
  currentPage: { name: 'Page' },
  ...properties,
});
const collect = (node: unknown, host: unknown, includeAssets = true) =>
  collectFrame(node as SceneNode, host as PluginAPI, { includeAssets });

test('image signatures retain format, bytes and dimensions, including unknown formats', async () => {
  const cases: [number[], string, string][] = [
    [[137, 80], 'png', 'image/png'],
    [[255, 216], 'jpg', 'image/jpeg'],
    [[71, 73], 'gif', 'image/gif'],
    [[82, 0, 0, 0, 0, 0, 0, 0, 87], 'webp', 'image/webp'],
    [[], 'bin', 'application/octet-stream'],
    [[137, 0], 'bin', 'application/octet-stream'],
    [[0, 80], 'bin', 'application/octet-stream'],
    [[255, 0], 'bin', 'application/octet-stream'],
    [[0, 216], 'bin', 'application/octet-stream'],
    [[71, 0], 'bin', 'application/octet-stream'],
    [[0, 73], 'bin', 'application/octet-stream'],
    [[82], 'bin', 'application/octet-stream'],
    [[0, 0, 0, 0, 0, 0, 0, 0, 87], 'bin', 'application/octet-stream'],
  ];
  for (const [data, extension, mime] of cases) {
    const bytes = new Uint8Array(data);
    const snapshot = await collect(
      root({ fills: [{ type: 'IMAGE', imageHash: 'a:b' }] }),
      api({
        getImageByHash: () => ({
          getBytesAsync: async () => bytes,
          getSizeAsync: async () => ({ width: 0, height: 2.5 }),
        }),
      }),
    );
    assert.deepEqual(snapshot.assets, [
      {
        key: 'image:a:b',
        filename: `image-a-b.${extension}`,
        mime,
        encoding: 'binary',
        data: bytes,
        width: 0,
        height: 2.5,
      },
    ]);
  }
});

test('normalization preserves shared objects, reports cycles and unsupported numeric values', async () => {
  const shared = { value: 0 };
  const circular: Record<string, unknown> = {
    shared,
    again: shared,
    nan: NaN,
    infinite: Infinity,
    absent: undefined,
    callback: () => {},
    flag: true,
    text: '',
    unsupported: 1n,
  };
  circular.self = circular;
  Object.defineProperty(circular, 'broken', {
    enumerable: true,
    get() {
      throw new Error('getter failed');
    },
  });
  const snapshot = await collect(root({ boundVariables: circular }), api(), false);
  assert.deepEqual(snapshot.nodes[0].properties.boundVariables, {
    shared: { value: 0 },
    again: { value: 0 },
    nan: 'NaN',
    infinite: 'Infinity',
    flag: true,
    text: '',
    unsupported: null,
    self: '[CIRCULAR]',
  });
  assert.deepEqual(snapshot.warnings, [
    '1:1.boundVariables.nan: non-finite number',
    '1:1.boundVariables.infinite: non-finite number',
    '1:1.boundVariables.self: circular reference',
    '1:1.boundVariables.broken: getter failed',
  ]);
});

test('text fallback preserves core runs and reports missing fonts in order', async () => {
  let reads = 0;
  const snapshot = await collect(
    root({
      type: 'TEXT',
      hasMissingFont: true,
      getStyledTextSegments: () => {
        if (++reads === 1) throw new Error('unsupported field');
        return [{ start: 0, end: 1, characters: 'A', fontSize: 12 }];
      },
    }),
    api(),
    false,
  );
  assert.deepEqual(snapshot.nodes[0].textRuns, [
    { start: 0, end: 1, characters: 'A', fontSize: 12 },
  ]);
  assert.deepEqual(snapshot.warnings, [
    '1:1: full text runs unavailable (unsupported field). Trying core fields.',
    '1:1: missing font in Figma; font metrics may be substituted.',
  ]);
});

test('instance component and component-set properties are retained', async () => {
  const snapshot = await collect(
    root({
      type: 'INSTANCE',
      getMainComponentAsync: async () => ({
        id: '2:1',
        key: 'component',
        name: 'Button',
        description: '<untrusted>',
        parent: {
          id: '2:0',
          key: 'set',
          name: 'Buttons',
          type: 'COMPONENT_SET',
          componentPropertyDefinitions: { size: { type: 'VARIANT', defaultValue: 'Small' } },
        },
      }),
    }),
    api(),
    false,
  );
  assert.deepEqual(snapshot.nodes[0].mainComponent, {
    id: '2:1',
    key: 'component',
    name: 'Button',
    description: '<untrusted>',
    componentSet: {
      id: '2:0',
      key: 'set',
      name: 'Buttons',
      componentPropertyDefinitions: { size: { type: 'VARIANT', defaultValue: 'Small' } },
    },
  });
});

test('unavailable assets and references remain diagnostics rather than partial data', async () => {
  const snapshot = await collect(
    root({
      fillStyleId: 'style',
      fills: [{ type: 'IMAGE', imageHash: 'missing' }],
      boundVariables: { x: { type: 'VARIABLE_ALIAS', id: 'missing' } },
    }),
    api({
      getStyleByIdAsync: async () => null,
      getImageByHash: () => null,
      variables: { getVariableByIdAsync: async () => null },
    }),
  );
  assert.deepEqual(snapshot.assets, []);
  assert.deepEqual(snapshot.variables, {});
  assert.deepEqual(snapshot.warnings, [
    'Variable missing is unavailable.',
    'Style style is unavailable.',
    'Image missing is unavailable.',
  ]);
});

test('variable alias cycles terminate, preserve modes and resolve for each consumer', async () => {
  const reads: string[] = [];
  const snapshot = await collect(
    root({ boundVariables: { x: { type: 'VARIABLE_ALIAS', id: 'a' } } }),
    api({
      variables: {
        getVariableByIdAsync: async (id: string) => {
          reads.push(id);
          return {
            id,
            variableCollectionId: 'c',
            valuesByMode: { m: { type: 'VARIABLE_ALIAS', id: id === 'a' ? 'b' : 'a' } },
            resolveForConsumer: () => ({ value: 42, resolvedType: 'FLOAT' }),
          };
        },
        getVariableCollectionByIdAsync: async () => ({
          id: 'c',
          modes: [{ modeId: 'm', name: 'Mode' }],
        }),
      },
    }),
    false,
  );
  assert.deepEqual(reads, ['a', 'b']);
  assert.deepEqual(Object.keys(snapshot.variables), ['a', 'b']);
  assert.deepEqual(snapshot.nodes[0].resolvedVariables.a, { value: 42, resolvedType: 'FLOAT' });
  assert.deepEqual(snapshot.warnings, []);
});

test('component failures and absent component sets remain explicit without inventing metadata', async () => {
  for (const component of [
    { id: '2' },
    { id: '2', parent: null },
    { id: '2', parent: { type: 'FRAME' } },
  ]) {
    const snapshot = await collect(
      root({ type: 'INSTANCE', getMainComponentAsync: async () => component }),
      api(),
      false,
    );
    assert.deepEqual(snapshot.nodes[0].mainComponent, { id: '2' });
    assert.deepEqual(snapshot.warnings, []);
  }
  for (const failure of ['missing', 'throw']) {
    const snapshot = await collect(
      root({
        type: 'INSTANCE',
        getMainComponentAsync: async () => {
          if (failure === 'throw') throw new Error('offline');
          return null;
        },
      }),
      api(),
      false,
    );
    assert.equal(snapshot.nodes[0].mainComponent, undefined);
    assert.deepEqual(snapshot.warnings, [
      failure === 'missing'
        ? '1:1: main component is unavailable.'
        : '1:1: main component unavailable: offline',
    ]);
  }
});

test('reference scan ignores empty or mixed styles and deduplicates video diagnostics', async () => {
  const styles: string[] = [];
  const snapshot = await collect(
    root({
      boundVariables: {
        emptyStyleId: '',
        mixedStyleId: 'MIXED',
        numberStyleId: 2,
        realStyleId: 'real',
        videoHash: 'a',
        nested: { videoHash: 'b' },
        empty: { videoHash: '' },
      },
    }),
    api({
      getStyleByIdAsync: async (id: string) => {
        styles.push(id);
        return { id };
      },
    }),
    false,
  );
  assert.deepEqual(styles, ['real']);
  assert.deepEqual(snapshot.styles, { real: { id: 'real' } });
  assert.deepEqual(snapshot.warnings, [
    'Video bytes are not embedded; export the original video separately.',
  ]);
});

test('snapshot version, hierarchy depth and SVG settings preserve the export contract', async () => {
  const snapshot = await collect(
    root({
      children: [
        root({
          id: '1:2',
          type: 'VECTOR',
          exportAsync: async (settings: unknown) => {
            assert.deepEqual(settings, {
              format: 'SVG_STRING',
              svgOutlineText: true,
              svgIdAttribute: true,
            });
            return '<svg/>';
          },
        }),
      ],
    }),
    api(),
  );
  assert.equal(snapshot.schemaVersion, 1);
  assert.deepEqual(
    snapshot.nodes.map((node) => [node.id, node.parentId, node.depth]),
    [
      ['1:1', null, 0],
      ['1:2', '1:1', 1],
    ],
  );
  assert.deepEqual(
    snapshot.assets.map((asset) => asset.data),
    ['<svg/>'],
  );
});

test('omitted properties and incomplete RGB values are not manufactured into colors', async () => {
  const snapshot = await collect(
    root({
      opacity: undefined,
      rotation: () => 1,
      boundVariables: {
        arbitrarySymbol: Symbol('not the mixed sentinel'),
        partial: { r: 1, g: 0 },
        wrongGreen: { r: 1, g: '0', b: 1 },
        wrongRed: { r: null, g: 0, b: 1 },
      },
    }),
    api(),
    false,
  );
  assert.equal('opacity' in snapshot.nodes[0].properties, false);
  assert.equal('rotation' in snapshot.nodes[0].properties, false);
  assert.deepEqual(snapshot.nodes[0].properties.boundVariables, {
    arbitrarySymbol: 'MIXED',
    partial: { r: 1, g: 0 },
    wrongGreen: { r: 1, g: '0', b: 1 },
    wrongRed: { r: null, g: 0, b: 1 },
  });
});

test('failed style, image and variable reads retain their diagnostic context', async () => {
  const snapshot = await collect(
    root({
      fillStyleId: 's',
      fills: [{ type: 'IMAGE', imageHash: 'i' }],
      boundVariables: { x: { type: 'VARIABLE_ALIAS', id: 'v' } },
    }),
    api({
      getStyleByIdAsync: async () => {
        throw new Error('style offline');
      },
      getImageByHash: () => ({
        getBytesAsync: async () => {
          throw new Error('image offline');
        },
      }),
      variables: {
        getVariableByIdAsync: async () => {
          throw new Error('variable offline');
        },
      },
    }),
  );
  assert.deepEqual(snapshot.warnings, [
    'Variable v: variable offline',
    'Style s: style offline',
    'Image i: image offline',
  ]);
  assert.deepEqual(snapshot.assets, []);
});

test('collection and consumer failures do not discard captured variable definitions', async () => {
  for (const missing of [true, false]) {
    const snapshot = await collect(
      root({ boundVariables: { x: { type: 'VARIABLE_ALIAS', id: 'v' } } }),
      api({
        variables: {
          getVariableByIdAsync: async () => ({
            id: 'v',
            variableCollectionId: 'c',
            valuesByMode: { m: 8 },
            resolveForConsumer: () => {
              throw new Error('consumer offline');
            },
          }),
          getVariableCollectionByIdAsync: async () => {
            if (missing) return null;
            throw new Error('collection offline');
          },
        },
      }),
      false,
    );
    assert.deepEqual(snapshot.variables.v.valuesByMode, { m: 8 });
    assert.deepEqual(snapshot.nodes[0].resolvedVariables, {});
    assert.deepEqual(snapshot.warnings, [
      missing ? 'Collection c is unavailable.' : 'Collection c: collection offline',
      '1:1: cannot resolve variable v: consumer offline',
    ]);
  }
});

test('failed core text fallback and opaque media remain visible to the export consumer', async () => {
  const snapshot = await collect(
    root({
      children: [
        root({
          id: '2',
          type: 'TEXT',
          getStyledTextSegments: () => {
            throw new Error('runs offline');
          },
        }),
        root({ id: '3', type: 'WIDGET' }),
      ],
    }),
    api(),
    false,
  );
  assert.deepEqual(snapshot.warnings, [
    '2: full text runs unavailable (runs offline). Trying core fields.',
    '2: text runs unavailable: runs offline',
    '3: WIDGET may require an external source; captured exposed properties only.',
  ]);
  assert.equal(snapshot.nodes.length, 3);
  assert.equal(snapshot.nodes[1].textRuns, undefined);
});
