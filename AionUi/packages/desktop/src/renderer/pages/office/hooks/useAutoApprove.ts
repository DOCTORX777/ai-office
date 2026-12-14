/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from 'react';
import { useConversationListSync } from '@renderer/pages/conversation/GroupedHistory/hooks/useConversationListSync';
import { answerApproval, answerValues, fetchApprovals } from '../Boss/approvals';
import type { Approval } from '../Boss/approvals';
import { useStaff } from '../Employee/staff';

const POLL_MS = 1000;

/**
 * Lets the harmless requests of the office's conversations through, so only what matters reaches the boss.
 * Only conversations that belong to an employee set this way: a chat of the user's own keeps asking.
 * Mounted once for the whole app, so it works with any page open.
 */
export function useAutoApprove(): void {
  const { members } = useStaff();
  const { conversations, isConversationWaitingConfirmation } = useConversationListSync();
  const trusted = new Set(
    members.filter((member) => member.profile.approvals !== 'all').flatMap((member) => member.conversation_ids)
  );
  const waiting = conversations
    .filter((item) => trusted.has(item.id) && isConversationWaitingConfirmation(item.id))
    .map((item) => item.id)
    .join(',');
  const answered = useRef(new Set<string>());

  useEffect(() => {
    if (!waiting) return undefined;
    let cancelled = false;
    const run = async (): Promise<void> => {
      for (const id of waiting.split(',')) {
        // One at a time: answering one request can change what the next one is about.
        // oxlint-disable-next-line no-await-in-loop
        const approvals = await fetchApprovals(id).catch((): Approval[] => []);
        for (const approval of approvals) {
          const { allow } = answerValues(approval);
          if (cancelled || !approval.harmless || !allow || answered.current.has(approval.call_id)) continue;
          answered.current.add(approval.call_id);
          console.info('[office] let through without asking:', approval.title, approval.detail);
          // oxlint-disable-next-line no-await-in-loop
          await answerApproval(approval, allow).catch((error: unknown) => {
            answered.current.delete(approval.call_id);
            console.warn('[office] could not let a harmless request through:', error);
          });
        }
      }
    };
    void run();
    const timer = setInterval(() => void run(), POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [waiting]);
}
