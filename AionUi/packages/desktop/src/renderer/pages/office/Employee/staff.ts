/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Who works in the office. An employee is a name, a function and a model on top of one agent, so there can
 * be several employees on the same agent. Each remembers which conversations are its own.
 */

import { useSyncExternalStore } from 'react';
import { EMPTY_PROFILE, asProfile, loadProfiles } from './employeeProfile';
import type { EmployeeProfile, ProfileMap } from './employeeProfile';
import { loadOfficeFile, saveOfficeFile } from './officeFile';

export type StaffMember = {
  id: string;
  name: string;
  backend: string;
  /** Its own workstation in operations, kept for as long as it works here. */
  desk: number;
  profile: EmployeeProfile;
  /** Conversations whose activity and reports belong to this employee. */
  conversation_ids: string[];
  /** Conversation new tasks continue; without it each task starts a new one. */
  pinned_id?: string;
  /** Which version of the function and instructions each conversation already received. */
  briefed?: Record<string, string>;
  /** Last task handed to it from the office, for the one-line summary. */
  last_task?: string;
};

export type Staff = {
  members: StaffMember[];
  /** Agents that already got their first employee, so removing it does not bring it back. */
  seeded: string[];
  /** What the user wants to be called in the office. */
  boss_name?: string;
};

export const EMPTY_STAFF: Staff = { members: [], seeded: [] };

/** Keep only the most recent conversations per employee, so storage does not grow forever. */
const MAX_CONVERSATIONS = 100;

/** The first workstation nobody has. */
const freeDesk = (members: readonly Pick<StaffMember, 'desk'>[]): number => {
  const taken = new Set(members.map((member) => member.desk));
  let desk = 0;
  while (taken.has(desk)) desk += 1;
  return desk;
};

/** Give every usable agent that never had an employee its first one, carrying over earlier settings. */
export const seedStaff = (
  staff: Staff,
  agents: readonly { name: string; backend: string }[],
  earlier: ProfileMap = {}
): Staff => {
  const fresh = agents.filter(
    (agent, index) =>
      !staff.seeded.includes(agent.backend) && agents.findIndex((a) => a.backend === agent.backend) === index
  );
  if (fresh.length === 0) return staff;
  return {
    seeded: [...staff.seeded, ...fresh.map((agent) => agent.backend)],
    members: fresh.reduce<StaffMember[]>(
      (members, agent) => [
        ...members,
        {
          id: agent.backend,
          name: agent.name,
          backend: agent.backend,
          desk: freeDesk(members),
          profile: earlier[agent.backend] ?? EMPTY_PROFILE,
          conversation_ids: [],
        },
      ],
      staff.members
    ),
  };
};

export const hire = (
  staff: Staff,
  member: { id: string; name: string; backend: string; profile: EmployeeProfile }
): Staff => ({
  ...staff,
  members: [...staff.members, { ...member, desk: freeDesk(staff.members), conversation_ids: [] }],
});

export const updateMember = (
  staff: Staff,
  id: string,
  patch: Partial<Pick<StaffMember, 'name' | 'profile' | 'pinned_id' | 'last_task'>>
): Staff => ({
  ...staff,
  members: staff.members.map((member) => (member.id === id ? { ...member, ...patch } : member)),
});

/** Removes the employee from the office. Its conversations stay in the app. */
export const dismiss = (staff: Staff, id: string): Staff => ({
  ...staff,
  members: staff.members.filter((member) => member.id !== id),
});

/** Make a conversation belong to one employee, and optionally the one its next tasks continue. */
export const linkConversation = (staff: Staff, id: string, conversationId: string, pin: boolean): Staff => ({
  ...staff,
  members: staff.members.map((member) => {
    const others = member.conversation_ids.filter((item) => item !== conversationId);
    if (member.id !== id) {
      const pinned_id = member.pinned_id === conversationId ? undefined : member.pinned_id;
      return { ...member, conversation_ids: others, pinned_id };
    }
    return {
      ...member,
      conversation_ids: [...others, conversationId].slice(-MAX_CONVERSATIONS),
      pinned_id: pin ? conversationId : member.pinned_id,
    };
  }),
});

/**
 * Who a conversation belongs to. One that nobody claimed (started from the chat screen) counts for the first
 * employee of that agent; with no employee at all the agent itself is the answer.
 */
