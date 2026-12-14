/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { OfficeReport } from './reportTypes';

/** Headings and fixed wording of a report, supplied by i18n so the text follows the interface language. */
export type ReportLabels = {
  title: string;
  request: string;
  actions: string;
  result: string;
  noResult: string;
  status: Record<OfficeReport['status'], string>;
  /** Already translated, e.g. "3 tool calls". */
  actionCount: string;
};

/**
 * The report as plain Markdown, for copying or for handing to another employee.
 * Nothing here is sent anywhere: the caller decides what to do with the text.
 */
export const formatReportMarkdown = (report: OfficeReport, agentName: string, labels: ReportLabels): string => {
  const actions = report.actions.length > 0 ? report.actions.map((action) => `- ${action}`).join('\n') : '';
  const sections = [
    `# ${labels.title} — ${agentName}`,
    `**${labels.status[report.status]}** · ${new Date(report.finished_at).toLocaleString()}`,
    `## ${labels.request}\n${report.request}`,
    actions ? `## ${labels.actions} (${labels.actionCount})\n${actions}` : '',
    `## ${labels.result}\n${report.result || labels.noResult}`,
  ];
  return sections.filter(Boolean).join('\n\n');
};

const RELATIVE_UNITS: ReadonlyArray<{ unit: Intl.RelativeTimeFormatUnit; ms: number }> = [
  { unit: 'day', ms: 86_400_000 },
  { unit: 'hour', ms: 3_600_000 },
  { unit: 'minute', ms: 60_000 },
];

/** "5 minutes ago" in the interface language. Under a minute reads as "now". */
export const formatRelativeTime = (timestamp: number, now: number, locale: string): string => {
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const elapsed = Math.max(0, now - timestamp);
  const match = RELATIVE_UNITS.find(({ ms }) => elapsed >= ms);
  if (!match) return formatter.format(0, 'second');
  return formatter.format(-Math.floor(elapsed / match.ms), match.unit);
};

/** First line of a text, cut to a length that fits on a desk. */
export const toExcerpt = (text: string, max = 110): string => {
  const firstLine =
    text
      .split('\n')
      .find((line) => line.trim().length > 0)
      ?.trim() ?? '';
  return firstLine.length > max ? `${firstLine.slice(0, max)}…` : firstLine;
};
