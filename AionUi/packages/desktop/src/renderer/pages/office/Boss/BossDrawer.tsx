/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Drawer, Input } from '@arco-design/web-react';
import ApprovalCard from './ApprovalCard';
import type { Approval } from './approvals';
import type { TokenTotals } from './usageLedger';
import { formatTokens } from './format';

export type BossRow = {
  id: string;
  name: string;
  sentence: string;
  today: TokenTotals;
  total: TokenTotals;
  onOpen: () => void;
};

export type BossApproval = Approval & { who: string };

type Props = {
  visible: boolean;
  approvals: readonly BossApproval[];
  /** Employees waiting on something that has no quick answer here, such as a question. */
  stuck: readonly { id: string; name: string; onOpenChat: () => void }[];
  rows: readonly BossRow[];
  unread: readonly { id: string; line: string; onOpen: () => void }[];
  onAnswered: () => void;
  onClose: () => void;
  /** Agents asking for a meeting. */
  requests: readonly { id: string; line: string; onCall: () => void }[];
  decisions: readonly { id: string; sentence: string; discussion: string }[];
  /** Name as typed; empty shows the default. */
  name: string;
  defaultName: string;
  onRename: (name: string) => void;
};

const Title: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className='mt-18px mb-8px text-13px font-[600] text-t-secondary first:mt-0'>{children}</div>
);

/** The boss's desk: what needs a yes or no, what each one is doing, what arrived and what it cost. */
const BossDrawer: React.FC<Props> = ({
  visible,
  approvals,
  stuck,
  rows,
  unread,
  onAnswered,
  onClose,
  requests,
  decisions,
  name,
  defaultName,
  onRename,
}) => {
  const { t, i18n } = useTranslation();
  const tokens = (totals: TokenTotals): string => formatTokens(totals, i18n.language);

  return (
    <Drawer
      visible={visible}
      width='min(520px, 100vw)'
      title={t('team.office.boss.title')}
      footer={null}
      onCancel={onClose}
    >
      <div data-testid='office-boss-desk'>
        <Title>{t('team.office.boss.myName')}</Title>
        <Input
          value={name}
          onChange={onRename}
          maxLength={30}
          placeholder={defaultName}
          data-testid='office-boss-name'
        />

        <Title>{t('team.office.boss.toApprove')}</Title>
        {approvals.length === 0 && stuck.length === 0 && (
          <div className='text-13px text-t-secondary'>{t('team.office.boss.nothingToApprove')}</div>
        )}
        <div className='flex flex-col gap-8px'>
          {approvals.map((approval) => (
            <ApprovalCard key={approval.call_id} approval={approval} who={approval.who} onAnswered={onAnswered} />
          ))}
          {stuck.map((item) => (
            <div key={item.id} className='flex items-center gap-8px text-13px'>
              <span className='flex-1'>{t('team.office.boss.waitsInChat', { name: item.name })}</span>
              <Button size='small' onClick={item.onOpenChat}>
                {t('team.office.panel.openChat')}
              </Button>
            </div>
          ))}
        </div>

        {requests.map((request) => (
          <div
            key={request.id}
            className='mt-8px flex items-center gap-8px text-13px'
            data-testid='office-meeting-request'
          >
            <span className='flex-1'>{request.line}</span>
            <Button size='small' type='primary' onClick={request.onCall}>
              {t('team.office.meeting.call')}
            </Button>
          </div>
        ))}

        {decisions.length > 0 && (
          <>
            <Title>{t('team.office.meeting.decisions')}</Title>
            <div className='flex flex-col gap-6px'>
              {decisions.map((item) => (
                <details
                  key={item.id}
                  className='px-10px py-8px rd-8px bg-fill-2 text-13px'
                  data-testid='office-decision'
                >
                  <summary className='cursor-pointer'>{item.sentence}</summary>
                  <div className='mt-6px whitespace-pre-wrap text-12px text-t-secondary'>{item.discussion}</div>
                </details>
              ))}
            </div>
          </>
        )}

        <Title>{t('team.office.boss.now')}</Title>
        <div className='flex flex-col gap-6px'>
          {rows.map((row) => (
            <div
              key={row.id}
              role='button'
              tabIndex={0}
              className='px-10px py-8px rd-8px cursor-pointer bg-fill-2 hover:bg-fill-3'
              onClick={row.onOpen}
              onKeyDown={(event) => {
                if (event.key === 'Enter') row.onOpen();
              }}
              data-testid='office-boss-row'
            >
              <div className='text-13px text-t-primary'>
                <span className='font-[600]'>{row.name}:</span> {row.sentence}
              </div>
              <div className='text-11px text-t-secondary'>
                {t('team.office.boss.tokensLine', { today: tokens(row.today), total: tokens(row.total) })}
              </div>
            </div>
          ))}
        </div>

        {unread.length > 0 && (
          <>
            <Title>{t('team.office.boss.arrived')}</Title>
            <div className='flex flex-col gap-6px'>
              {unread.map((item) => (
                <div key={item.id} className='flex items-center gap-8px text-13px'>
                  <span className='min-w-0 flex-1 truncate'>{item.line}</span>
                  <Button size='small' onClick={item.onOpen}>
                    {t('team.office.panel.openReport')}
                  </Button>
                </div>
              ))}
            </div>
          </>
        )}
        <div className='mt-16px text-11px text-t-secondary'>{t('team.office.boss.tokensHint')}</div>
      </div>
    </Drawer>
  );
};

export default BossDrawer;
