/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Message, Select } from '@arco-design/web-react';
import { ipcBridge } from '@/common';
import type { IClaudeSession } from '@/common/adapter/ipcBridge';

export type ChatOption = { id: string; title: string; folder?: string };

type Props = {
  backend: string;
  /** Conversations of the app that run on this agent. */
  chats: readonly ChatOption[];
  pinnedId?: string;
  onPick: (conversationId: string | undefined) => void;
  onImport: (session: IClaudeSession) => Promise<void>;
};

/**
 * Which conversation this employee carries on: a new one per task, one from the app, or a Claude Code
 * conversation started in the terminal.
 */
const ChatFields: React.FC<Props> = ({ backend, chats, pinnedId, onPick, onImport }) => {
  const { t, i18n } = useTranslation();
  const [sessions, setSessions] = useState<IClaudeSession[] | null>(null);
  const [loading, setLoading] = useState(false);

  const listSessions = async (): Promise<void> => {
    setLoading(true);
    try {
      setSessions(await ipcBridge.application.listClaudeSessions.invoke());
    } catch (error) {
      console.error('[office] failed to list Claude sessions:', error);
      Message.error(t('team.office.chats.listFailed'));
    } finally {
      setLoading(false);
    }
  };

  const bring = async (id: string): Promise<void> => {
    const session = sessions?.find((item) => item.id === id);
    if (!session) return;
    setLoading(true);
    try {
      await onImport(session);
      setSessions(null);
      Message.success(t('team.office.chats.imported'));
    } catch (error) {
      console.error('[office] failed to bring a Claude session:', error);
      Message.error(t('team.office.chats.importFailed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div data-testid='office-chat-fields'>
      <div className='mt-12px mb-4px text-13px font-[500] text-t-secondary'>{t('team.office.chats.label')}</div>
      <Select
        className='w-full'
        showSearch
        value={chats.some((chat) => chat.id === pinnedId) ? pinnedId : ''}
        onChange={(value: string) => onPick(value || undefined)}
        filterOption={(input, option) =>
          String((option as React.ReactElement<{ children?: React.ReactNode }>).props.children ?? '')
            .toLowerCase()
            .includes(input.toLowerCase())
        }
        data-testid='office-chat-select'
      >
        <Select.Option value=''>{t('team.office.chats.newEachTime')}</Select.Option>
        {chats.map((chat) => (
          <Select.Option key={chat.id} value={chat.id}>
            {chat.title}
          </Select.Option>
        ))}
      </Select>

      {backend === 'claude' && (
        <div className='mt-8px'>
          {sessions === null ? (
            <Button size='small' loading={loading} onClick={listSessions} data-testid='office-list-sessions'>
              {t('team.office.chats.fromTerminal')}
            </Button>
          ) : (
            <>
              <Select
                className='w-full'
                showSearch
                loading={loading}
                placeholder={t('team.office.chats.pickSession')}
                notFoundContent={t('team.office.chats.noSessions')}
                onChange={(id: string) => void bring(id)}
                filterOption={(input, option) =>
                  String((option as React.ReactElement<{ title?: string }>).props.title ?? '')
                    .toLowerCase()
                    .includes(input.toLowerCase())
                }
                data-testid='office-session-select'
              >
                {sessions.map((session) => (
                  <Select.Option key={session.id} value={session.id} title={`${session.title} ${session.cwd}`}>
                    <div className='truncate'>{session.title}</div>
                    <div className='truncate text-11px text-t-secondary'>
                      {new Date(session.updated_at).toLocaleDateString(i18n.language)} · {session.cwd}
                    </div>
                  </Select.Option>
                ))}
              </Select>
              <div className='mt-4px text-12px text-t-secondary'>{t('team.office.chats.sessionHint')}</div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default ChatFields;
