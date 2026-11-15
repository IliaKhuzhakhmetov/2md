import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupPlugin } from '../src/main.js';

test('validates selection and exports current data through the message bridge', async () => {
  const messages: any[] = [],
    handlers = new Map<string, Function>();
  const root = { id: '1:1', name: 'Frame', type: 'FRAME', width: 100, height: 100, children: [] };
  const page = { name: 'Page', selection: [], on: () => {}, off: () => {} };
  const api: any = {
    root: { name: 'File' },
    mixed: Symbol(),
    currentPage: page,
    showUI: () => {},
    ui: { postMessage: (m: any) => messages.push(m) },
    on: (key: string, fn: Function) => handlers.set(key, fn),
  };
  setupPlugin(api, '');
  await api.ui.onmessage({ type: 'ready' });
  assert.equal(messages.at(-1).selection.valid, false);
  page.selection = [root] as any;
  handlers.get('selectionchange')!();
  assert.equal(messages.at(-1).selection.valid, true);
  for (const includeInstructions of [undefined, 'false', 1, null]) {
    const count = messages.length;
    await api.ui.onmessage({
      type: 'export',
      requestId: 1,
      includeAssets: false,
      includeInstructions,
    });
    assert.equal(messages.length, count, 'malformed options must not trigger an export');
  }
  await api.ui.onmessage({
    type: 'export',
    requestId: 1,
    includeAssets: false,
    includeInstructions: false,
  });
  assert.equal(messages.at(-1).type, 'result');
  assert.ok(messages.at(-1).markdown.includes('Frame'));
  assert.doesNotMatch(messages.at(-1).markdown, /Instructions for the implementation agent/);
  assert.deepEqual(messages.at(-1).assets, []);
  for (const options of [
    { useIndentation: 'yes' },
    { sizeUnit: 'oops' },
    { remBase: 0 },
    { remBase: Infinity },
  ]) {
    const before = messages.length;
    await api.ui.onmessage({
      type: 'export',
      requestId: 3,
      includeAssets: false,
      includeInstructions: false,
      ...options,
    });
    assert.equal(messages.length, before);
  }
  await api.ui.onmessage({
    type: 'export',
    requestId: 3,
    includeAssets: false,
    includeInstructions: false,
    sizeUnit: 'rem',
    remBase: 20,
  });
  assert.match(messages.at(-1).markdown, /width: 5rem \(source: 100px\)/);
  await api.ui.onmessage({
    type: 'export',
    requestId: 2,
    includeAssets: false,
    includeInstructions: true,
  });
  assert.equal(messages.at(-1).type, 'result');
  assert.match(messages.at(-1).markdown, /Instructions for the implementation agent/);
  assert.equal(api.skipInvisibleInstanceChildren, false);
});

test('rejects mixed selections and cancels exports on a selection change', async () => {
  const messages: any[] = [],
    handlers = new Map<string, Function>();
  let finish: Function;
  const root = {
    id: '1:1',
    name: 'Frame',
    type: 'FRAME',
    children: [],
    getCSSAsync: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  };
  const page: any = { name: 'Page', selection: [root, root], on: () => {}, off: () => {} };
  const api: any = {
    root: { name: 'File' },
    currentPage: page,
    mixed: Symbol(),
    showUI: () => {},
    ui: { postMessage: (m: any) => messages.push(m) },
    on: (key: string, fn: Function) => handlers.set(key, fn),
  };
  setupPlugin(api, '');
  await api.ui.onmessage({
    type: 'export',
    requestId: 1,
    includeAssets: false,
    includeInstructions: false,
  });
  assert.equal(messages.at(-1).type, 'error');
  page.selection = [root];
  const work = api.ui.onmessage({
    type: 'export',
    requestId: 2,
    includeAssets: false,
    includeInstructions: false,
  });
  handlers.get('selectionchange')!();
  finish!({});
  await work;
  assert.equal(messages.at(-1).type, 'error');
  assert.equal(messages.filter((m) => m.type === 'result').length, 0);
});

test('preview does not read media and download transports separate original bytes', async () => {
  const messages: any[] = [];
  let reads = 0;
  const root = {
    id: '1:1',
    name: 'Frame',
    type: 'FRAME',
    width: 100,
    height: 100,
    fills: [{ type: 'IMAGE', imageHash: 'abc' }],
    children: [],
  };
  const page = { name: 'Page', selection: [root], on: () => {}, off: () => {} };
  const api: any = {
    root: { name: 'File' },
    mixed: Symbol(),
    currentPage: page,
    showUI: () => {},
    ui: { postMessage: (m: any) => messages.push(m) },
    on: () => {},
    getImageByHash: () => ({
      getBytesAsync: async () => {
        reads++;
        return new Uint8Array([137, 80, 78, 71]);
      },
      getSizeAsync: async () => ({ width: 1, height: 1 }),
    }),
  };
  setupPlugin(api, '');
  await api.ui.onmessage({
    type: 'export',
    requestId: 1,
    includeAssets: false,
    includeInstructions: false,
  });
  assert.equal(reads, 0);
  assert.deepEqual(messages.at(-1).assets, []);
  await api.ui.onmessage({
    type: 'export',
    requestId: 2,
    includeAssets: true,
    includeInstructions: false,
  });
  assert.equal(reads, 1);
  assert.deepEqual(messages.at(-1).assets[0].data, new Uint8Array([137, 80, 78, 71]));
  assert.match(messages.at(-1).markdown, /assets\/image-abc.png/);
  assert.doesNotMatch(messages.at(-1).markdown, /base64|iVBORw==/);
});
