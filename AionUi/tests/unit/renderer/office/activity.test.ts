/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  activityFromStream,
  appendLogLine,
  LOG_REPEAT_WINDOW_MS,
  MAX_LOG_LINES,
  pushSample,
} from '@renderer/pages/office/Activity/activityFromStream';
import type { OfficeLogLine } from '@renderer/pages/office/Activity/activityFromStream';

describe('activityFromStream', () => {
  it('reads the title of an ACP tool call', () => {
    expect(activityFromStream({ type: 'acp_tool_call', data: { update: { title: 'Read src/auth.ts' } } })).toEqual({
      kind: 'action',
      text: 'Read src/auth.ts',
    });
  });

  it('reads direct tool calls and groups', () => {
    expect(activityFromStream({ type: 'tool_call', data: { name: 'shell', description: 'Run the tests' } })).toEqual({
      kind: 'action',
      text: 'Run the tests',
    });
    expect(activityFromStream({ type: 'tool_call', data: { name: 'shell' } })?.text).toBe('shell');
    expect(activityFromStream({ type: 'tool_group', data: [{ name: 'edit', description: 'Edit a.ts' }] })?.text).toBe(
      'Edit a.ts'
    );
  });

  it('treats streamed text and thinking as writing', () => {
    expect(activityFromStream({ type: 'content', data: 'hello' })).toEqual({ kind: 'writing', text: '' });
    expect(activityFromStream({ type: 'thinking', data: {} })?.kind).toBe('writing');
  });

  it('recognises approval requests and errors', () => {
    expect(activityFromStream({ type: 'acp_permission', data: {} })?.kind).toBe('approval');
    expect(activityFromStream({ type: 'ask', data: {} })?.kind).toBe('approval');
    expect(activityFromStream({ type: 'error', data: 'boom' })).toEqual({ kind: 'error', text: 'boom' });
    expect(activityFromStream({ type: 'error', data: { message: 'bad' } })?.text).toBe('bad');
  });

  it('ignores bookkeeping messages and malformed payloads', () => {
    expect(activityFromStream({ type: 'available_commands', data: [] })).toBeNull();
    expect(activityFromStream({ type: 'acp_tool_call', data: null })).toBeNull();
    expect(activityFromStream({ type: 'acp_tool_call', data: { update: { title: '   ' } } })).toBeNull();
    expect(activityFromStream({ type: 'tool_group', data: [] })).toBeNull();
    expect(activityFromStream({ type: 'tool_call', data: 'oops' })).toBeNull();
  });

  it('flattens and cuts long text', () => {
    const result = activityFromStream({ type: 'tool_call', data: { name: `a\n\n  b ${'x'.repeat(200)}` } });

    expect(result?.text.startsWith('a b ')).toBe(true);
    expect(result?.text.length).toBe(91);
    expect(result?.text.endsWith('…')).toBe(true);
  });
});

const line = (at: number, owner = 'claude', text = 'Read a'): Omit<OfficeLogLine, 'id'> => ({
  at,
  owner,
  activity: { kind: 'action', text },
});

describe('appendLogLine', () => {
  it('adds lines in order with their ids', () => {
    const log = appendLogLine(appendLogLine([], line(0), 1), line(5000, 'codex', 'Run b'), 2);

    expect(log.map((item) => [item.id, item.owner])).toEqual([
      [1, 'claude'],
      [2, 'codex'],
    ]);
  });

  it('drops a quick repeat of the same agent doing the same thing', () => {
    const first = appendLogLine([], line(0), 1);

    expect(appendLogLine(first, line(LOG_REPEAT_WINDOW_MS - 1), 2)).toBe(first);
    expect(appendLogLine(first, line(LOG_REPEAT_WINDOW_MS + 1), 2)).toHaveLength(2);
  });

  it('keeps a repeat when another agent spoke in between, per agent', () => {
    const log = appendLogLine(appendLogLine([], line(0, 'claude'), 1), line(100, 'codex'), 2);

    expect(appendLogLine(log, line(200, 'claude'), 3)).toBe(log);
    expect(appendLogLine(log, line(200, 'codex', 'Other'), 3)).toHaveLength(3);
  });

  it('keeps only the most recent lines', () => {
    let log: readonly OfficeLogLine[] = [];
    for (let i = 0; i < MAX_LOG_LINES + 10; i += 1) log = appendLogLine(log, line(i * 10_000, 'claude', `t${i}`), i);

    expect(log).toHaveLength(MAX_LOG_LINES);
    expect(log.at(-1)?.activity.text).toBe(`t${MAX_LOG_LINES + 9}`);
  });
});

describe('pushSample', () => {
  it('keeps the newest samples', () => {
    expect(pushSample([1, 2, 3], 4, 3)).toEqual([2, 3, 4]);
    expect(pushSample([], 1, 3)).toEqual([1]);
  });
});
