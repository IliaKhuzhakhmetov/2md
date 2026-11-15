import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupPlugin } from '../src/main';
import { collectFrame } from '../src/collector';

function host() {
  const root: any = { id: '1', name: 'Frame', type: 'FRAME', width: 10, height: 10, children: [] };
  const messages: any[] = [];
  let uiOptions: unknown;
  const api: any = {
    root: { name: 'File' },
    currentPage: { name: 'Page', selection: [root], on() {}, off() {} },
    mixed: Symbol(),
    on() {},
    showUI(_html: string, options: unknown) {
      uiOptions = options;
    },
    ui: {
      postMessage(message: unknown) {
        messages.push(message);
      },
    },
  };
  setupPlugin(api, 'test html');
  return { api, root, messages, uiOptions };
}

test('truthy primitive host messages are ignored without throwing', async () => {
  const h = host();
  for (const value of [true, 1, 'message', Symbol('message'), 1n]) await h.api.ui.onmessage(value);
  assert.deepEqual(h.messages, []);
});

test('plugin requests Figma theme colors for its fixed-size local UI', () => {
  assert.deepEqual(host().uiOptions, { width: 480, height: 720, themeColors: true, title: '2md' });
});

test('an empty current selection produces the cancellation diagnostic, not a property access error', async () => {
  const h = host();
  let finish!: (css: {}) => void;
  h.root.getCSSAsync = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const work = h.api.ui.onmessage({
    type: 'export',
    requestId: 1,
    includeAssets: false,
    includeInstructions: false,
  });
  h.api.currentPage.selection = [];
  finish({});
  await work;
  assert.deepEqual(h.messages.at(-1), {
    type: 'error',
    requestId: 1,
    message: 'Selection or document changed. Export again.',
  });
});

test(
  'collector yields to the event loop after 25 layers with no extra timer delay',
  { timeout: 2000 },
  async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const h = host();
    h.root.children = Array.from({ length: 25 }, (_, i) => ({
      id: `2:${i}`,
      name: 'Child',
      type: 'RECTANGLE',
    }));
    let reached!: () => void;
    const atBoundary = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const progress: number[] = [];
    const work = collectFrame(h.root, h.api, {
      includeAssets: false,
      onProgress(count) {
        progress.push(count);
        if (count === 25) reached();
      },
    });
    await atBoundary;
    assert.equal(progress.length, 25);
    t.mock.timers.tick(0);
    const snapshot = await work;
    assert.equal(progress.length, 26);
    assert.equal(snapshot.nodes.length, 26);
  },
);
