/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/** What the user decided about each employee: its function, standing instructions and work folder. */

export type EmployeeProfile = {
  role: string;
  /** How it talks and behaves. */
  personality: string;
  /** 'all' asks before every action; otherwise only what reaches a client, deletions, publishing and choices. */
  approvals: 'important' | 'all';
  instructions: string;
  /** Folder new tasks run in; empty means a temporary one. */
  workspace: string;
  /** Model id reported by the agent; empty leaves the agent's own default. */
  model: string;
  /** Reasoning level reported by the agent; empty leaves the agent's own default. */
  effort: string;
};

export const EMPTY_PROFILE: EmployeeProfile = {
  approvals: 'important',
  personality: '',
  role: '',
  instructions: '',
  workspace: '',
  model: '',
  effort: '',
};

export type ProfileMap = Readonly<Record<string, EmployeeProfile>>;

const STORAGE_KEY = 'ai-office:profiles:v1';

const asText = (value: unknown): string => (typeof value === 'string' ? value : '');

/** A stored value read back as a profile, with anything unexpected replaced by an empty text. */
export const asProfile = (value: unknown): EmployeeProfile => {
  const entry = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  return {
    role: asText(entry.role),
    personality: asText(entry.personality),
    approvals: entry.approvals === 'all' ? 'all' : 'important',
    instructions: asText(entry.instructions),
    workspace: asText(entry.workspace),
    model: asText(entry.model),
    effort: asText(entry.effort),
  };
};

/** Read profiles saved before the office had a staff list, keyed by agent. */
export const parseProfiles = (raw: string | null): ProfileMap => {
  if (!raw) return {};
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return {};
    return Object.fromEntries(
      Object.entries(data as Record<string, unknown>)
        .filter(([, value]) => typeof value === 'object' && value !== null)
        .map(([backend, value]) => [backend, asProfile(value)])
    );
  } catch {
    return {};
  }
};

export const loadProfiles = (): ProfileMap => {
  try {
    return parseProfiles(localStorage.getItem(STORAGE_KEY));
  } catch {
    return {};
  }
};

export type ProfileLabels = { role: string; personality: string; instructions: string };

/**
 * The message sent to the agent. The task comes first, so the chat title and the report start with what
 * was asked; the employee's function and instructions follow, visible to the user like everything else.
 */
export const composeTask = (task: string, profile: EmployeeProfile, labels: ProfileLabels, note = ''): string => {
  const notes = [
    profile.role.trim() && `${labels.role}: ${profile.role.trim()}`,
    profile.instructions.trim() && `${labels.instructions}: ${profile.instructions.trim()}`,
  ].filter(Boolean);
  return notes.length === 0 ? task.trim() : `${task.trim()}\n\n---\n${notes.join('\n')}`;
};
