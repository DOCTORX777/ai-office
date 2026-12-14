/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import type { TeamAssistant, TeammateRole, TeammateStatus, TTeam } from '@/common/types/team/teamTypes';

/** What a desk looks like to the user. Derived from the backend status plus pending approvals. */
export type OfficeDeskState = 'working' | 'waiting' | 'idle' | 'sleeping' | 'error' | 'done';

/** Latest live status of one team member, as pushed by `team.agentStatusChanged`. */
export type OfficeLiveStatus = {
  status: TeammateStatus;
  last_message?: string;
};

/** Live statuses keyed by {@link getDeskKey}. */
export type OfficeLiveStatusMap = ReadonlyMap<string, OfficeLiveStatus>;

export type OfficeDesk = {
  key: string;
  team_id: string;
  team_name: string;
  slot_id: string;
  conversation_id: string;
  name: string;
  backend: string;
  icon?: string;
  role: TeammateRole;
  state: OfficeDeskState;
  last_message?: string;
};

/** The part of a desk the card component needs. Team members and standalone employees both fit. */
export type OfficeDeskCard = Pick<OfficeDesk, 'key' | 'name' | 'backend' | 'icon' | 'state' | 'last_message'> & {
  role?: TeammateRole;
  conversation_id?: string;
};

/** An agent that is installed and ready, shown even when it is not part of any team. */
export type OfficeEmployee = OfficeDeskCard & {
  /** The staff member sitting here. */
  staff_id: string;
  /** Its own workstation. */
  desk: number;
  agent_id: string;
  /** Most recently used standalone conversation with this agent, so a click can resume it. */
  latest_conversation_id?: string;
  active_conversations: number;
  /** Its conversations that are waiting for the boss. */
  waiting_ids: string[];
};

/** Just enough of a managed agent to decide whether it is an employee. */
export type OfficeAgentInput = {
  id: string;
  name: string;
  backend?: string;
  agent_type?: string;
  icon?: string;
  enabled: boolean;
  installed: boolean;
  status: 'online' | 'offline' | 'missing' | 'unchecked';
};

/** Just enough of a standalone conversation to attribute activity to an agent. */
export type OfficeConversationInput = {
  id: string;
  backend?: string;
  modified_at: number;
};

export type OfficeSummary = Record<OfficeDeskState, number>;

/** One team and its desks, in the order the floor renders them. */
export type OfficeRoom = {
  team_id: string;
  team_name: string;
  desks: OfficeDesk[];
};

/** Unique key of a team member across all teams (slot ids are only unique within one team). */
export const getDeskKey = (team_id: string, slot_id: string): string => `${team_id}:${slot_id}`;

/**
 * Collapse the backend lifecycle status into the state a desk shows.
 * Pending approvals win over everything except failure: a blocked agent is the thing the user must act on.
 */
export const resolveDeskState = (status: TeammateStatus, pendingConfirmations: number): OfficeDeskState => {
  if (status === 'failed') return 'error';
  if (pendingConfirmations > 0) return 'waiting';
  switch (status) {
    case 'active':
      return 'working';
    case 'dormant':
      return 'sleeping';
    case 'completed':
      return 'done';
    default:
      return 'idle';
  }
};

const toDesk = (team: TTeam, assistant: TeamAssistant, live: OfficeLiveStatus | undefined): OfficeDesk => ({
  key: getDeskKey(team.id, assistant.slot_id),
  team_id: team.id,
  team_name: team.name,
  slot_id: assistant.slot_id,
  conversation_id: assistant.conversation_id,
  name: assistant.assistant_name,
  backend: assistant.assistant_backend,
  icon: assistant.icon,
  role: assistant.role,
  state: resolveDeskState(live?.status ?? assistant.status, assistant.pending_confirmations ?? 0),
  last_message: live?.last_message,
});

/** Leaders first, so the desk at the head of each room is the one that delegates. */
const compareDesks = (a: OfficeDesk, b: OfficeDesk): number => {
  if (a.role === b.role) return 0;
  return a.role === 'leader' ? -1 : 1;
};

