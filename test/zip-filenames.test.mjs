import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.resolve(__dirname, '..', 'index.html');

function loadZipHelpers(filePath) {
  const html = fs.readFileSync(filePath, 'utf8');
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>\s*<\/body>/);
  assert.ok(scriptMatch, `Could not locate inline <script> in ${filePath}`);
  const src = scriptMatch[1];

  const extractFn = (name) => {
    const start = src.indexOf(`function ${name}(`);
    assert.ok(start !== -1, `Missing function ${name} in ${filePath}`);
    let depth = 0;
    let opened = false;
    for (let i = start; i < src.length; i++) {
      if (src[i] === '{') {
        depth++;
        opened = true;
      } else if (src[i] === '}') {
        depth--;
        if (opened && depth === 0) return src.slice(start, i + 1);
      }
    }
    throw new Error(`Unterminated function ${name}`);
  };

  const crcMatch = src.match(/const CRC_TABLE = \([\s\S]*?\)\(\);/);
  assert.ok(crcMatch, 'Missing CRC_TABLE');

  const code = `
    ${crcMatch[0]}
    ${extractFn('toIso')}
    ${extractFn('extractChatGptText')}
    ${extractFn('parseChatGptItem')}
    ${extractFn('crc32')}
    ${extractFn('sanitizeFilename')}
    ${extractFn('assignUniqueZipFilenames')}
    ${extractFn('buildZipBlob')}
    ({ sanitizeFilename, assignUniqueZipFilenames, buildZipBlob, parseChatGptItem })
  `;
  return vm.runInNewContext(code, { TextEncoder, Uint8Array, Uint32Array, ArrayBuffer, DataView, Blob, Set, Date, Number, Object, Array, String, Infinity });
}

function parseZipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder('utf-8');
  const entries = [];
  let pos = 0;
  while (pos + 30 <= bytes.length && view.getUint32(pos, true) === 0x04034b50) {
    const nameLen = view.getUint16(pos + 26, true);
    const extraLen = view.getUint16(pos + 28, true);
    const dataLen = view.getUint32(pos + 18, true);
    const nameStart = pos + 30;
    const dataStart = nameStart + nameLen + extraLen;
    entries.push({
      name: dec.decode(bytes.subarray(nameStart, nameStart + nameLen)),
      content: dec.decode(bytes.subarray(dataStart, dataStart + dataLen)),
    });
    pos = dataStart + dataLen;
  }
  return entries;
}

test('three same-day chats titled Release Notes, Release Notes, Release Notes-2 produce 3 unique ZIP entries', async () => {
  const { sanitizeFilename, buildZipBlob } = loadZipHelpers(htmlPath);
  const inputs = [
    { title: 'Release Notes', content: '# Release Notes (first)\n' },
    { title: 'Release Notes', content: '# Release Notes (second)\n' },
    { title: 'Release Notes-2', content: '# Release Notes-2 (third)\n' },
  ].map((item, idx) => ({
    name: sanitizeFilename(item.title, '2026-11-30', idx),
    content: item.content,
  }));

  const blob = buildZipBlob(inputs);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const entries = parseZipEntries(bytes);

  assert.equal(entries.length, 3);
  const names = entries.map((e) => e.name);
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, 3, `Duplicate ZIP entries: ${names.join(', ')}`);
  assert.deepEqual(names, [
    '2026-11-30-Release-Notes.md',
    '2026-11-30-Release-Notes-2.md',
    '2026-11-30-Release-Notes-2-2.md',
  ]);
  assert.deepEqual(
    entries.map((e) => e.content),
    ['# Release Notes (first)\n', '# Release Notes (second)\n', '# Release Notes-2 (third)\n']
  );
});

test('reverse ordering (Release Notes-2, Release Notes, Release Notes) skips already-assigned -2 suffix', async () => {
  const { sanitizeFilename, buildZipBlob } = loadZipHelpers(htmlPath);
  const inputs = [
    { title: 'Release Notes-2', content: 'A' },
    { title: 'Release Notes', content: 'B' },
    { title: 'Release Notes', content: 'C' },
  ].map((item, idx) => ({
    name: sanitizeFilename(item.title, '2026-11-30', idx),
    content: item.content,
  }));

  const blob = buildZipBlob(inputs);
  const entries = parseZipEntries(new Uint8Array(await blob.arrayBuffer()));

  assert.deepEqual(
    entries.map((e) => e.name),
    [
      '2026-11-30-Release-Notes-2.md',
      '2026-11-30-Release-Notes.md',
      '2026-11-30-Release-Notes-3.md',
    ]
  );
  assert.deepEqual(entries.map((e) => e.content), ['A', 'B', 'C']);
});

