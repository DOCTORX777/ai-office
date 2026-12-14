/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Drawer, Input, Message, Popconfirm, Radio, Tag } from '@arco-design/web-react';
import { ipcBridge } from '@/common';
import type { IClaudeSession } from '@/common/adapter/ipcBridge';
import type { LogLineView } from '../Scene/OfficeWindows';
import type { OfficeEmployee } from '../officeRoster';
import type { ManagedAgent } from '@renderer/utils/model/agentTypes';
import ChatFields from './ChatFields';
import type { ChatOption } from './ChatFields';
import ModelFields from './ModelFields';
import { API_BACKEND, resolveApiModel } from './apiModels';
import { useProvidersQuery } from '@renderer/hooks/agent/useModelProviderList';
import { buildAgentRuntimeThoughtLevelOption } from '@renderer/utils/model/agentRuntimeCatalog';
import { NoAssistantError, assignTask, importClaudeSession } from './assignTask';
import { composeTask } from './employeeProfile';
import { briefingOf } from './staff';
import type { EmployeeProfile } from './employeeProfile';

type Props = {
  /** The employee being looked at; null keeps the panel closed. */
  employee: OfficeEmployee | null;
  profile: EmployeeProfile;
  /** Name as the user typed it; may be empty while being edited. */
  name: string;
  /** Conversations of the app running on this employee's agent. */
  chats: readonly ChatOption[];
  pinnedId?: string;
  /** Version of the instructions the carried-on chat already has. */
  briefed?: string;
  onBriefed: (conversationId: string, briefing: string) => void;
  onRename: (name: string) => void;
  onPickChat: (conversationId: string | undefined) => void;
  /** A conversation now belongs to this employee; pin makes it the one to carry on. */
  onLink: (conversationId: string, pin: boolean) => void;
  onDismiss: () => void;
  onSent: (task: string) => void;
  /** Tells the agent how to ask for a meeting; sent with the first message of a chat. */
  meetingNote: string;
  /** Requests of this employee waiting for a yes or a no. */
  approvals: React.ReactNode;
  /** Catalog entry of the employee's agent, where its models come from. */
  agent: ManagedAgent | undefined;
  /** Recent activity of this employee only, oldest first. */
  lines: readonly LogLineView[];
  /** Short text of the last delivery, when there is one. */
  lastDelivery?: string;
  onProfileChange: (profile: EmployeeProfile) => void;
  onOpenChat: (conversationId: string) => void;
  onOpenDelivery: () => void;
  onClose: () => void;
};

const STATE_COLOR: Partial<Record<OfficeEmployee['state'], string>> = {
  working: 'green',
  waiting: 'orange',
  error: 'red',
};

const Label: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className='mt-12px mb-4px text-13px font-[500] text-t-secondary'>{children}</div>
);

