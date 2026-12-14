/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/** Holds a meeting with real agents: a chat per participant, answers gathered as their turns end. */

import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Message } from '@arco-design/web-react';
import { ipcBridge } from '@/common';
import { useProvidersQuery } from '@renderer/hooks/agent/useModelProviderList';
import { API_BACKEND, resolveApiModel } from '../Employee/apiModels';
import { assignTask } from '../Employee/assignTask';
import type { StaffMember } from '../Employee/staff';
import { buildReport } from '../Report/buildReport';
import { runMeeting } from './meeting';
import type { Participant } from './meeting';
import { addMeeting, changeMeeting } from './meetingStore';

const ANSWER_TIMEOUT_MS = 5 * 60_000;
const MIN_MEETING_MS = 20_000;

/** The next turn of a conversation to end. Listening starts before the message is sent, so it cannot be missed. */
const nextTurn = (conversationId: () => string | undefined) => {
  let stop: () => void = () => undefined;
  const done = new Promise<{ id: string; turn: string; state: string }>((resolve, reject) => {
    const timer = setTimeout(() => {
      stop();
      reject(new Error('no answer in time'));
    }, ANSWER_TIMEOUT_MS);
    const unsubscribe = ipcBridge.conversation.turnCompleted.on((event) => {
      if (event.session_id !== conversationId()) return;
      stop();
      resolve({ id: event.session_id, turn: event.turn_id, state: event.state });
    });
    stop = () => {
      clearTimeout(timer);
      unsubscribe();
    };
  });
  return done;
};

const answerOf = async (turn: { id: string; turn: string; state: string }): Promise<string> => {
  const page = await ipcBridge.database.getConversationMessages.invoke({
    conversation_id: turn.id,
    limit: 40,
    content_mode: 'full',
  });
  const report = buildReport({
    conversation_id: turn.id,
    turn_id: turn.turn,
    backend: '',
    finished_at: Date.now(),
    state: turn.state,
    messages: page.items,
  });
  if (!report?.result || report.status === 'error') throw new Error(report?.result || 'no answer');
  return report.result;
};

export function useMeetingRoom(members: readonly StaffMember[]) {
  const { t, i18n } = useTranslation();
  const { data: providers } = useProvidersQuery();

  return useCallback(
    async (topic: string, participantIds: string[]): Promise<void> => {
      const invited = participantIds.flatMap((id) => members.filter((member) => member.id === id));
      const meetingId = crypto.randomUUID();
      const startedAt = Date.now();
      addMeeting({
        id: meetingId,
        at: Date.now(),
        topic,
        participants: invited.map((member) => member.id),
        status: 'running',
        decision: '',
        transcript: [],
        conversation_ids: [],
      });

      const chats = new Map<string, string>();
      const ask = async (participant: Participant, message: string): Promise<string> => {
        const member = invited.find((item) => item.id === participant.id) as StaffMember;
        const usesApi = member.backend === API_BACKEND;
        let conversationId = chats.get(participant.id);
        const turn = nextTurn(() => conversationId);
        const character = [member.profile.role, member.profile.personality].filter((item) => item.trim()).join('. ');
        await assignTask({
          backend: member.backend,
          message: conversationId || !character ? message : `${character}\n\n${message}`,
          title: `${t('team.office.meeting.title')}: ${topic}`,
          locale: i18n.language,
          workspace: '',
          model: usesApi ? undefined : member.profile.model,
          apiModel: usesApi ? resolveApiModel(providers ?? [], member.profile.model) : undefined,
          conversationId,
          onCreated: (id) => {
            conversationId = id;
            chats.set(participant.id, id);
            changeMeeting(meetingId, (meeting) => ({
              ...meeting,
              conversation_ids: [...meeting.conversation_ids, id],
            }));
          },
        });
        return answerOf(await turn);
      };

      try {
        const result = await runMeeting(
          topic,
          invited.map((member) => ({ id: member.id, name: member.name })),
          {
            opinion: (subject) => t('team.office.meeting.askOpinion', { topic: subject }),
            react: (colleagues) => t('team.office.meeting.askReaction', { colleagues }),
            decide: (discussion) => t('team.office.meeting.askDecision', { discussion }),
          },
          ask,
          (contribution) =>
            changeMeeting(meetingId, (meeting) => ({ ...meeting, transcript: [...meeting.transcript, contribution] }))
        );
        // Quick answers would end the meeting before anybody reached the room.
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, MIN_MEETING_MS - (Date.now() - startedAt))));
        changeMeeting(meetingId, (meeting) => ({ ...meeting, status: 'done', decision: result.decision }));
        Message.success(t('team.office.meeting.decided', { decision: result.decision }));
      } catch (error) {
        console.error('[office] the meeting failed:', error);
        changeMeeting(meetingId, (meeting) => ({ ...meeting, status: 'failed' }));
        Message.error(t('team.office.meeting.failed'));
      }
    },
    [members, providers, i18n.language, t]
  );
}
