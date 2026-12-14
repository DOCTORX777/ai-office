/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo } from 'react';
import { useManagedAgentRuntimeCatalog } from '@renderer/hooks/agent/useManagedAgents';
import { useConversationListSync } from '@renderer/pages/conversation/GroupedHistory/hooks/useConversationListSync';
import { resolveConversationBackend } from '@renderer/pages/conversation/utils/conversationAssistantIdentity';
import { ensureSeeded, loadStaffFromFile, ownerOf, useStaff } from '../Employee/staff';
import { backendOf, buildOfficeEmployees, isOfficeEmployeeAgent } from '../officeRoster';
import type { OfficeEmployee } from '../officeRoster';

/**
 * The people at the office's desks: the staff list, each with what its own conversations are doing.
 * Every usable agent gets a first employee on its own; more can be hired.
 *
 * Activity is read from the same conversation sync the sidebar uses (which already excludes
 * team-member conversations), so a desk lights up as soon as a chat starts streaming or asks for approval.
 */
export function useOfficeEmployees(): OfficeEmployee[] {
  const agents = useManagedAgentRuntimeCatalog();
  const { members } = useStaff();
  const { conversations, isConversationGenerating, isConversationWaitingConfirmation } = useConversationListSync();

  useEffect(() => {
    const usable = agents
      .filter(isOfficeEmployeeAgent)
      .map((agent) => ({ name: agent.name, backend: backendOf(agent) as string }))
      // The API-key agent gets no automatic employee: it is hired once a provider and model are chosen.
      .filter((agent) => agent.backend !== 'aionrs');
    // The saved file comes first, so seeding never writes over it.
    void loadStaffFromFile().then(() => ensureSeeded(usable));
  }, [agents]);

  return useMemo(() => {
    const generatingIds = new Set(conversations.filter((c) => isConversationGenerating(c.id)).map((c) => c.id));
    const waitingIds = new Set(conversations.filter((c) => isConversationWaitingConfirmation(c.id)).map((c) => c.id));

    return buildOfficeEmployees(
      members,
      agents,
      conversations.map((conversation) => ({
        id: conversation.id,
        backend: resolveConversationBackend(conversation),
        modified_at: conversation.modified_at,
      })),
      generatingIds,
      waitingIds,
      (conversationId, backend) => ownerOf(members, conversationId, backend)
    );
  }, [members, agents, conversations, isConversationGenerating, isConversationWaitingConfirmation]);
}
