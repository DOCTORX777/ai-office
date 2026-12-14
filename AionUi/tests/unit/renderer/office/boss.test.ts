import { describe, expect, it, vi } from 'vitest';

vi.mock('@/common', () => ({ ipcBridge: {} }));

import type { IConfirmation, TMessage } from '@/common/chat/chatLib';
import { answerValues, buildApproval } from '@renderer/pages/office/Boss/approvals';
import { formatTokens } from '@renderer/pages/office/Boss/format';
import { firstSentence, summarizeEmployee } from '@renderer/pages/office/Boss/summary';
import {
  addEntry,
  parseUsage,
  startOfDay,
  tokensFromUsage,
  totalTokens,
} from '@renderer/pages/office/Boss/usageLedger';
import type { UsageEntry } from '@renderer/pages/office/Boss/usageLedger';

const confirmation = {
  id: 'x',
  call_id: 'x',
  title: 'PowerShell',
  description: '',
  options: ['allow', 'allow_always', 'reject'].map((value) => ({ label: value, value })),
} as IConfirmation<unknown>;

const call = (status: string, command: string, created_at: number) =>
  ({
    type: 'tool_call',
    status,
    created_at,
    content: { name: 'PowerShell', args: { command } },
  }) as unknown as TMessage;

describe('a permission request', () => {
  it('shows the command that is still waiting', () => {
    const approval = buildApproval('c', confirmation, [call('finish', 'dir', 1), call('work', 'del a.txt', 2)]);

    expect(approval.detail).toBe('del a.txt');
  });

  it('has no detail when no call can be found', () => {
    expect(buildApproval('c', confirmation, []).detail).toBe('');
  });

  it('offers a one-time yes and a no, never "always"', () => {
    expect(answerValues(buildApproval('c', confirmation, []))).toEqual({ allow: 'allow', reject: 'reject' });
  });
});

describe('the one-line summary', () => {
  it('says what is being asked when waiting', () => {
    expect(summarizeEmployee({ state: 'waiting', detail: 'del a.txt' })).toEqual({
      key: 'waiting',
      values: { detail: 'del a.txt' },
    });
  });

  it('names the task while working', () => {
    expect(summarizeEmployee({ state: 'working', task: 'fix login' }).key).toBe('workingOn');
  });

  it('reports the first sentence of an unread delivery', () => {
    const report = { request: 'r', result: '## Done.\nMore text.', status: 'done' as const, read: false };

    expect(summarizeEmployee({ state: 'idle', report }).values.detail).toBe('Done.');
  });

  it('is free after the delivery was read', () => {
    const report = { request: 'r', result: 'x', status: 'error' as const, read: true };

    expect(summarizeEmployee({ state: 'idle', report }).key).toBe('free');
  });

  it('cuts a sentence that is too long', () => {
    expect(firstSentence('a'.repeat(200), 10)).toBe(`${'a'.repeat(10)}…`);
  });
});

describe('tokens', () => {
  const entry = (id: string, at: number): UsageEntry => ({
    id,
    conversation_id: 'c',
    backend: 'claude',
    at,
    input: 100,
    output: 10,
    cached: 50,
  });

  it('reads the last turn from the usage the app keeps', () => {
    const usage = { used: 5, _meta: { input_tokens: 21333, output_tokens: 28, cached_read_tokens: 20992 } };

    expect(tokensFromUsage(usage)).toEqual({ input: 21333, output: 28, cached: 20992 });
  });

  it.each([null, {}, { _meta: {} }])('gives nothing when the agent reported none: %o', (usage) => {
    expect(tokensFromUsage(usage)).toBeNull();
  });

  it('counts a task once however many times it is reported', () => {
    expect(addEntry(addEntry([], entry('t', 1)), entry('t', 2))).toHaveLength(1);
  });

  it('separates today from all time', () => {
    const now = new Date(2026, 0, 2, 12).getTime();
    const list = [entry('old', now - 2 * 86_400_000), entry('new', now)];

    expect([totalTokens(list, startOfDay(now)).tasks, totalTokens(list).input]).toEqual([1, 200]);
  });

  it('shows the total and the cached part', () => {
    expect(formatTokens({ input: 100, output: 10, cached: 50, tasks: 1 }, 'en-US')).toBe('110 (cache 50)');
  });

  it('ignores unusable stored data', () => {
    expect(parseUsage('{"a":1}')).toEqual([]);
  });
});
