import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupPlugin } from '../src/main';

function harness() {
  const messages: any[] = [];
  const events = new Map<string, () => void>();
  const pageEvents = new Map<string, () => void>();
  const root: any = {
    id: '1:1',
    type: 'FRAME',
    name: 'Frame',
    width: 100,
    height: 100,
    children: [],
  };
  const page: any = {
    name: 'Page',
    selection: [root],
    on: (key: string, fn: () => void) => pageEvents.set(key, fn),
    off: (key: string) => pageEvents.delete(key),
  };
  const api: any = {
    root: { name: 'File' },
    currentPage: page,
    mixed: Symbol(),
    showUI() {},
    ui: { postMessage: (m: unknown) => messages.push(m) },
    on: (key: string, fn: () => void) => events.set(key, fn),
  };
  setupPlugin(api, '');
  const send = (raw: unknown) => api.ui.onmessage(raw);
  const request = {
    type: 'export',
    requestId: 1,
    includeAssets: false,
    includeInstructions: false,
  };
  return { api, root, page, events, pageEvents, messages, send, request };
}

test('plugin ignores malformed requests and rejects unsupported selections without starting work', async () => {
  const h = harness();
  for (const raw of [null, 0, '', {}, [], { type: 'unknown' }]) await h.send(raw);
  for (const field of ['requestId', 'includeAssets', 'includeInstructions']) {
    for (const value of [undefined, null, 'true', -1, 0.5, Infinity, NaN])
      await h.send({ ...h.request, [field]: value });
  }
  for (const options of [
    { requestId: 0 },
    { requestId: Number.MAX_SAFE_INTEGER + 1 },
    { remBase: '16' },
    { remBase: null },
    { remBase: NaN },
  ])
    await h.send({ ...h.request, ...options });
  assert.deepEqual(h.messages, []);
  h.root.type = 'TEXT';
  await h.send(h.request);
  assert.deepEqual(h.messages, [
    { type: 'error', requestId: 1, message: 'Select a frame, component or instance.' },
  ]);
});

test('busy exports reject overlapping requests, then release the lock after completion', async () => {
  const h = harness();
  let finish!: (css: {}) => void;
  h.root.getCSSAsync = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const first = h.send(h.request);
  await h.send({ ...h.request, requestId: 2 });
  assert.deepEqual(h.messages.at(-1), {
    type: 'error',
    requestId: 2,
    message: 'An export is already running.',
  });
  finish({});
  await first;
  assert.equal(h.messages.at(-1).type, 'result');
  h.root.getCSSAsync = async () => ({});
  await h.send({ ...h.request, requestId: 3 });
  assert.equal(h.messages.at(-1).requestId, 3);
  assert.equal(h.messages.at(-1).type, 'result');
});

test('changing pages detaches the old listener, publishes the new selection and cancels pending work', async () => {
  const h = harness();
  let finish!: (css: {}) => void;
  h.root.getCSSAsync = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const work = h.send(h.request);
  const nextEvents = new Map<string, () => void>();
  h.api.currentPage = {
    name: 'Next',
    selection: [],
    on: (key: string, fn: () => void) => nextEvents.set(key, fn),
    off() {},
  };
  h.events.get('currentpagechange')!();
  assert.equal(h.pageEvents.has('nodechange'), false);
  assert.equal(nextEvents.has('nodechange'), true);
  assert.equal(h.messages.at(-1).selection.valid, false);
  finish({});
  await work;
  assert.equal(h.messages.at(-1).type, 'error');
  assert.equal(
    h.messages.some((message) => message.type === 'result'),
    false,
  );
});

test('progress preserves first-layer and twenty-layer reporting intervals', async () => {
  const h = harness();
  h.root.children = Array.from({ length: 40 }, (_, i) => ({
    ...h.root,
    id: `2:${i}`,
    children: [],
  }));
  await h.send(h.request);
  assert.deepEqual(
    h.messages.filter((m) => m.type === 'progress').map((m) => m.count),
    [1, 20, 40],
  );
  assert.equal(h.messages.at(-1).nodeCount, 41);
});

test('fractional positive rem bases remain valid and empty selections during collection cancel', async () => {
  const h = harness();
  await h.send({ ...h.request, sizeUnit: 'rem', remBase: 0.5 });
  assert.equal(h.messages.at(-1).type, 'result');
  assert.match(h.messages.at(-1).markdown, /width: 200rem/);
  let finish!: (css: {}) => void;
  h.root.getCSSAsync = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const work = h.send({ ...h.request, requestId: 2 });
  h.page.selection = [];
  finish({});
  await work;
  assert.equal(h.messages.at(-1).type, 'error');
});

test('removing a root during collection cancels even without a host change event', async () => {
  const h = harness();
  let finish!: (css: {}) => void;
  h.root.getCSSAsync = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const work = h.send(h.request);
  h.root.removed = true;
  finish({});
  await work;
  assert.equal(h.messages.at(-1).type, 'error');
  assert.equal(
    h.messages.some((m) => m.type === 'result'),
    false,
  );
});