/** Everything about one employee: what it is doing, its function, and the box to give it a task. */
const EmployeePanel: React.FC<Props> = ({
  employee,
  profile,
  name,
  chats,
  pinnedId,
  briefed,
  onBriefed,
  onRename,
  onPickChat,
  onLink,
  onDismiss,
  onSent,
  meetingNote,
  approvals,
  agent,
  lines,
  lastDelivery,
  onProfileChange,
  onOpenChat,
  onOpenDelivery,
  onClose,
}) => {
  const { t, i18n } = useTranslation();
  const [task, setTask] = useState('');
  const [sending, setSending] = useState(false);

  // A half-written task for one employee must never be sent to another.
  useEffect(() => {
    setTask('');
  }, [employee?.key]);

  const latest = employee?.latest_conversation_id;
  const busy = employee?.state === 'working' || employee?.state === 'waiting';
  // Only a conversation the user picked is carried on; otherwise each task starts its own.
  const continuing = chats.some((chat) => chat.id === pinnedId);
  const { data: providers } = useProvidersQuery();
  const usesApi = employee?.backend === API_BACKEND;
  const apiModel = usesApi ? resolveApiModel(providers ?? [], profile.model) : undefined;
  // A new chat on an API key needs its provider and model; a continued one already has them.
  const needsModel = usesApi && !apiModel && !chats.some((chat) => chat.id === pinnedId);
  const canSend = !!task.trim() && !sending && !needsModel && !(continuing && busy);

  const update = (patch: Partial<EmployeeProfile>): void => onProfileChange({ ...profile, ...patch });

  const chooseFolder = async (): Promise<void> => {
    const picked = await ipcBridge.dialog.showOpen.invoke({ properties: ['openDirectory', 'createDirectory'] });
    if (picked?.[0]) update({ workspace: picked[0] });
  };

  const bringSession = async (session: IClaudeSession): Promise<void> => {
    onLink(await importClaudeSession(session, i18n.language), true);
  };

  const send = async (): Promise<void> => {
    if (!employee || !canSend) return;
    setSending(true);
    try {
      // The function and instructions go once to each chat, and again when they change.
      const briefing = briefingOf(profile);
      const message =
        continuing && (!briefing || briefing === briefed)
          ? task.trim()
          : composeTask(
              task,
              profile,
              {
                personality: t('team.office.panel.personality'),
                role: t('team.office.panel.role'),
                instructions: t('team.office.panel.instructions'),
              },
              meetingNote
            );
      const sentTo = await assignTask({
        backend: employee.backend,
        message,
        title: task.trim(),
        locale: i18n.language,
        workspace: profile.workspace,
        model: usesApi ? undefined : profile.model,
        effort: usesApi ? undefined : profile.effort,
        apiModel,
        effortOptionId: buildAgentRuntimeThoughtLevelOption(agent)?.id,
        conversationId: continuing ? pinnedId : undefined,
        onCreated: (conversationId) => onLink(conversationId, false),
      });
      if (briefing) onBriefed(sentTo, briefing);
      onSent(task.trim().slice(0, 200));
      setTask('');
      Message.success(t('team.office.panel.sent', { name: employee.name }));
      // Back to the office, to watch the character walk to its desk.
      onClose();
    } catch (error) {
      console.error('[office] failed to assign a task:', error);
      Message.error(
        error instanceof NoAssistantError ? t('team.office.panel.noAssistant') : t('team.office.panel.sendFailed')
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <Drawer
      width='min(460px, 100vw)'
      visible={employee !== null}
      title={
        employee && (
          <span className='flex items-center gap-8px'>
            {employee.name}
            <Tag color={STATE_COLOR[employee.state]}>{t(`team.office.state.${employee.state}`)}</Tag>
          </span>
        )
      }
      footer={null}
      onCancel={onClose}
    >
      {employee && (
        <div data-testid='office-employee-panel'>
          {employee.state === 'waiting' && latest && (
            <Alert
              type='warning'
              content={t('team.office.panel.approval')}
              action={
                <Button size='small' type='primary' onClick={() => onOpenChat(latest)}>
                  {t('team.office.panel.openChat')}
                </Button>
              }
            />
          )}

          {approvals}

          <Label>{t('team.office.staff.name')}</Label>
          <Input value={name} onChange={onRename} maxLength={30} data-testid='office-name-input' />

          <Label>{t('team.office.panel.task')}</Label>
          <Input.TextArea
            value={task}
            onChange={setTask}
            autoSize={{ minRows: 3, maxRows: 10 }}
            placeholder={t('team.office.panel.taskPlaceholder', { name: employee.name })}
            data-testid='office-task-input'
          />
          <ChatFields
            key={employee.key}
            backend={employee.backend}
            chats={chats}
            pinnedId={pinnedId}
            onPick={onPickChat}
            onImport={bringSession}
          />
          {needsModel && <div className='mt-8px text-12px text-t-secondary'>{t('team.office.panel.needsModel')}</div>}
          <div className='mt-10px flex flex-wrap gap-8px'>
            <Button type='primary' disabled={!canSend} loading={sending} onClick={send} data-testid='office-task-send'>
              {t('team.office.panel.send')}
            </Button>
            <Button onClick={() => onOpenChat(latest ?? '')} disabled={!latest}>
              {t('team.office.panel.openChat')}
            </Button>
          </div>

          <Label>{t('team.office.panel.now')}</Label>
          <div className='rd-8px bg-fill-2 px-10px py-8px text-12px lh-20px' data-testid='office-employee-activity'>
            {lines.length === 0 ? (
              <span className='text-t-secondary'>{t('team.office.panel.noActivity')}</span>
            ) : (
              lines.map((line) => (
                <div key={line.id} className='truncate'>
                  <span className='text-t-secondary me-6px'>{line.time}</span>
                  {line.text}
                </div>
              ))
            )}
          </div>

          {lastDelivery && (
            <>
              <Label>{t('team.office.panel.lastDelivery')}</Label>
              <div className='text-13px text-t-primary'>{lastDelivery}</div>
              <Button size='small' className='mt-6px' onClick={onOpenDelivery}>
                {t('team.office.panel.openReport')}
              </Button>
            </>
          )}

          <ModelFields agent={agent} profile={profile} onChange={update} />

          <Label>{t('team.office.panel.role')}</Label>
          <Input
            value={profile.role}
            onChange={(role) => update({ role })}
            maxLength={40}
            placeholder={t('team.office.panel.rolePlaceholder')}
            data-testid='office-role-input'
          />
          <Label>{t('team.office.panel.personality')}</Label>
          <Input
            value={profile.personality}
            onChange={(personality) => update({ personality })}
            maxLength={200}
            placeholder={t('team.office.panel.personalityPlaceholder')}
          />
          <Label>{t('team.office.panel.approvals')}</Label>
          <Radio.Group
            direction='vertical'
            value={profile.approvals}
            onChange={(approvals: EmployeeProfile['approvals']) => update({ approvals })}
          >
            <Radio value='important'>{t('team.office.panel.approveImportant')}</Radio>
            <Radio value='all'>{t('team.office.panel.approveAll')}</Radio>
          </Radio.Group>
          <div className='text-12px text-t-secondary'>{t('team.office.panel.approvalsHint')}</div>
          <Label>{t('team.office.panel.instructions')}</Label>
          <Input.TextArea
            value={profile.instructions}
            onChange={(instructions) => update({ instructions })}
            autoSize={{ minRows: 2, maxRows: 8 }}
            maxLength={20000}
            showWordLimit
            placeholder={t('team.office.panel.instructionsPlaceholder')}
          />
          <Label>{t('team.office.panel.folder')}</Label>
          {chats.find((chat) => chat.id === pinnedId)?.folder && (
            <div className='mb-4px text-12px text-t-secondary' data-testid='office-chat-folder'>
              {t('team.office.panel.chatFolder', { folder: chats.find((chat) => chat.id === pinnedId)?.folder })}
            </div>
          )}
          <div className='flex gap-8px'>
            <Input
              value={profile.workspace}
              onChange={(workspace) => update({ workspace })}
              placeholder={t('team.office.panel.folderPlaceholder')}
            />
            <Button onClick={chooseFolder}>{t('team.office.panel.browse')}</Button>
          </div>

          <div className='mt-8px text-12px text-t-secondary'>{t('team.office.panel.savedTo')}</div>

          <Popconfirm
            title={t('team.office.staff.dismissConfirm', { name: employee.name })}
            okText={t('team.office.staff.dismiss')}
            cancelText={t('team.office.report.cancel')}
            onOk={onDismiss}
          >
            <Button status='danger' size='small' className='mt-20px' data-testid='office-dismiss'>
              {t('team.office.staff.dismiss')}
            </Button>
          </Popconfirm>
        </div>
      )}
    </Drawer>
  );
};

export default EmployeePanel;
