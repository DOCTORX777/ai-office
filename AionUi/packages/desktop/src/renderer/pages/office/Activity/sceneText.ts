/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { LogLineView } from '../Scene/OfficeWindows';
import type { OfficeDeskState } from '../officeRoster';
import { hashSeed } from '../Scene/palette';
import type { OfficeReport } from '../Report/reportTypes';
import type { OfficeActivity, OfficeLogLine } from './activityFromStream';

/** The fixed wording of the scene, already translated by the caller. */
export type SceneTexts = {
  working: string;
  workingTask: (task: string) => string;
  writing: string;
  waiting: string;
  error: string;
  done: string;
  logWriting: string;
  logApproval: string;
  logDelivered: string;
  logFailed: string;
};

/**
 * Text of the status bubble above a desk, or undefined when the employee is just sitting there
 * (a bubble on everyone would bury the ones that matter).
 */
export const bubbleFor = (
  state: OfficeDeskState,
  seen: OfficeActivity | undefined,
  lastMessage: string | undefined,
  texts: SceneTexts
): string | undefined => {
  switch (state) {
    case 'working': {
      if (seen?.kind === 'action' && seen.text) return texts.workingTask(seen.text);
      if (seen?.kind === 'writing') return texts.writing;
      if (lastMessage?.trim()) return texts.workingTask(lastMessage.trim().slice(0, 60));
      return texts.working;
    }
    case 'waiting':
      return texts.waiting;
    case 'error':
      return texts.error;
    case 'done':
      return texts.done;
    default:
      return undefined;
  }
};

/** Name colors, bright enough for the dark log window. */
const AGENT_COLORS = ['#7fc4ff', '#6df08a', '#ffd28a', '#d6a8ff', '#ff9fb8', '#7fe3d8'] as const;

/** The same agent always gets the same color. */
export const agentColor = (owner: string): string => AGENT_COLORS[hashSeed(owner) % AGENT_COLORS.length];

const MAX_LINES = 7;
/** Deliveries mixed into the log: only the latest few, so they do not push the live lines out. */
const DELIVERIES_IN_LOG = 3;

type LogEntry = { at: number; view: LogLineView };

const timeOf = (at: number, locale: string): string =>
  new Date(at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });

const fromStream = (
  line: OfficeLogLine,
  nameOf: (backend: string) => string,
  texts: SceneTexts,
  locale: string
): LogEntry => {
  const { activity } = line;
  let text = activity.text;
  let tone: LogLineView['tone'] = 'info';
  if (activity.kind === 'writing') text = texts.logWriting;
  if (activity.kind === 'approval') {
    text = texts.logApproval;
    tone = 'warn';
  }
  if (activity.kind === 'error') {
    text = activity.text ? `${texts.logFailed}: ${activity.text}` : texts.logFailed;
    tone = 'error';
  }
  return {
    at: line.at,
    view: {
      id: line.id,
      time: timeOf(line.at, locale),
      who: nameOf(line.owner),
      color: agentColor(line.owner),
      text,
      tone,
    },
  };
};

/**
 * The lines of the activity window: what the agents did just now, mixed with their latest deliveries,
 * oldest first, so the newest sits at the bottom like in a terminal.
 */
export const buildLogView = (
  log: readonly OfficeLogLine[],
  reports: readonly OfficeReport[],
  nameOf: (backend: string) => string,
  texts: SceneTexts,
  locale: string
): LogLineView[] => {
  const live = log.map((line) => fromStream(line, nameOf, texts, locale));
  const delivered = reports.slice(0, DELIVERIES_IN_LOG).map<LogEntry>((report, index) => ({
    at: report.finished_at,
    view: {
      // Live lines use positive ids; deliveries take negative ones so keys never collide.
      id: -(index + 1),
      time: timeOf(report.finished_at, locale),
      who: nameOf(report.owner ?? report.backend),
      color: agentColor(report.owner ?? report.backend),
      text: texts.logDelivered,
      tone: 'info',
    },
  }));

  return [...live, ...delivered]
    .toSorted((a, b) => a.at - b.at)
    .slice(-MAX_LINES)
    .map((entry) => entry.view);
};
