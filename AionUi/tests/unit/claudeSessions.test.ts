import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  describeSession,
  listClaudeSessions,
  readClaudeHistory,
  readTranscript,
} from '@process/services/claudeSessions';

const ID = '8cd37cd6-2e88-4c8d-847a-7b237ffa9710';
const line = (record: object) => JSON.stringify(record);

describe('describing a session', () => {
  it('prefers the title Claude gave it', () => {
    const lines = [line({ type: 'user', cwd: 'C:\\p', message: { content: 'hello' } }), line({ aiTitle: 'Fix login' })];

    expect(describeSession(lines)).toEqual({ cwd: 'C:\\p', title: 'Fix login' });
  });

  it('otherwise uses the first thing the user typed, not injected blocks', () => {
    const lines = [
      line({ type: 'user', message: { content: '<command-name>x</command-name>' } }),
      line({ type: 'user', message: { content: 'build   the page' } }),
    ];

    expect(describeSession(lines).title).toBe('build the page');
  });

  it('prefers the name the user gave the session', () => {
    const lines = [line({ cwd: 'p', aiTitle: 'Auto' }), line({ type: 'custom-title', customTitle: 'IA ESCRITORIO' })];

    expect(describeSession(lines).title).toBe('IA ESCRITORIO');
  });

  it('survives broken lines', () => {
    expect(describeSession(['{oops', ''])).toEqual({ cwd: '', title: '' });
  });
});

describe('reading the history of a session', () => {
  const at = '2026-01-01T10:00:00.000Z';
  const entry = (type: string, content: unknown, extra: object = {}) =>
    line({ type, timestamp: at, message: { content }, ...extra });

  it('keeps what both sides said, without tools, thinking or injected blocks', () => {
    const messages = readTranscript([
      entry('user', 'please fix'),
      entry('assistant', [{ type: 'thinking', thinking: 'hm' }]),
      entry('assistant', [
        { type: 'text', text: 'done' },
        { type: 'tool_use', name: 'Bash' },
      ]),
      entry('user', [{ type: 'tool_result', content: 'output' }]),
      entry('user', '<command-name>x</command-name>'),
      entry('user', 'summary', { isCompactSummary: true }),
    ]);

    expect(messages.map(({ role, content }) => [role, content])).toEqual([
      ['user', 'please fix'],
      ['assistant', 'done'],
    ]);
  });

  it('keeps the newest part of a very long chat', () => {
    const lines = Array.from({ length: 700 }, (_, i) => entry('user', `m${i}`));

    const messages = readTranscript(lines);

    expect([messages.length, messages.at(-1)?.content]).toEqual([600, 'm699']);
  });

  it('refuses an id that is not a session id', async () => {
    expect(await readClaudeHistory('..\\\\..\\\\secret')).toEqual([]);
  });
});

describe('listing sessions', () => {
  let root: string;

  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'sessions-'));
    await fs.mkdir(path.join(root, 'proj'));
    const content = line({ type: 'user', cwd: 'C:\\proj', message: { content: 'do it' } });
    await fs.writeFile(path.join(root, 'proj', `${ID}.jsonl`), content);
    await fs.writeFile(path.join(root, 'proj', 'notes.jsonl'), content);
    await fs.writeFile(path.join(root, 'proj', '11111111-1111-1111-1111-111111111111.jsonl'), '{}');
  });

  afterAll(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('returns only real sessions that can be recognised and resumed', async () => {
    const sessions = await listClaudeSessions(root);

    expect(sessions.map(({ id, cwd, title }) => [id, cwd, title])).toEqual([[ID, 'C:\\proj', 'do it']]);
  });

  it('returns nothing when Claude Code was never used', async () => {
    expect(await listClaudeSessions(path.join(root, 'missing'))).toEqual([]);
  });
});
