/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/** One short sentence per employee, so the boss reads the whole office at a glance. */

import type { OfficeDeskState } from '../officeRoster';

export type SummaryKey = 'waiting' | 'working' | 'workingOn' | 'failed' | 'delivered' | 'free';

export type Summary = { key: SummaryKey; values: { task?: string; detail?: string } };

export type SummaryInput = {
  state: OfficeDeskState;
  /** Last task given from the office. */
  task?: string;
  /** What it is doing right now, or what it asks permission for. */
  detail?: string;
  report?: { request: string; result: string; status: 'done' | 'error' | 'stopped'; read: boolean };
};

/** The first sentence of a text, without markdown marks, short enough for one line. */
export const firstSentence = (value: string, max = 90): string => {
  const plain = value
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_`>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const sentence = /^.*?[.!?](?=\s|$)/.exec(plain)?.[0] ?? plain;
  return sentence.length > max ? `${sentence.slice(0, max)}…` : sentence;
};

export const summarizeEmployee = ({ state, task, detail, report }: SummaryInput): Summary => {
  if (state === 'waiting') return { key: 'waiting', values: { detail: detail && firstSentence(detail) } };
  if (state === 'working') {
    return task
      ? { key: 'workingOn', values: { task: firstSentence(task, 60), detail: detail && firstSentence(detail, 50) } }
      : { key: 'working', values: { detail: detail && firstSentence(detail) } };
  }
  if (report && !report.read) {
    return report.status === 'error'
      ? { key: 'failed', values: { detail: firstSentence(report.result) } }
      : { key: 'delivered', values: { detail: firstSentence(report.result || report.request) } };
  }
  return { key: 'free', values: {} };
};
