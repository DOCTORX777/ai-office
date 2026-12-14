/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, Drawer, Dropdown, Menu, Message, Modal, Tag } from '@arco-design/web-react';
import MarkdownView from '@renderer/components/Markdown';
import { requestConversationSendBoxPrefill } from '@renderer/hooks/chat/useSendBoxDraft';
import { copyText } from '@renderer/utils/ui/clipboard';
import { formatReportMarkdown } from './reportText';
import type { ReportLabels } from './reportText';
import type { OfficeReport, OfficeReportStatus } from './reportTypes';

/** An employee that can receive a report. Receiving only fills its message box; the boss still presses send. */
export type HandoffTarget = {
  id: string;
  name: string;
  latest_conversation_id?: string;
};

type Props = {
  report: OfficeReport | null;
  agentName: string;
  targets: readonly HandoffTarget[];
  onClose: () => void;
};

/** Actions listed before folding the rest into "+N more". */
const VISIBLE_ACTIONS = 12;

const STATUS_COLOR: Record<OfficeReportStatus, string> = { done: 'green', error: 'red', stopped: 'gray' };

const ReportBody: React.FC<Omit<Props, 'report' | 'onClose'> & { report: OfficeReport }> = ({
  report,
  agentName,
  targets,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const labels = useMemo<ReportLabels>(
    () => ({
      title: t('team.office.report.title'),
      request: t('team.office.report.request'),
      actions: t('team.office.report.actions'),
      result: t('team.office.report.result'),
      noResult: t('team.office.report.noResult'),
      status: {
        done: t('team.office.report.status.done'),
        error: t('team.office.report.status.error'),
        stopped: t('team.office.report.status.stopped'),
      },
      actionCount: t('team.office.report.actionCount', { count: report.action_count }),
    }),
    [t, report.action_count]
  );

  const openConversation = (): void => {
    void navigate(`/conversation/${report.conversation_id}`);
  };

  const copyReport = async (): Promise<void> => {
    try {
      await copyText(formatReportMarkdown(report, agentName, labels));
      Message.success(t('team.office.report.copied'));
    } catch (error) {
      console.warn('[office] could not copy the report:', error);
    }
  };

  const askForReport = (): void => {
    requestConversationSendBoxPrefill(report.conversation_id, t('team.office.report.requestPrompt'));
    openConversation();
  };

  const handoff = (target: HandoffTarget): void => {
    Modal.confirm({
      title: t('team.office.report.handoffTitle', { name: target.name }),
      content: t('team.office.report.handoffContent', { name: target.name }),
      okText: t('team.office.report.handoffConfirm'),
      cancelText: t('team.office.report.cancel'),
      onOk: () => {
        const markdown = formatReportMarkdown(report, agentName, labels);
        if (target.latest_conversation_id) {
          requestConversationSendBoxPrefill(target.latest_conversation_id, markdown);
          void navigate(`/conversation/${target.latest_conversation_id}`);
        } else {
          void navigate('/guid', { state: { prefillPrompt: markdown } });
        }
      },
    });
  };

  const hiddenActions = Math.max(0, report.actions.length - VISIBLE_ACTIONS);

  return (
    <div className='flex flex-col gap-16px' data-testid='office-report'>
      <div className='flex flex-wrap items-center gap-8px'>
        <Tag color={STATUS_COLOR[report.status]}>{labels.status[report.status]}</Tag>
        <span className='text-12px text-t-secondary'>{new Date(report.finished_at).toLocaleString()}</span>
      </div>

      <section>
        <div className='mb-4px text-13px font-[600] text-t-secondary'>{labels.request}</div>
        <div className='whitespace-pre-wrap text-14px text-t-primary'>{report.request}</div>
      </section>

      {report.actions.length > 0 && (
        <section>
          <div className='mb-4px text-13px font-[600] text-t-secondary'>
            {labels.actions} · {labels.actionCount}
          </div>
          <ul className='m-0 ps-18px text-13px text-t-primary'>
            {report.actions.slice(0, VISIBLE_ACTIONS).map((action) => (
              <li key={action} className='break-all'>
                {action}
              </li>
            ))}
          </ul>
          {hiddenActions > 0 && (
            <div className='mt-4px text-12px text-t-secondary'>
              {t('team.office.report.moreActions', { count: hiddenActions })}
            </div>
          )}
        </section>
      )}

      <section>
        <div className='mb-4px text-13px font-[600] text-t-secondary'>{labels.result}</div>
        {report.result ? (
          <MarkdownView>{report.result}</MarkdownView>
        ) : (
          <div className='text-13px text-t-secondary'>{labels.noResult}</div>
        )}
      </section>

      <div className='flex flex-wrap gap-8px pt-8px border-t border-t-solid border-[color:var(--color-border-2)]'>
        <Button type='primary' onClick={openConversation}>
          {t('team.office.report.openChat')}
        </Button>
        <Button onClick={() => void copyReport()}>{t('team.office.report.copy')}</Button>
        <Button title={t('team.office.report.askReportHint')} onClick={askForReport}>
          {t('team.office.report.askReport')}
        </Button>
        <Dropdown
          trigger='click'
          position='bl'
          droplist={
            <Menu>
              {targets.length === 0 ? (
                <Menu.Item key='none' disabled>
                  {t('team.office.report.handoffEmpty')}
                </Menu.Item>
              ) : (
                targets.map((target) => (
                  <Menu.Item key={target.id} onClick={() => handoff(target)}>
                    {target.name}
                  </Menu.Item>
                ))
              )}
            </Menu>
          }
        >
          <Button>{t('team.office.report.handoff')}</Button>
        </Dropdown>
      </div>
    </div>
  );
};

const ReportDrawer: React.FC<Props> = ({ report, agentName, targets, onClose }) => {
  const { t } = useTranslation();

  return (
    <Drawer
      visible={report !== null}
      width='min(560px, 100vw)'
      title={`${t('team.office.report.title')} · ${agentName}`}
      footer={null}
      onCancel={onClose}
      unmountOnExit
    >
      {report && <ReportBody report={report} agentName={agentName} targets={targets} />}
    </Drawer>
  );
};

export default ReportDrawer;
