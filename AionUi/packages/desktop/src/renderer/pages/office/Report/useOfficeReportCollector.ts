/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from 'react';
import { ipcBridge } from '@/common';
import type { IConversationTurnCompletedEvent } from '@/common/adapter/ipcBridge';
import { useConversationListSync } from '@renderer/pages/conversation/GroupedHistory/hooks/useConversationListSync';
import { resolveConversationBackend } from '@renderer/pages/conversation/utils/conversationAssistantIdentity';
import { isMeetingChat } from '../Boss/meetingStore';
import { recordUsage, tokensFromUsage } from '../Boss/usageLedger';
import { buildReport } from './buildReport';
import { addOfficeReport } from './reportStore';
import { REPORTABLE_TURN_STATES } from './reportTypes';

/** Enough recent messages to cover one task, including a long run of tool calls. */
const MESSAGES_PER_REPORT = 80;
const USAGE_RETRY_MS = 2000;

/**
 * Turns every finished task into a report for the boss.
 *
 * Mounted once for the whole signed-in app (not just the Office page), so a report is captured even while
 * the user is looking at a chat. Only standalone conversations are reported: the sidebar list already leaves
 * out team-member and health-check conversations, so those never reach the office.
 */
export function useOfficeReportCollector(): void {
  const { conversations } = useConversationListSync();
  const conversationsRef = useRef(conversations);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  useEffect(() => {
    const collect = async (event: IConversationTurnCompletedEvent): Promise<void> => {
      if (!REPORTABLE_TURN_STATES.has(event.state)) return;

      const conversation = conversationsRef.current.find((item) => item.id === event.session_id);
      const backend = conversation ? resolveConversationBackend(conversation) : undefined;
      if (!conversation || !backend) return;

      void countTokens(event, backend);
      // What is said in a meeting is recorded by the meeting, not as a delivery.
      if (isMeetingChat(event.session_id)) return;

      try {
        const page = await ipcBridge.database.getConversationMessages.invoke({
          conversation_id: event.session_id,
          limit: MESSAGES_PER_REPORT,
          content_mode: 'full',
        });
        const report = buildReport({
          conversation_id: event.session_id,
          turn_id: event.turn_id,
          backend,
          finished_at: event.last_message.created_at || Date.now(),
          state: event.state,
          messages: page.items,
        });
        if (report) addOfficeReport(report);
      } catch (error) {
        console.warn('[office] could not build the report for a finished task:', error);
      }
    };

    // The usage of a turn can be saved a moment after the turn ends, so an empty answer is asked once more.
    const countTokens = async (event: IConversationTurnCompletedEvent, backend: string): Promise<void> => {
      const read = () => ipcBridge.conversation.getUsage.invoke({ conversation_id: event.session_id });
      try {
        let tokens = tokensFromUsage(await read());
        if (!tokens) {
          await new Promise((resolve) => setTimeout(resolve, USAGE_RETRY_MS));
          tokens = tokensFromUsage(await read());
        }
        if (!tokens) return;
        recordUsage({
          id: `:${event.turn_id}`,
          conversation_id: event.session_id,
          backend,
          at: Date.now(),
          ...tokens,
        });
      } catch (error) {
        console.warn('[office] could not read the token usage:', error);
      }
    };

    return ipcBridge.conversation.turnCompleted.on((event) => {
      void collect(event);
    });
  }, []);
}
