/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { OfficeReport, OfficeReportStatus } from './reportTypes';

export const MAX_REPORTS = 50;

const STATUSES: ReadonlySet<string> = new Set<OfficeReportStatus>(['done', 'error', 'stopped']);

/** Add a report, newest first. A report seen again (same task) keeps its read flag. */
export const upsertReport = (
  list: readonly OfficeReport[],
  report: OfficeReport,
  max: number = MAX_REPORTS
): OfficeReport[] => {
  const existing = list.find((item) => item.id === report.id);
  const next = existing ? { ...report, read: existing.read } : report;
  return [next, ...list.filter((item) => item.id !== report.id)]
    .toSorted((a, b) => b.finished_at - a.finished_at)
    .slice(0, max);
};

/** Returns the same array when the report is already read or unknown, so callers can skip a write. */
export const markReportRead = (list: readonly OfficeReport[], id: string): readonly OfficeReport[] => {
  if (!list.some((item) => item.id === id && !item.read)) return list;
  return list.map((item) => (item.id === id ? { ...item, read: true } : item));
};

export const countUnread = (list: readonly OfficeReport[]): number => list.filter((item) => !item.read).length;

/** The most recent report of each agent, for the desk of that agent. */
export const latestReportByOwner = (list: readonly OfficeReport[]): ReadonlyMap<string, OfficeReport> => {
  const latest = new Map<string, OfficeReport>();
  for (const report of list) {
    const owner = report.owner ?? report.backend;
    const current = latest.get(owner);
    if (!current || report.finished_at > current.finished_at) latest.set(owner, report);
  }
  return latest;
};

const isStoredReport = (value: unknown): value is OfficeReport => {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' &&
    typeof v.conversation_id === 'string' &&
    typeof v.turn_id === 'string' &&
    typeof v.backend === 'string' &&
    typeof v.finished_at === 'number' &&
    typeof v.status === 'string' &&
    STATUSES.has(v.status) &&
    typeof v.request === 'string' &&
    typeof v.result === 'string' &&
    Array.isArray(v.actions) &&
    v.actions.every((action) => typeof action === 'string') &&
    typeof v.action_count === 'number' &&
    typeof v.read === 'boolean'
  );
};

/** Read what was saved earlier. Anything unreadable or malformed is dropped rather than trusted. */
export const parseStoredReports = (raw: string | null): OfficeReport[] => {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isStoredReport).slice(0, MAX_REPORTS) : [];
  } catch {
    return [];
  }
};
