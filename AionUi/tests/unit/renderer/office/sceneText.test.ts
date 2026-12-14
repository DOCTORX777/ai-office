/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import type { OfficeLogLine } from '@renderer/pages/office/Activity/activityFromStream';
import { agentColor, bubbleFor, buildLogView } from '@renderer/pages/office/Activity/sceneText';
import type { SceneTexts } from '@renderer/pages/office/Activity/sceneText';
import { chartPoints } from '@renderer/pages/office/Scene/OfficeWindows';
import type { OfficeReport } from '@renderer/pages/office/Report/reportTypes';

const texts: SceneTexts = {
  working: 'WORKING',
  workingTask: (task) => `WORKING (${task})`,
  writing: 'WRITING',
  waiting: 'NEEDS YOU',
  error: 'ERROR',
  done: 'DELIVERED',
  logWriting: 'writing…',
  logApproval: 'waiting for approval',
  logDelivered: 'delivered a report',
  logFailed: 'failed',
};

const names: Record<string, string> = { claude: 'Claude', codex: 'Codex' };
const nameOf = (backend: string): string => names[backend] ?? backend;

const report = (overrides: Partial<OfficeReport> = {}): OfficeReport => ({
  id: 'c:1',
  conversation_id: 'c',
  turn_id: '1',
  backend: 'claude',
  finished_at: 1000,
  status: 'done',
  request: 'r',
  result: 'x',
  actions: [],
  action_count: 0,
  read: false,
  ...overrides,
});

describe('bubbleFor', () => {
  it('shows what a working employee is doing, falling back gracefully', () => {
    expect(bubbleFor('working', { kind: 'action', text: 'Read a.ts' }, undefined, texts)).toBe('WORKING (Read a.ts)');
    expect(bubbleFor('working', { kind: 'writing', text: '' }, undefined, texts)).toBe('WRITING');
    expect(bubbleFor('working', undefined, '  fixing the bug  ', texts)).toBe('WORKING (fixing the bug)');
    expect(bubbleFor('working', undefined, undefined, texts)).toBe('WORKING');
    expect(bubbleFor('working', { kind: 'action', text: '' }, undefined, texts)).toBe('WORKING');
  });

  it('flags the states that need the boss and stays quiet for the rest', () => {
    expect(bubbleFor('waiting', undefined, undefined, texts)).toBe('NEEDS YOU');
    expect(bubbleFor('error', undefined, undefined, texts)).toBe('ERROR');
    expect(bubbleFor('done', undefined, undefined, texts)).toBe('DELIVERED');
    expect(bubbleFor('idle', undefined, undefined, texts)).toBeUndefined();
    expect(bubbleFor('sleeping', undefined, undefined, texts)).toBeUndefined();
  });
});

describe('agentColor', () => {
  it('is stable per agent', () => {
    expect(agentColor('claude')).toBe(agentColor('claude'));
    expect(agentColor('claude')).toMatch(/^#[0-9a-f]{6}$/);
  });
});

const line = (id: number, at: number, owner: string, activity: OfficeLogLine['activity']): OfficeLogLine => ({
  id,
  at,
  owner,
  activity,
});

describe('buildLogView', () => {
  it('words each kind of activity and keeps the order oldest first', () => {
    const view = buildLogView(
      [
        line(1, 1000, 'claude', { kind: 'action', text: 'Read a.ts' }),
        line(2, 2000, 'codex', { kind: 'writing', text: '' }),
        line(3, 3000, 'codex', { kind: 'approval', text: '' }),
        line(4, 4000, 'claude', { kind: 'error', text: 'rate limit' }),
        line(5, 5000, 'claude', { kind: 'error', text: '' }),
      ],
      [],
      nameOf,
      texts,
      'en-US'
    );

    expect(view.map((item) => [item.who, item.text, item.tone])).toEqual([
      ['Claude', 'Read a.ts', 'info'],
      ['Codex', 'writing…', 'info'],
      ['Codex', 'waiting for approval', 'warn'],
      ['Claude', 'failed: rate limit', 'error'],
      ['Claude', 'failed', 'error'],
    ]);
  });

  it('mixes in the latest deliveries by time, with ids that never collide', () => {
    const view = buildLogView(
      [
        line(1, 1000, 'claude', { kind: 'action', text: 'Read a.ts' }),
        line(2, 3000, 'codex', { kind: 'action', text: 'Run b' }),
      ],
      [report({ finished_at: 2000 })],
      nameOf,
      texts,
      'en-US'
    );

    expect(view.map((item) => item.text)).toEqual(['Read a.ts', 'delivered a report', 'Run b']);
    expect(new Set(view.map((item) => item.id)).size).toBe(3);
  });

  it('keeps only the newest lines', () => {
    const many = Array.from({ length: 20 }, (_, index) =>
      line(index + 1, index * 1000, 'claude', { kind: 'action', text: `t${index}` })
    );

    const view = buildLogView(many, [], nameOf, texts, 'en-US');

    expect(view).toHaveLength(7);
    expect(view.at(-1)?.text).toBe('t19');
  });
});

describe('chartPoints', () => {
  it('draws a flat line when there is nothing yet, and scales to the peak', () => {
    expect(chartPoints([]).split(' ')).toHaveLength(2);
    expect(chartPoints([4]).split(' ')).toHaveLength(2);

    const points = chartPoints([0, 2, 4]).split(' ');
    expect(points[0].startsWith('0.0,')).toBe(true);
    expect(points[2].startsWith('100.0,')).toBe(true);
    // Higher value, smaller y.
    expect(Number(points[2].split(',')[1])).toBeLessThan(Number(points[0].split(',')[1]));
  });
});
