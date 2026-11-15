import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import { createArchive } from '../src/archive';
import { readHostMessage } from '../src/bridge';

test('ZIP stores Markdown and original assets without recompressing them', () => {
  const bytes = createArchive('text'.repeat(100), 'frame.md', [
    {
      key: 'a',
      filename: 'a.svg',
      mime: 'image/svg+xml',
      encoding: 'utf8',
      data: '<svg/>'.repeat(100),
    },
  ]);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  let entries = 0;
  while (view.getUint32(offset, true) === 0x04034b50) {
    assert.equal(view.getUint16(offset + 8, true), 0, 'ZIP local header must use the STORE method');
    offset +=
      30 +
      view.getUint16(offset + 26, true) +
      view.getUint16(offset + 28, true) +
      view.getUint32(offset + 18, true);
    entries++;
  }
  assert.equal(entries, 2);
});

test('ZIP contains exact Unicode Markdown, original bytes and separate SVG files', () => {
  const bytes = createArchive('# Фрейм\n[image](assets/image.png)', 'Фрейм.md', [
    {
      key: 'image:a',
      filename: 'image.png',
      mime: 'image/png',
      encoding: 'binary',
      data: new Uint8Array([0, 137, 255, 13, 10]),
    },
    {
      key: 'node:a',
      filename: 'icon.svg',
      mime: 'image/svg+xml',
      encoding: 'utf8',
      data: '<svg>данные</svg>',
    },
  ]);
  const files = unzipSync(bytes);
  assert.deepEqual(Object.keys(files), ['Фрейм.md', 'assets/image.png', 'assets/icon.svg']);
  assert.equal(strFromU8(files['Фрейм.md']), '# Фрейм\n[image](assets/image.png)');
  assert.deepEqual(files['assets/image.png'], new Uint8Array([0, 137, 255, 13, 10]));
  assert.equal(strFromU8(files['assets/icon.svg']), '<svg>данные</svg>');
});

test('ZIP rejects unsafe paths and duplicate names instead of losing files', () => {
  const asset = {
    key: 'node:a',
    filename: '../icon.svg',
    mime: 'image/svg+xml',
    encoding: 'utf8' as const,
    data: '<svg/>',
  };
  assert.throws(() => createArchive('# Frame', 'Frame.md', [asset]));
  asset.filename = 'icon.svg';
  assert.throws(() => createArchive('# Frame', 'Frame.md', [asset, asset]));
});

test('bridge rejects malformed asset payloads and accepts typed binary data', () => {
  const result = {
    type: 'result',
    requestId: 1,
    markdown: '# Frame',
    filename: 'Frame.md',
    nodeCount: 1,
    warningCount: 0,
    assets: [] as unknown[],
  };
  const read = () => readHostMessage({ pluginMessage: result });
  assert.ok(read());
  result.assets = [
    {
      filename: 'image.png',
      key: 'image:a',
      mime: 'image/png',
      encoding: 'binary',
      data: new Uint8Array([1, 2]),
    },
  ];
  assert.ok(read());
  for (const data of ['base64', null, {}, [1, 2]]) {
    (result.assets[0] as any).data = data;
    assert.equal(read(), null);
  }
});