/** Build one room per team. Teams without members are skipped. Live statuses override the persisted ones. */
export const buildOfficeRooms = (teams: readonly TTeam[], live: OfficeLiveStatusMap): OfficeRoom[] =>
  teams
    .map((team) => ({
      team_id: team.id,
      team_name: team.name,
      desks: team.assistants
        .map((assistant) => toDesk(team, assistant, live.get(getDeskKey(team.id, assistant.slot_id))))
        .toSorted(compareDesks),
    }))
    .filter((room) => room.desks.length > 0);

/** An idle employee whose last unread delivery failed stays marked until the boss looks at it. */
export const markFailedEmployees = (
  employees: readonly OfficeEmployee[],
  failedIds: ReadonlySet<string>
): OfficeEmployee[] =>
  employees.map((employee) =>
    employee.state === 'idle' && failedIds.has(employee.staff_id) ? { ...employee, state: 'error' } : employee
  );

export const summarizeCards = (cards: readonly Pick<OfficeDeskCard, 'state'>[]): OfficeSummary => {
  const summary: OfficeSummary = { working: 0, waiting: 0, idle: 0, sleeping: 0, error: 0, done: 0 };
  for (const card of cards) {
    summary[card.state] += 1;
  }
  return summary;
};

export const summarizeRooms = (rooms: readonly OfficeRoom[]): OfficeSummary =>
  summarizeCards(rooms.flatMap((room) => room.desks));

/** Installed, enabled and reachable. Missing or offline agents have no desk: they are not at work. */
export const backendOf = (agent: Pick<OfficeAgentInput, 'backend' | 'agent_type'>): string | undefined =>
  agent.backend || (agent.agent_type === 'aionrs' ? 'aionrs' : undefined);

export const isOfficeEmployeeAgent = (agent: OfficeAgentInput): boolean =>
  agent.enabled && agent.installed && (agent.status === 'online' || agent.status === 'unchecked') && !!backendOf(agent);

/** Just enough of a staff member to seat it. */
export type OfficeStaffInput = {
  id: string;
  name: string;
  backend: string;
  pinned_id?: string;
  desk?: number;
};

/**
 * One desk per staff member whose agent is usable. Its state comes from the conversations that belong to it:
 * waiting on the user beats working, which beats idle. Team members are covered by the rooms instead.
 */
export const buildOfficeEmployees = (
  staff: readonly OfficeStaffInput[],
  agents: readonly OfficeAgentInput[],
  conversations: readonly OfficeConversationInput[],
  generatingIds: ReadonlySet<string>,
  waitingIds: ReadonlySet<string>,
  ownerOfConversation: (conversationId: string, backend: string) => string
): OfficeEmployee[] => {
  const usable = agents.filter(isOfficeEmployeeAgent);

  return staff.flatMap<OfficeEmployee>((member) => {
    const agent = usable.find((item) => backendOf(item) === member.backend);
    if (!agent) return [];

    const own = conversations.filter(
      (conversation) =>
        conversation.backend === member.backend && ownerOfConversation(conversation.id, member.backend) === member.id
    );
    const isWaiting = own.some((conversation) => waitingIds.has(conversation.id));
    const isWorking = own.some((conversation) => generatingIds.has(conversation.id));
    const latest =
      own.find((conversation) => conversation.id === member.pinned_id) ??
      own.reduce<OfficeConversationInput | undefined>(
        (best, conversation) =>
          best === undefined || conversation.modified_at > best.modified_at ? conversation : best,
        undefined
      );

    return [
      {
        key: `staff:${member.id}`,
        staff_id: member.id,
        desk: member.desk ?? 0,
        agent_id: agent.id,
        name: member.name.trim() || agent.name,
        backend: member.backend,
        icon: agent.icon,
        state: isWaiting ? 'waiting' : isWorking ? 'working' : 'idle',
        latest_conversation_id: latest?.id,
        waiting_ids: own
          .filter((conversation) => waitingIds.has(conversation.id))
          .map((conversation) => conversation.id),
        active_conversations: own.filter((c) => generatingIds.has(c.id) || waitingIds.has(c.id)).length,
      },
    ];
  });
};
