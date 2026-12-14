/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import type { TMessage } from '@/common/chat/chatLib';
import { buildReport, clipText, MAX_RESULT_CHARS } from '@renderer/pages/office/Report/buildReport';
import {
  countUnread,
  latestReportByOwner,
  markReportRead,
  MAX_REPORTS,
  parseStoredReports,
  upsertReport,
} from '@renderer/pages/office/Report/reportList';
import { formatRelativeTime, formatReportMarkdown, toExcerpt } from '@renderer/pages/office/Report/reportText';
import type { ReportLabels } from '@renderer/pages/office/Report/reportText';
import type { OfficeReport } from '@renderer/pages/office/Report/reportTypes';

let seq = 0;
const text = (position: 'left' | 'right', content: string, extra: Partial<TMessage> = {}): TMessage =>
  ({
    id: `m${(seq += 1)}`,
    conversation_id: 'c1',
    type: 'text',
    position,
    created_at: seq * 10,
    content: { content },
    ...extra,
  }) as TMessage;

const acpTool = (title: string): TMessage =>
  ({
    id: `m${(seq += 1)}`,
    conversation_id: 'c1',
    type: 'acp_tool_call',
    created_at: seq * 10,
    content: {
      update: { sessionUpdate: 'tool_call', tool_call_id: `t${seq}`, status: 'completed', title, kind: 'read' },
    },
  }) as TMessage;

const base = {
  conversation_id: 'c1',
  turn_id: 'turn-1',
  backend: 'claude',
  finished_at: 5000,
  state: 'ai_waiting_input',
};

const makeReport = (overrides: Partial<OfficeReport> = {}): OfficeReport => ({
  id: 'c1:turn-1',
  conversation_id: 'c1',
  turn_id: 'turn-1',
  backend: 'claude',
  finished_at: 1000,
  status: 'done',
  request: 'do it',
  result: 'done',
  actions: [],
  action_count: 0,
  read: false,
  ...overrides,
});

describe('buildReport', () => {
  it('builds request, actions and result from the last task only', () => {
    const messages = [
      text('right', 'old task'),
      text('left', 'old answer'),
      text('right', 'fix the login bug'),
      acpTool('Read auth.ts'),
      acpTool('Edit auth.ts'),
      acpTool('Read auth.ts'),
      text('left', 'Fixed. The token was expiring early.'),
    ];

    const report = buildReport({ ...base, messages });

    expect(report).toMatchObject({
      id: 'c1:turn-1',
      status: 'done',
      request: 'fix the login bug',
      result: 'Fixed. The token was expiring early.',
      actions: ['Read auth.ts', 'Edit auth.ts'],
      action_count: 3,
      read: false,
    });
  });

  it('uses the last agent text as the result and ignores hidden messages', () => {
    const messages = [
      text('right', 'secret rules', { hidden: true }),
      text('right', 'summarize this'),
      text('left', 'working on it'),
      text('left', 'hidden thought', { hidden: true }),
      text('left', 'Here is the summary.'),
    ];

    const report = buildReport({ ...base, messages });

    expect(report?.request).toBe('summarize this');
    expect(report?.result).toBe('Here is the summary.');
  });

  it('puts messages in order even when the API returns newest first', () => {
    const asked = text('right', 'question');
    const answered = text('left', 'answer');

    const report = buildReport({ ...base, messages: [answered, asked] });

    expect(report?.request).toBe('question');
    expect(report?.result).toBe('answer');
  });

  it('returns null when the boss asked nothing', () => {
    expect(buildReport({ ...base, messages: [text('left', 'unprompted')] })).toBeNull();
  });

  it('keeps the task but leaves the result empty when the agent wrote no text', () => {
    const report = buildReport({ ...base, messages: [text('right', 'run it'), acpTool('Run tests')] });

    expect(report?.result).toBe('');
    expect(report?.actions).toEqual(['Run tests']);
  });

  it('maps failed and stopped turns to their status', () => {
    const messages = [text('right', 'go')];

    expect(buildReport({ ...base, state: 'error', messages })?.status).toBe('error');
    expect(buildReport({ ...base, state: 'stopped', messages })?.status).toBe('stopped');
  });

  it('cuts very long results', () => {
    const report = buildReport({
      ...base,
      messages: [text('right', 'go'), text('left', 'x'.repeat(MAX_RESULT_CHARS + 50))],
    });

    expect(report?.result.length).toBe(MAX_RESULT_CHARS + 1);
    expect(report?.result.endsWith('…')).toBe(true);
  });
});

