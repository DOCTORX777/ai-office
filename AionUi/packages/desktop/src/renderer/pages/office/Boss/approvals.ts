/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/** What the agents are waiting for the boss to allow, and the answer. */

import { useEffect, useState } from 'react';
import { ipcBridge } from '@/common';
import type { IAskQuestion, IConfirmation, TMessage } from '@/common/chat/chatLib';
import { isHarmless } from './policy';

export type Approval = {
  conversation_id: string;
  id: string;
  call_id: string;
  /** Tool asking, such as a shell or a file edit. */
  title: string;
  /** What exactly it wants to do, when that can be found. */
  detail: string;
  /** Option values offered by the agent for this request. */
  values: string[];
  /** A choice the agent wants the boss to make, such as path A or path B. */
  questions?: IAskQuestion[];
  /** Only reads or edits in the work folder: an employee set to ask only what matters goes ahead. */
  harmless: boolean;
};

const POLL_MS = 2500;
const MAX_DETAIL = 300;

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

/** The command or file of one tool call message, whichever shape the agent uses. */
export const toolDetail = (message: TMessage): string => {
  const content = record(message.content);
  const update = record(content.update);
  const input = record(content.args ?? content.input ?? update.rawInput ?? update.raw_input);
  return (
    text(input.command) ||
    text(input.file_path) ||
    text(input.path) ||
    text(input.url) ||
    text(content.description) ||
    text(update.title) ||
    text(content.name)
  );
};

const isToolCall = (message: TMessage): boolean => message.type === 'tool_call' || message.type === 'acp_tool_call';

const callId = (message: TMessage): string => {
  const content = record(message.content);
  return text(content.call_id) || text(record(content.update).tool_call_id);
};

export const buildApproval = (
  conversationId: string,
  confirmation: IConfirmation<unknown>,
  messages: readonly TMessage[]
): Approval => {
  // The request itself often only names the tool; the call it is about is the one still open.
  const calls = messages.filter(isToolCall).toSorted((a, b) => (a.created_at ?? 0) - (b.created_at ?? 0));
  const open = calls.filter((message) => message.status !== 'finish' && message.status !== 'error');
  const exact = calls.find((message) => callId(message) === confirmation.call_id);
  const about = exact ? [exact] : open;
  const call = about.at(-1) ?? calls.at(-1);
  const tool = confirmation.title ?? '';
  const detail = confirmation.description || (call ? toolDetail(call) : '');
  const questions = confirmation.questions?.length ? confirmation.questions : undefined;
  return {
    conversation_id: conversationId,
    id: confirmation.id,
    call_id: confirmation.call_id,
    title: tool,
    detail: detail.slice(0, MAX_DETAIL),
    values: (confirmation.options ?? []).map((option) => String(option.value)),
    questions,
    // When it is not certain which call is being asked about, every open one has to be harmless.
    harmless:
      !questions &&
      (about.length > 0
        ? about.every((message) => isHarmless({ tool, detail: toolDetail(message) }))
        : isHarmless({ tool, detail })),
  };
};

/** The boss's pick for each question of a choice. */
export const answerChoice = async (approval: Approval, labels: readonly string[][]): Promise<void> => {
  await ipcBridge.conversation.answerAsk.invoke({
    conversation_id: approval.conversation_id,
    request_id: approval.call_id,
    answers: (approval.questions ?? []).map((question, index) => ({
      question: question.question,
      labels: labels[index] ?? [],
    })),
  });
};
/** Only a one-time yes or a no is offered here; "always allow" stays in the chat, where it is deliberate. */
export const answerValues = (approval: Approval): { allow?: string; reject?: string } => ({
  allow: approval.values.find((value) => /^(allow|allow_once|proceed_once)$/.test(value)),
  reject: approval.values.find((value) => /^(reject|reject_once|deny|cancel)$/.test(value)),
});

export const answerApproval = async (approval: Approval, value: string): Promise<void> => {
  await ipcBridge.conversation.confirmation.confirm.invoke({
    conversation_id: approval.conversation_id,
    call_id: approval.call_id,
    msg_id: approval.id,
    data: { value },
    always_allow: false,
  });
};

export const fetchApprovals = async (conversationId: string): Promise<Approval[]> => {
  const pending = await ipcBridge.conversation.confirmation.list.invoke({ conversation_id: conversationId });
  if (!pending?.length) return [];
  const page = await ipcBridge.database.getConversationMessages.invoke({
    conversation_id: conversationId,
    limit: 20,
    content_mode: 'full',
  });
  return pending.map((confirmation) => buildApproval(conversationId, confirmation, page.items));
};

/** Pending requests of the conversations that are waiting, refreshed while there are any. */
export const useApprovals = (waitingIds: readonly string[]): { approvals: Approval[]; refresh: () => void } => {
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [round, setRound] = useState(0);
  const key = waitingIds.join(',');

  useEffect(() => {
    let cancelled = false;
    const ids = key ? key.split(',') : [];
    const load = async (): Promise<void> => {
      const found = await Promise.all(ids.map((id) => fetchApprovals(id).catch((): Approval[] => [])));
      if (!cancelled) setApprovals(found.flat());
    };
    void load();
    if (ids.length === 0) return undefined;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [key, round]);

  return { approvals, refresh: () => setRound((value) => value + 1) };
};
