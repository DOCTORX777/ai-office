/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/** Meetings held, with what was decided. Kept in browser storage and in `Documents/AI OFFICE`. */

import { useSyncExternalStore } from 'react';
import { loadOfficeFile, saveOfficeFile } from '../Employee/officeFile';
import type { Contribution } from './meeting';

export type Meeting = {
  id: string;
  at: number;
  topic: string;
  /** Staff ids. */
  participants: string[];
  status: 'running' | 'done' | 'failed';
  decision: string;
  transcript: Contribution[];
  /** Chats opened for this meeting; their answers are not reports. */
  conversation_ids: string[];
};

const STORAGE_KEY = 'ai-office:meetings:v1';
const MAX_MEETINGS = 40;

export const parseMeetings = (raw: string | null): Meeting[] => {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return (data as Partial<Meeting>[])
      .filter((item): item is Meeting => typeof item?.id === 'string' && typeof item.topic === 'string')
      .map((item) => ({
        ...item,
        participants: Array.isArray(item.participants) ? item.participants : [],
        transcript: Array.isArray(item.transcript) ? item.transcript : [],
        conversation_ids: Array.isArray(item.conversation_ids) ? item.conversation_ids : [],
        decision: typeof item.decision === 'string' ? item.decision : '',
        // A meeting left running by a closed app will never finish.
        status: item.status === 'done' ? 'done' : 'failed',
      }));
  } catch {
    return [];
  }
};

let meetings: readonly Meeting[] | null = null;
let fileRead = false;
const listeners = new Set<() => void>();

const read = (): readonly Meeting[] => {
  if (meetings === null) {
    try {
      meetings = parseMeetings(localStorage.getItem(STORAGE_KEY));
    } catch {
      meetings = [];
    }
  }
  return meetings;
};

const keep = (next: readonly Meeting[]): void => {
  meetings = next.slice(0, MAX_MEETINGS);
  const text = JSON.stringify(meetings, null, 2);
  try {
    localStorage.setItem(STORAGE_KEY, text);
  } catch {
    // Storage blocked or full: the meetings still show until the app closes.
  }
  saveOfficeFile('meetings', text);
  listeners.forEach((listener) => listener());
};

export const addMeeting = (meeting: Meeting): void => keep([meeting, ...read()]);

export const changeMeeting = (id: string, change: (meeting: Meeting) => Meeting): void =>
  keep(read().map((meeting) => (meeting.id === id ? change(meeting) : meeting)));

export const isMeetingChat = (conversationId: string): boolean =>
  read().some((meeting) => meeting.conversation_ids.includes(conversationId));

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  if (!fileRead) {
    fileRead = true;
    void loadOfficeFile('meetings').then((raw) => {
      const saved = parseMeetings(raw).filter((item) => !read().some((meeting) => meeting.id === item.id));
      if (saved.length > 0) keep([...read(), ...saved].toSorted((a, b) => b.at - a.at));
    });
  }
  return () => {
    listeners.delete(listener);
  };
};

export const useMeetings = (): readonly Meeting[] => useSyncExternalStore(subscribe, read, read);