test('case-insensitive filename collisions are deduplicated for macOS/Windows Obsidian vaults', async () => {
  const { sanitizeFilename, buildZipBlob } = loadZipHelpers(htmlPath);
  const inputs = [
    { title: 'Release Notes', content: '1' },
    { title: 'release notes', content: '2' },
    { title: 'RELEASE NOTES-2', content: '3' },
  ].map((item, idx) => ({
    name: sanitizeFilename(item.title, '2026-11-30', idx),
    content: item.content,
  }));

  const blob = buildZipBlob(inputs);
  const entries = parseZipEntries(new Uint8Array(await blob.arrayBuffer()));

  assert.equal(entries.length, 3);
  const lowerNames = entries.map((e) => e.name.toLowerCase());
  assert.equal(new Set(lowerNames).size, 3, `Case-insensitive collision: ${entries.map((e) => e.name).join(', ')}`);
});

test('same-day same-title collisions with sourceId use order-independent 8-char sourceId suffix while non-colliding names stay clean', async () => {
  const { sanitizeFilename, buildZipBlob } = loadZipHelpers(htmlPath);
  const forward = [
    { title: 'Postgres Checklist', content: 'unique', sourceId: 'deadbeef-1111-2222' },
    { title: 'New Chat', content: 'chat-A', sourceId: 'A1B2-C3D4-9999' },
    { title: 'new chat', content: 'chat-B', sourceId: '9f8e-7d6c-0000' },
  ].map((item, idx) => ({
    name: sanitizeFilename(item.title, '2026-12-14', idx),
    content: item.content,
    sourceId: item.sourceId,
  }));

  const reverse = [forward[0], forward[2], forward[1]];

  const entriesFwd = parseZipEntries(new Uint8Array(await buildZipBlob(forward).arrayBuffer()));
  const entriesRev = parseZipEntries(new Uint8Array(await buildZipBlob(reverse).arrayBuffer()));

  const mapByContent = (entries) => Object.fromEntries(entries.map((e) => [e.content, e.name]));
  assert.deepEqual(mapByContent(entriesFwd), {
    unique: '2026-12-14-Postgres-Checklist.md',
    'chat-A': '2026-12-14-New-Chat-a1b2c3d4.md',
    'chat-B': '2026-12-14-new-chat-9f8e7d6c.md',
  });
  assert.deepEqual(mapByContent(entriesRev), mapByContent(entriesFwd));
});

test('parseChatGptItem bridges through hidden/tool/context nodes missing is_visually_hidden_from_conversation while omitting them from output', () => {
  const { parseChatGptItem } = loadZipHelpers(htmlPath);
  const item = {
    id: 'conv-hidden-1',
    title: 'Tool & Context Bridge Test',
    current_node: 'n6',
    mapping: {
      root: { id: 'root', parent: null, children: ['n1'], message: null },
      n1: {
        id: 'n1',
        parent: 'root',
        children: ['n2'],
        message: {
          author: { role: 'user' },
          content: { content_type: 'user_editable_context', parts: ['Custom profile context'] },
          metadata: { is_user_system_message: true },
        },
      },
      n2: {
        id: 'n2',
        parent: 'n1',
        children: ['n3'],
        message: {
          author: { role: 'user' },
          create_time: 1700000001,
          content: { content_type: 'text', parts: ['Compute 2+2'] },
        },
      },
      n3: {
        id: 'n3',
        parent: 'n2',
        children: ['n4'],
        message: {
          author: { role: 'assistant' },
          recipient: 'python',
          create_time: 1700000002,
          content: { content_type: 'code', text: 'print(2 + 2)' },
        },
      },
      n4: {
        id: 'n4',
        parent: 'n3',
        children: ['n5'],
        message: {
          author: { role: 'tool' },
          create_time: 1700000003,
          content: { content_type: 'execution_output', text: '4' },
        },
      },
      n5: {
        id: 'n5',
        parent: 'n4',
        children: ['n6'],
        message: {
          author: { role: 'assistant' },
          recipient: 'all',
          create_time: 1700000004,
          content: { content_type: 'reasoning_recap', parts: ['Thought for 3 seconds'] },
        },
      },
      n6: {
        id: 'n6',
        parent: 'n5',
        children: [],
        message: {
          author: { role: 'assistant' },
          recipient: 'all',
          create_time: 1700000005,
          content: { content_type: 'text', parts: ['The answer is 4.'] },
        },
      },
    },
  };

  const parsed = parseChatGptItem(item, 0);
  assert.equal(parsed.branchInferred, false);
  assert.deepEqual(
    Array.from(parsed.messages, (m) => [m.role, m.text]),
    [
      ['User', 'Compute 2+2'],
      ['Assistant', 'The answer is 4.'],
    ]
  );
});
