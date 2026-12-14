/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/** What an agent is doing right now, as far as one streamed message can tell. */
export type OfficeActivityKind = 'action' | 'writing' | 'approval' | 'error';

export type OfficeActivity = {
  kind: OfficeActivityKind;
  /** The tool or command being run, or the problem. Empty for plain writing, which the interface words itself. */
  text: string;
};

const MAX_TEXT = 90;

const clip = (text: string): string => {
  const single = text.replace(/\s+/g, ' ').trim();
  return single.length > MAX_TEXT ? `${single.slice(0, MAX_TEXT)}…` : single;
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

const firstString = (...values: unknown[]): string => {
  for (const value of values) {
    if (typeof value === 'string' && value.trim().length > 0) return value;
  }
  return '';
};

/**
 * Read one streamed message and say what the agent is doing, or null when it says nothing useful
 * (internal bookkeeping, slash command lists, and so on). Written defensively: the payload is untyped.
 */
export const activityFromStream = (message: { type: string; data: unknown }): OfficeActivity | null => {
  const data = asRecord(message.data);

  switch (message.type) {
    case 'acp_tool_call': {
      const update = asRecord(data?.update);
      const title = firstString(update?.title);
      return title ? { kind: 'action', text: clip(title) } : null;
    }
    case 'tool_call': {
      const text = firstString(data?.description, data?.name);
      return text ? { kind: 'action', text: clip(text) } : null;
    }
    case 'tool_group': {
      const first = Array.isArray(message.data) ? asRecord(message.data[0]) : null;
      const text = firstString(first?.description, first?.name);
      return text ? { kind: 'action', text: clip(text) } : null;
    }
    case 'content':
    case 'thought':
    case 'thinking':
      return { kind: 'writing', text: '' };
    case 'permission':
    case 'acp_permission':
    case 'ask':
      return { kind: 'approval', text: '' };
    case 'error': {
      const text = typeof message.data === 'string' ? message.data : firstString(data?.message, data?.error);
      return { kind: 'error', text: clip(text) };
    }
    default:
      return null;
  }
};

/** One line of the activity log. */
export type OfficeLogLine = {
  id: number;
  at: number;
  /** Staff member (or agent) that did it. */
  owner: string;
  activity: OfficeActivity;
};

/** Most recent lines kept; the log window shows fewer. */
export const MAX_LOG_LINES = 30;
/** Same agent, same thing, within this long: one line, not dozens. */
export const LOG_REPEAT_WINDOW_MS = 1500;

/**
 * Add a line to the log (newest last). A repeat of the agent's previous line within the window is dropped, and the
 * log keeps only the most recent lines. Returns the same array when nothing was added.
 */
export const appendLogLine = (
  log: readonly OfficeLogLine[],
  line: Omit<OfficeLogLine, 'id'>,
  nextId: number
): readonly OfficeLogLine[] => {
  const previous = log.findLast((item) => item.owner === line.owner);
  if (
    previous &&
    previous.activity.kind === line.activity.kind &&
    previous.activity.text === line.activity.text &&
    line.at - previous.at < LOG_REPEAT_WINDOW_MS
  ) {
    return log;
  }
  return [...log, { ...line, id: nextId }].slice(-MAX_LOG_LINES);
};

/** A keep-the-last-N helper for a time series, such as how many agents were working at each sample. */
export const pushSample = (samples: readonly number[], value: number, max: number): readonly number[] =>
  [...samples, value].slice(-max);