export const ownerOf = (members: readonly StaffMember[], conversationId: string, backend: string): string =>
  (
    members.find((member) => member.backend === backend && member.conversation_ids.includes(conversationId)) ??
    members.find((member) => member.backend === backend)
  )?.id ?? backend;

const asBriefed = (value: unknown): Record<string, string> | undefined =>
  typeof value === 'object' && value !== null
    ? Object.fromEntries(
        Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
      )
    : undefined;

/** Changes when the function or the instructions change, so they are sent again. Empty when there is none. */
export const briefingOf = (profile: EmployeeProfile): string => {
  const text = [profile.role.trim(), profile.personality.trim(), profile.instructions.trim()].join('\n');
  if (!text.trim()) return '';
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  return `v${hash >>> 0}`;
};

export const markBriefed = (staff: Staff, id: string, conversationId: string, briefing: string): Staff => ({
  ...staff,
  members: staff.members.map((member) =>
    member.id === id ? { ...member, briefed: { ...member.briefed, [conversationId]: briefing } } : member
  ),
});

const withDesks = (members: readonly StaffMember[]): StaffMember[] =>
  members.reduce<StaffMember[]>(
    (seated, member) => [...seated, member.desk >= 0 ? member : { ...member, desk: freeDesk([...members, ...seated]) }],
    []
  );

export const parseStaff = (raw: string | null): Staff => {
  if (!raw) return EMPTY_STAFF;
  try {
    const data = JSON.parse(raw) as { members?: unknown; seeded?: unknown; boss_name?: unknown };
    const members = Array.isArray(data.members) ? (data.members as Partial<StaffMember>[]) : [];
    return {
      boss_name: typeof data.boss_name === 'string' ? data.boss_name : undefined,
      seeded: Array.isArray(data.seeded) ? data.seeded.filter((item): item is string => typeof item === 'string') : [],
      members: withDesks(
        members
          .filter((m) => typeof m?.id === 'string' && typeof m.name === 'string' && typeof m.backend === 'string')
          .map((m) => ({
            id: m.id as string,
            name: m.name as string,
            backend: m.backend as string,
            desk: typeof m.desk === 'number' && m.desk >= 0 ? m.desk : -1,
            profile: asProfile(m.profile),
            conversation_ids: Array.isArray(m.conversation_ids)
              ? m.conversation_ids.filter((item): item is string => typeof item === 'string')
              : [],
            pinned_id: typeof m.pinned_id === 'string' ? m.pinned_id : undefined,
            briefed: asBriefed(m.briefed),
            last_task: typeof m.last_task === 'string' ? m.last_task : undefined,
          }))
      ),
    };
  } catch {
    return EMPTY_STAFF;
  }
};

const STORAGE_KEY = 'ai-office:staff:v1';
const listeners = new Set<() => void>();
let current: Staff | undefined;

const read = (): Staff => {
  if (current) return current;
  try {
    current = parseStaff(localStorage.getItem(STORAGE_KEY));
  } catch {
    current = EMPTY_STAFF;
  }
  return current;
};

export const changeStaff = (change: (staff: Staff) => Staff): void => {
  const next = change(read());
  if (next === current) return;
  current = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked or full: the staff still applies until the app closes.
  }
  saveOfficeFile('staff', JSON.stringify(next, null, 2));
  listeners.forEach((listener) => listener());
};

let loading: Promise<void> | undefined;

/**
 * Take the staff from the saved file, which survives the app's browser storage. Without a usable file the
 * current staff is written to it. Runs once.
 */
export const loadStaffFromFile = (): Promise<void> => {
  loading ??= loadOfficeFile('staff').then((raw) => {
    const saved = parseStaff(raw);
    if (saved.members.length > 0 || saved.seeded.length > 0) {
      current = saved;
      listeners.forEach((listener) => listener());
    } else if (read().members.length > 0) {
      saveOfficeFile('staff', JSON.stringify(read(), null, 2));
    }
  });
  return loading;
};

/** Add the first employee of each agent that does not have one yet. */
export const ensureSeeded = (agents: readonly { name: string; backend: string }[]): void =>
  changeStaff((staff) => seedStaff(staff, agents, loadProfiles()));

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useStaff = (): Staff => useSyncExternalStore(subscribe, read);
