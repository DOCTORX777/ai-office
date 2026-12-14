/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Tokens spent by each finished task, as the agent reports them. Only tasks that run inside the app are
 * counted: what is done in a terminal does not pass through here.
 */

import { useSyncExternalStore } from 'react';
import { loadOfficeFile, saveOfficeFile } from '../Employee/officeFile';

export type UsageEntry = {
  /** Conversation and turn, so the same task is never counted twice. */
  id: string;
  conversation_id: string;
  backend: string;
  at: number;
  input: number;
  output: number;
  /** Part of the input read from the provider's cache, which is billed much cheaper or not at all. */
  cached: number;
};

export type TokenTotals = { input: number; output: number; cached: number; tasks: number };

const STORAGE_KEY = 'ai-office:usage:v1';
const MAX_ENTRIES = 3000;

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

/** The tokens of the last turn from the app's usage snapshot, or null when the agent gave none. */
export const tokensFromUsage = (usage: unknown): Pick<UsageEntry, 'input' | 'output' | 'cached'> | null => {
  const meta = (usage as { _meta?: Record<string, unknown> } | null | undefined)?._meta;
  if (!meta) return null;
  const tokens = {
    input: count(meta.input_tokens),
    output: count(meta.output_tokens),
    cached: count(meta.cached_read_tokens),
  };
  return tokens.input + tokens.output > 0 ? tokens : null;
};

export const addEntry = (entries: readonly UsageEntry[], entry: UsageEntry): UsageEntry[] =>
  [...entries.filter((item) => item.id !== entry.id), entry].slice(-MAX_ENTRIES);

export const totalTokens = (entries: readonly UsageEntry[], since = 0): TokenTotals =>
  entries
    .filter((entry) => entry.at >= since)
    .reduce<TokenTotals>(
      (sum, entry) => ({
        input: sum.input + entry.input,
        output: sum.output + entry.output,
        cached: sum.cached + entry.cached,
        tasks: sum.tasks + 1,
      }),
      { input: 0, output: 0, cached: 0, tasks: 0 }
    );

export const startOfDay = (now: number): number => new Date(now).setHours(0, 0, 0, 0);

export const parseUsage = (raw: string | null): UsageEntry[] => {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return (data as Partial<UsageEntry>[]).filter(
      (item): item is UsageEntry =>
        typeof item?.id === 'string' && typeof item.conversation_id === 'string' && typeof item.at === 'number'
    );
  } catch {
    return [];
  }
};

let entries: readonly UsageEntry[] | null = null;
let fileRead = false;
const listeners = new Set<() => void>();

const read = (): readonly UsageEntry[] => {
  if (entries === null) {
    try {
      entries = parseUsage(localStorage.getItem(STORAGE_KEY));
    } catch {
      entries = [];
    }
  }
  return entries;
};

const keep = (next: readonly UsageEntry[]): void => {
  entries = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked or full: the totals still hold until the app closes.
  }
  listeners.forEach((listener) => listener());
};

const mergeFile = (): void => {
  if (fileRead) return;
  fileRead = true;
  void loadOfficeFile('usage').then((raw) => {
    const saved = parseUsage(raw).filter((item) => !read().some((entry) => entry.id === item.id));
    if (saved.length > 0) keep(saved.reduce<readonly UsageEntry[]>(addEntry, read()));
  });
};

export const recordUsage = (entry: UsageEntry): void => {
  const next = addEntry(read(), entry);
  keep(next);
  saveOfficeFile('usage', JSON.stringify(next));
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  mergeFile();
  return () => {
    listeners.delete(listener);
  };
};

export const useUsage = (): readonly UsageEntry[] => useSyncExternalStore(subscribe, read, read);
