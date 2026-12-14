/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { TMessage } from '@/common/chat/chatLib';
import type { OfficeReport, OfficeReportStatus } from './reportTypes';

export const MAX_REQUEST_CHARS = 4000;
export const MAX_RESULT_CHARS = 20000;
export const MAX_ACTIONS = 40;

type BuildReportInput = {
  conversation_id: string;
  turn_id: string;
  backend: string;
  finished_at: number;
  /** Turn state reported when the task ended (`ai_waiting_input`, `error`, `stopped`, ...). */
  state: string;
  messages: readonly TMessage[];
};

export const clipText = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)}…` : text);

/** Oldest first. The API order is not relied on; with any timestamp missing, the given order is kept. */
const inChronologicalOrder = (messages: readonly TMessage[]): TMessage[] => {
  if (messages.some((message) => message.created_at === undefined)) return [...messages];
  return messages
    .map((message, index) => ({ message, index }))
    .toSorted((a, b) => (a.message.created_at ?? 0) - (b.message.created_at ?? 0) || a.index - b.index)
    .map(({ message }) => message);
};

const isBossText = (message: TMessage): boolean =>
  message.type === 'text' && message.position === 'right' && !message.hidden;

const isAgentText = (message: TMessage): boolean =>
  message.type === 'text' && message.position === 'left' && !message.hidden && !message.content.teammateMessage;

/** What went wrong, when the agent or its provider reported a failure instead of (or besides) answering. */
export const getErrorText = (message: TMessage): string => {
  if (message.type !== 'tips' || message.content.type !== 'error') return '';
  return [message.content.content, message.content.error?.detail].filter(Boolean).join('\n\n');
};

/** Labels of the tools/commands a message ran. Messages that are not tool calls give none. */
export const getActionLabels = (message: TMessage): string[] => {
  switch (message.type) {
    case 'tool_call':
      return [message.content.description || message.content.name].filter(Boolean);
    case 'acp_tool_call':
      return [message.content.update?.title].filter((label): label is string => Boolean(label));
    case 'tool_group':
      return message.content.map((item) => item.description || item.name).filter(Boolean);
    default:
      return [];
  }
};

const toStatus = (state: string): OfficeReportStatus => {
  if (state === 'error') return 'error';
  if (state === 'stopped') return 'stopped';
  return 'done';
};

/**
 * Assemble the report of the task that just ended: the boss's last message, the agent's final text,
 * and the tools it used in between. Returns null when there is no request from the boss to report on
 * (for example a turn started by a scheduled job).
 */
export const buildReport = (input: BuildReportInput): OfficeReport | null => {
  const ordered = inChronologicalOrder(input.messages);

  let requestIndex = -1;
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    if (isBossText(ordered[i])) {
      requestIndex = i;
      break;
    }
  }
  if (requestIndex === -1) return null;

  const request = ordered[requestIndex];
  const afterRequest = ordered.slice(requestIndex + 1);

  const agentTexts = afterRequest.filter(isAgentText);
  const lastAgentText = agentTexts.at(-1);

  const errorText = afterRequest.map(getErrorText).findLast(Boolean) ?? '';
  const answer = lastAgentText?.type === 'text' ? lastAgentText.content.content.trim() : '';

  const labels = afterRequest.flatMap(getActionLabels);
  const distinctActions = [...new Set(labels)].slice(0, MAX_ACTIONS);

  return {
    id: `${input.conversation_id}:${input.turn_id}`,
    conversation_id: input.conversation_id,
    turn_id: input.turn_id,
    backend: input.backend,
    finished_at: input.finished_at,
    // A turn that ends with an error message is a failure, whatever state the turn itself reported.
    status: errorText ? 'error' : toStatus(input.state),
    request: clipText(request.type === 'text' ? request.content.content.trim() : '', MAX_REQUEST_CHARS),
    result: clipText([answer, errorText].filter(Boolean).join('\n\n'), MAX_RESULT_CHARS),
    actions: distinctActions,
    action_count: labels.length,
    read: false,
  };
};
