/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Drawer, Input, Message, Spin, Tag } from '@arco-design/web-react';
import { ipcBridge } from '@/common';
import type { IClaudeSession } from '@/common/adapter/ipcBridge';

type Props = {
  visible: boolean;
  /** Bring the session into the app and open it. */
  onOpen: (session: IClaudeSession) => Promise<void>;
  onClose: () => void;
};

/** A session written to this recently is probably still open in a terminal. */
export const IN_USE_MS = 2 * 60_000;

export const matchSessions = (sessions: readonly IClaudeSession[], query: string): IClaudeSession[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return sessions.filter((session) => {
    const text = `${session.title} ${session.cwd}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
};

/** Every Claude Code conversation on this computer; a click opens it in the app with its history. */
const SessionsDrawer: React.FC<Props> = ({ visible, onOpen, onClose }) => {
  const { t, i18n } = useTranslation();
  const [sessions, setSessions] = useState<IClaudeSession[] | null>(null);
  const [query, setQuery] = useState('');
  const [openingId, setOpeningId] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setSessions(null);
    setQuery('');
    ipcBridge.application.listClaudeSessions
      .invoke()
      .then(setSessions)
      .catch((error: unknown) => {
        console.error('[office] failed to list Claude sessions:', error);
        Message.error(t('team.office.chats.listFailed'));
        setSessions([]);
      });
  }, [visible, t]);

  const open = async (session: IClaudeSession): Promise<void> => {
    if (openingId) return;
    setOpeningId(session.id);
    try {
      await onOpen(session);
    } catch (error) {
      console.error('[office] failed to open a Claude session:', error);
      Message.error(t('team.office.chats.importFailed'));
    } finally {
      setOpeningId(null);
    }
  };

  const shown = sessions ? matchSessions(sessions, query) : [];

  return (
    <Drawer
      visible={visible}
      width='min(520px, 100vw)'
      title={t('team.office.chats.mine')}
      footer={null}
      onCancel={onClose}
      unmountOnExit
    >
      <div data-testid='office-sessions'>
        <Input.Search value={query} onChange={setQuery} placeholder={t('team.office.chats.pickSession')} />
        <div className='mt-8px mb-12px text-12px text-t-secondary'>{t('team.office.chats.sessionHint')}</div>
        {sessions === null ? (
          <Spin className='block mt-24px text-center' />
        ) : shown.length === 0 ? (
          <div className='text-13px text-t-secondary'>{t('team.office.chats.noSessions')}</div>
        ) : (
          <div className='flex flex-col gap-6px'>
            {shown.map((session) => (
              <div
                key={session.id}
                role='button'
                tabIndex={0}
                className='px-12px py-8px rd-8px cursor-pointer bg-fill-2 hover:bg-fill-3'
                onClick={() => void open(session)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  void open(session);
                }}
                data-testid={`office-session-${session.id}`}
              >
                <div className='flex items-center gap-8px'>
                  <span className='min-w-0 flex-1 truncate text-13px font-[500] text-t-primary'>{session.title}</span>
                  {openingId === session.id && <Spin size={14} />}
                  {Date.now() - session.updated_at < IN_USE_MS && (
                    <Tag size='small' color='orange'>
                      {t('team.office.chats.inUse')}
                    </Tag>
                  )}
                </div>
                <div className='truncate text-11px text-t-secondary'>
                  {new Date(session.updated_at).toLocaleString(i18n.language)} · {session.cwd}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Drawer>
  );
};

export default SessionsDrawer;
