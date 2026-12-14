/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Hand a task to an agent from the office, the same way the home screen starts a chat: create the
 * conversation and send the first message. Permissions are left at the agent's own default, so it
 * still asks before doing anything sensitive.
 */

import { ipcBridge } from '@/common';
import type { IClaudeSession } from '@/common/adapter/ipcBridge';
import type { TProviderWithModel } from '@/common/config/storage';
import { assistantRuntimeKey } from '@/common/types/agent/assistantTypes';
import type { Assistant } from '@/common/types/agent/assistantTypes';
import { emitter } from '@renderer/utils/emitter';

export class NoAssistantError extends Error {}

/** The assistant that runs on this agent. A plain built-in one is preferred over customised ones. */
export const pickAssistant = (assistants: readonly Assistant[], backend: string): Assistant | undefined => {
  const usable = assistants.filter((item) => item.enabled && assistantRuntimeKey(item) === backend);
  return usable.find((item) => item.source !== 'user') ?? usable[0];
};

export type TaskRequest = {
  backend: string;
  message: string;
  /** Title of the new chat. */
  title: string;
  locale: string;
  workspace: string;
  /** Provider and model of an employee that runs on an API key; needed to start its chats. */
  apiModel?: TProviderWithModel;
  /** Chosen model and reasoning level; empty keeps the agent's default. Used for new chats. */
  model?: string;
  effort?: string;
  /** Id of the agent's reasoning option, as reported in its catalog. */
  effortOptionId?: string;
  /** Continue this chat instead of starting a new one. */
  conversationId?: string;
  /** Called with a newly created chat before the task goes to it. */
  onCreated?: (conversationId: string) => void;
};

const TITLE_LIMIT = 60;

/** Only what the user actually chose is sent; never a permission mode. */
const overridesFor = ({ model, effort }: TaskRequest) =>
  model || effort ? { conversation_overrides: { model: model || undefined, thought_level: effort || undefined } } : {};

/**
 * Set the chosen model and reasoning level on the live session before the task goes out. Passing them at
 * creation is not enough: some agents (Codex) keep the model of their own config file unless told here.
 * A failure stops the send, so a task never runs on a model the user did not choose.
 */
const applyChoices = async (conversationId: string, request: TaskRequest): Promise<void> => {
  const choices = [
    { id: 'model', value: request.model },
    { id: request.effortOptionId, value: request.effort },
  ].filter((choice): choice is { id: string; value: string } => Boolean(choice.id && choice.value));
  if (choices.length === 0) return;

  await ipcBridge.conversation.ensureRuntime.invoke({ conversation_id: conversationId });
  for (const choice of choices) {
    // Order matters: the reasoning levels on offer depend on the model.
    // oxlint-disable-next-line no-await-in-loop
    await ipcBridge.acpConversation.setConfigOption.invoke({
      conversation_id: conversationId,
      option_id: choice.id,
      value: choice.value,
    });
  }
};

/** Returns the id of the conversation the task went to. */
export const assignTask = async (request: TaskRequest): Promise<string> => {
  let conversationId = request.conversationId;

  if (!conversationId) {
    const assistant = pickAssistant(await ipcBridge.assistants.list.invoke(), request.backend);
    if (!assistant) throw new NoAssistantError(request.backend);

    const workspace = request.workspace.trim();
    const conversation = await ipcBridge.conversation.create.invoke({
      name: request.title.slice(0, TITLE_LIMIT),
      model: request.apiModel,
      assistant: { id: assistant.id, locale: request.locale, ...overridesFor(request) },
      extra: { workspace, custom_workspace: workspace !== '' },
    });
    if (!conversation?.id) throw new Error('conversation was not created');
    conversationId = conversation.id;
    request.onCreated?.(conversationId);
    // The office follows the chats in this list, so it has to know about the new one before it answers.
    emitter.emit('chat.history.refresh');
  }

  await applyChoices(conversationId, request);

  await ipcBridge.acpConversation.sendMessage.invoke({
    input: request.message,
    conversation_id: conversationId,
    files: [],
  });
  emitter.emit('chat.history.refresh');
  return conversationId;
};

/**
 * Open a Claude Code conversation started outside the app as a chat of the app, with its history. Nothing
 * is sent; the next message resumes that session, in the folder where it ran.
 */
export const importClaudeSession = async (session: IClaudeSession, locale: string): Promise<string> => {
  const assistant = pickAssistant(await ipcBridge.assistants.list.invoke(), 'claude');
  if (!assistant) throw new NoAssistantError('claude');

  const history = await ipcBridge.application.readClaudeHistory.invoke({ id: session.id });
  const conversation = await ipcBridge.conversation.create.invoke({
    name: session.title.slice(0, TITLE_LIMIT),
    assistant: { id: assistant.id, locale },
    extra: {
      workspace: session.cwd,
      custom_workspace: true,
      resume_session_id: session.id,
      imported_history: history,
    },
  });
  if (!conversation?.id) throw new Error('conversation was not created');
  emitter.emit('chat.history.refresh');
  return conversation.id;
};

const CATALOG_POLLS = 15;
const CATALOG_POLL_MS = 2000;

/**
 * Ask an agent which models it offers. Agents only report them from a live session, so this opens a
 * throwaway chat, starts the session without sending anything, waits for the catalog and removes the chat.
 */
export const loadAgentModels = async (
  backend: string,
  locale: string,
  hasModels: () => Promise<boolean>,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
): Promise<boolean> => {
  const assistant = pickAssistant(await ipcBridge.assistants.list.invoke(), backend);
  if (!assistant) throw new NoAssistantError(backend);

  const conversation = await ipcBridge.conversation.create.invoke({
    name: 'AI OFFICE',
    assistant: { id: assistant.id, locale },
    extra: { workspace: '', custom_workspace: false },
  });
  if (!conversation?.id) throw new Error('conversation was not created');

  try {
    await ipcBridge.conversation.ensureRuntime.invoke({ conversation_id: conversation.id });
    for (let attempt = 0; attempt < CATALOG_POLLS; attempt += 1) {
      if (await hasModels()) return true;
      await wait(CATALOG_POLL_MS);
    }
    return false;
  } finally {
    // Only the chat created above is removed.
    await ipcBridge.conversation.remove.invoke({ id: conversation.id });
    emitter.emit('chat.history.refresh');
  }
};