describe('clipText', () => {
  it('leaves short text alone', () => {
    expect(clipText('abc', 5)).toBe('abc');
  });
});

describe('report list', () => {
  it('keeps the newest first and removes duplicates, keeping the read flag', () => {
    const first = makeReport({ id: 'a', finished_at: 100, read: true });
    const second = makeReport({ id: 'b', finished_at: 200 });

    const list = upsertReport(upsertReport([], first), second);
    const again = upsertReport(list, makeReport({ id: 'a', finished_at: 300, read: false }));

    expect(again.map((r) => r.id)).toEqual(['a', 'b']);
    expect(again[0].read).toBe(true);
  });

  it('caps the number of stored reports', () => {
    let list: OfficeReport[] = [];
    for (let i = 0; i < MAX_REPORTS + 5; i += 1) list = upsertReport(list, makeReport({ id: `r${i}`, finished_at: i }));

    expect(list).toHaveLength(MAX_REPORTS);
    expect(list[0].id).toBe(`r${MAX_REPORTS + 4}`);
  });

  it('marks as read without changing the list when there is nothing to do', () => {
    const list = [makeReport({ id: 'a' }), makeReport({ id: 'b', read: true })];

    expect(markReportRead(list, 'b')).toBe(list);
    expect(markReportRead(list, 'zzz')).toBe(list);
    expect(markReportRead(list, 'a')[0].read).toBe(true);
    expect(countUnread(markReportRead(list, 'a'))).toBe(0);
  });

  it('finds the latest report of each agent', () => {
    const list = [
      makeReport({ id: 'a', backend: 'claude', finished_at: 10 }),
      makeReport({ id: 'b', backend: 'claude', finished_at: 30 }),
      makeReport({ id: 'c', backend: 'codex', finished_at: 20 }),
    ];

    const latest = latestReportByOwner(list);

    expect(latest.get('claude')?.id).toBe('b');
    expect(latest.get('codex')?.id).toBe('c');
  });

  it('drops anything unreadable or malformed when loading', () => {
    const good = makeReport({ id: 'good' });
    const raw = JSON.stringify([good, { id: 'bad' }, null, 'x', { ...good, id: 'weird', status: 'nope' }]);

    expect(parseStoredReports(raw).map((r) => r.id)).toEqual(['good']);
    expect(parseStoredReports('not json')).toEqual([]);
    expect(parseStoredReports('{"a":1}')).toEqual([]);
    expect(parseStoredReports(null)).toEqual([]);
  });
});

describe('report text', () => {
  const labels: ReportLabels = {
    title: 'Report',
    request: 'Request',
    actions: 'What was done',
    result: 'Result',
    noResult: '(no final text)',
    status: { done: 'Done', error: 'Error', stopped: 'Stopped' },
    actionCount: '2 tool calls',
  };

  it('formats a report as Markdown with every section', () => {
    const markdown = formatReportMarkdown(
      makeReport({ request: 'fix it', result: 'fixed', actions: ['Read a', 'Edit a'] }),
      'Claude',
      labels
    );

    expect(markdown).toContain('# Report — Claude');
    expect(markdown).toContain('## Request\nfix it');
    expect(markdown).toContain('## What was done (2 tool calls)\n- Read a\n- Edit a');
    expect(markdown).toContain('## Result\nfixed');
  });

  it('omits the actions section when there are none and explains an empty result', () => {
    const markdown = formatReportMarkdown(makeReport({ result: '', actions: [] }), 'Codex', labels);

    expect(markdown).not.toContain('What was done');
    expect(markdown).toContain('## Result\n(no final text)');
  });

  it('writes relative times and excerpts', () => {
    const now = 10 * 60_000;

    expect(formatRelativeTime(now - 5 * 60_000, now, 'en-US')).toBe('5 minutes ago');
    expect(formatRelativeTime(now - 10_000, now, 'en-US')).toBe('now');
    expect(toExcerpt('\n\n  first line  \nsecond')).toBe('first line');
    expect(toExcerpt('x'.repeat(200), 10)).toBe(`${'x'.repeat(10)}…`);
  });
});
