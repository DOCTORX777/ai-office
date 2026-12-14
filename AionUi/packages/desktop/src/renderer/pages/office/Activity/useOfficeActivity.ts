/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { ipcBridge } from '@/common';
import { useConversationListSync } from '@renderer/pages/conversation/GroupedHistory/hooks/useConversationListSync';
import { resolveConversationBackend } from '@renderer/pages/conversation/utils/conversationAssistantIdentity';
import { ownerOf, useStaff } from '../Employee/staff';
import { activityFromStream, appendLogLine, pushSample } from './activityFromStream';
import type { OfficeActivity, OfficeLogLine } from './activityFromStream';

/** How often a burst of streamed frames is turned into one screen update. */
const FLUSH_MS = 600;
/** How often the number of working agents is sampled for the chart, and how many samples it keeps. */
const SAMPLE_MS = 5000;
const SAMPLE_COUNT = 60;

export type OfficeActivityState = {
  /** The latest thing each employee was seen doing, by staff id. */
  current: ReadonlyMap<string, OfficeActivity & { at: number }>;
  /** Recent lines across all agents, newest last. */
  log: readonly OfficeLogLine[];
  /** How many agents were working at each sample, oldest first. */
  history: readonly number[];
};

/**
 * Live activity of the standalone agents, read from the same message stream the chat uses.
 * Frames arrive many times a second, so they are gathered in refs and shown at most every 600 ms.
 * Nothing here is stored: it describes the last few minutes and starts empty when the app opens.
 */
export function useOfficeActivity(workingCount: number): OfficeActivityState {
  const { conversations } = useConversationListSync();
  const conversationsRef = useRef(conversations);
  const { members } = useStaff();
  const membersRef = useRef(members);
  const currentRef = useRef(new Map<string, OfficeActivity & { at: number }>());
  const logRef = useRef<readonly OfficeLogLine[]>([]);
  const nextIdRef = useRef(1);
  const dirtyRef = useRef(false);
  const workingRef = useRef(workingCount);

  const [state, setState] = useState<OfficeActivityState>({ current: new Map(), log: [], history: [] });

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  useEffect(() => {
    workingRef.current = workingCount;
  }, [workingCount]);

  useEffect(() => {
    const unsubscribe = ipcBridge.conversation.responseStream.on((message) => {
      const activity = activityFromStream(message);
      if (!activity) return;
      const conversation = conversationsRef.current.find((item) => item.id === message.conversation_id);
      const backend = conversation ? resolveConversationBackend(conversation) : undefined;
      if (!backend) return;

      const at = Date.now();
      const owner = ownerOf(membersRef.current, message.conversation_id, backend);
      currentRef.current.set(owner, { ...activity, at });
      const next = appendLogLine(logRef.current, { at, owner, activity }, nextIdRef.current);
      if (next !== logRef.current) {
        nextIdRef.current += 1;
        logRef.current = next;
      }
      dirtyRef.current = true;
    });

    const flush = setInterval(() => {
      if (!dirtyRef.current) return;
      dirtyRef.current = false;
      setState((prev) => ({ ...prev, current: new Map(currentRef.current), log: logRef.current }));
    }, FLUSH_MS);

    const sample = setInterval(() => {
      setState((prev) => ({ ...prev, history: pushSample(prev.history, workingRef.current, SAMPLE_COUNT) }));
    }, SAMPLE_MS);

    return () => {
      unsubscribe();
      clearInterval(flush);
      clearInterval(sample);
    };
  }, []);

  return state;
}
