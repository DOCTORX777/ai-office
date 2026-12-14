/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

export type OfficeReportStatus = 'done' | 'error' | 'stopped';

/**
 * What an employee hands to the boss when a task ends: what was asked, what was done, and the outcome.
 * Built from the conversation itself, so it works for any agent without its cooperation.
 */
export type OfficeReport = {
  /** `${conversation_id}:${turn_id}` — one report per finished task. */
  id: string;
  conversation_id: string;
  turn_id: string;
  /** Agent backend that did the work (e.g. `claude`, `codex`). Employees are matched on this. */
  backend: string;
  /** Staff member it belongs to; worked out on screen, not stored. */
  owner?: string;
  finished_at: number;
  status: OfficeReportStatus;
  /** The boss's last message of the task. */
  request: string;
  /** The agent's final written answer. Empty when the task ended without text. */
  result: string;
  /** Distinct tool/command labels used during the task, in order of first use. */
  actions: string[];
  /** Total tool calls, counting repeats. */
  action_count: number;
  read: boolean;
};

/** Turn states after which a task counts as delivered (the agent stopped working on it). */
export const REPORTABLE_TURN_STATES: ReadonlySet<string> = new Set(['ai_waiting_input', 'error', 'stopped']);
