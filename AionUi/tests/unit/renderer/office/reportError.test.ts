import { describe, expect, it } from 'vitest';

import type { TMessage } from '@/common/chat/chatLib';
import { markFailedEmployees } from '@renderer/pages/office/officeRoster';
import type { OfficeEmployee } from '@renderer/pages/office/officeRoster';
import { buildReport } from '@renderer/pages/office/Report/buildReport';

const message = (patch: Record<string, unknown>): TMessage => patch as unknown as TMessage;
const asked = message({ type: 'text', position: 'right', created_at: 1, content: { content: 'do it' } });
const answer = message({ type: 'text', position: 'left', created_at: 2, content: { content: 'partial' } });
const failure = message({
  type: 'tips',
  position: 'left',
  created_at: 3,
  content: { type: 'error', content: 'Model not supported', error: { detail: 'gpt-x is not available' } },
});

const build = (messages: TMessage[]) =>
  buildReport({
    conversation_id: 'c',
    turn_id: 't',
    backend: 'codex',
    finished_at: 4,
    state: 'ai_waiting_input',
    messages,
  });

describe('a task that failed', () => {
  it('is reported as an error even when the turn claims it just finished', () => {
    expect(build([asked, failure])?.status).toBe('error');
  });

  it('shows why it failed, after whatever the agent managed to say', () => {
    expect(build([asked, answer, failure])?.result).toBe('partial\n\nModel not supported\n\ngpt-x is not available');
  });

  it('does not treat a warning as a failure', () => {
    const warning = message({
      type: 'tips',
      position: 'left',
      created_at: 2,
      content: { type: 'warning', content: 'w' },
    });

    expect(build([asked, warning, answer])?.status).toBe('done');
  });
});

describe('marking the employee whose delivery failed', () => {
  const employee = (state: OfficeEmployee['state']) => ({ staff_id: 'codex', state }) as OfficeEmployee;

  it('marks an idle employee', () => {
    expect(markFailedEmployees([employee('idle')], new Set(['codex']))[0].state).toBe('error');
  });

  it('leaves a working employee alone', () => {
    expect(markFailedEmployees([employee('working')], new Set(['codex']))[0].state).toBe('working');
  });
});
