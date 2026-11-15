import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readHostMessage } from '../src/bridge';

const read = (pluginMessage: unknown) => readHostMessage({ pluginMessage });

test('bridge accepts each message kind without rewriting payloads', () => {
  const messages = [
    { type: 'selection', selection: { valid: false, message: 'Choose a frame' } },
    {
      type: 'selection',
      selection: { valid: true, id: 'a', name: '', type: 'FRAME', width: 0, height: 2.5 },
    },
    { type: 'progress', requestId: 1, count: 0 },
    { type: 'error', requestId: 1, message: '' },
    {
      type: 'result',
      requestId: 1,
      markdown: '',
      filename: '',
      nodeCount: 0,
      warningCount: 0,
      assets: [
        {
          key: 'a',
          filename: 'a.svg',
          mime: 'image/svg+xml',
          encoding: 'utf8',
          data: '',
          width: 0,
          height: 0.5,
        },
      ],
    },
  ];
  for (const message of messages) assert.equal(read(message), message);
});

test('bridge rejects malformed envelopes, request IDs and counters', () => {
  for (const envelope of [
    null,
    false,
    '',
    1,
    [],
    {},
    { pluginMessage: null },
    { pluginMessage: [] },
  ]) {
    assert.equal(readHostMessage(envelope), null);
  }
  for (const requestId of [
    undefined,
    null,
    '1',
    0,
    -1,
    0.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    assert.equal(read({ type: 'progress', requestId, count: 0 }), null);
  }
  for (const count of [undefined, null, '0', -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(read({ type: 'progress', requestId: 1, count }), null);
  }
  assert.equal(read({ type: 'unknown', requestId: 1 }), null);
  assert.equal(read({ type: 'error', requestId: 1, message: 42 }), null);
});

test('bridge validates selection details only for a valid selection', () => {
  for (const selection of [null, [], {}, { valid: 1 }, { valid: false, message: 1 }]) {
    assert.equal(read({ type: 'selection', selection }), null);
  }
  const selection = { valid: true, id: 'a', name: 'A', type: 'FRAME', width: 1, height: 1 };
  for (const field of ['id', 'name', 'type']) {
    assert.equal(read({ type: 'selection', selection: { ...selection, [field]: 1 } }), null);
  }
  for (const field of ['width', 'height'])
    for (const value of [undefined, null, '1', -1, NaN, Infinity]) {
      assert.equal(read({ type: 'selection', selection: { ...selection, [field]: value } }), null);
    }
});

test('bridge rejects incomplete results and invalid asset dimensions or encodings', () => {
  const result = {
    type: 'result',
    requestId: 1,
    markdown: '',
    filename: 'a.md',
    nodeCount: 1,
    warningCount: 0,
    assets: [],
  };
  for (const field of ['markdown', 'filename', 'nodeCount', 'warningCount', 'assets']) {
    assert.equal(read({ ...result, [field]: undefined }), null);
  }
  const asset = { key: 'a', filename: 'a.svg', mime: 'image/svg+xml', encoding: 'utf8', data: '' };
  for (const field of ['key', 'filename', 'mime', 'encoding', 'data']) {
    assert.equal(read({ ...result, assets: [{ ...asset, [field]: undefined }] }), null);
  }
  for (const field of ['width', 'height'])
    for (const value of [null, '1', -1, NaN, Infinity]) {
      assert.equal(read({ ...result, assets: [{ ...asset, [field]: value }] }), null);
    }
  for (const value of [
    null,
    [],
    { ...asset, encoding: 'base64' },
    { ...asset, data: new Uint8Array() },
  ]) {
    assert.equal(read({ ...result, assets: [value] }), null);
  }
});
