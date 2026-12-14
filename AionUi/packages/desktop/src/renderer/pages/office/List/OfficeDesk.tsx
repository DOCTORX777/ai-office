/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';
import { Card, Tag } from '@arco-design/web-react';
import TeamAgentIdentity from '@renderer/pages/team/components/TeamAgentIdentity';
import type { OfficeDeskCard, OfficeDeskState } from '../officeRoster';
import styles from './OfficeDesk.module.css';

type Props = {
  desk: OfficeDeskCard;
  onOpen: () => void;
  /** Extra content under the desk, such as the last delivery of the employee. */
  footer?: React.ReactNode;
};

const STATE_TAG_COLOR: Record<OfficeDeskState, string> = {
  working: 'green',
  waiting: 'orange',
  idle: 'gray',
  sleeping: 'gray',
  error: 'red',
  done: 'arcoblue',
};

const OfficeDesk: React.FC<Props> = ({ desk, onOpen, footer }) => {
  const { t } = useTranslation();
  const isLeader = desk.role === 'leader';

  return (
    <Card
      hoverable
      className={styles.desk}
      bodyStyle={{ padding: 12 }}
      onClick={onOpen}
      data-testid={`office-desk-${desk.key}`}
      data-state={desk.state}
    >
      <div className={classNames(styles.stateBar, styles[desk.state])} />
      <div
        className={classNames('mt-10px flex items-center gap-8px min-w-0', desk.state === 'sleeping' && 'opacity-60')}
      >
        <TeamAgentIdentity
          assistant_name={desk.name}
          assistant_backend={desk.backend}
          icon={desk.icon}
          conversation_id={desk.conversation_id}
          isLeader={isLeader}
          className='min-w-0'
          nameClassName='text-14px font-[500] text-t-primary truncate'
        />
      </div>
      <div className='mt-8px flex items-center justify-between gap-8px'>
        <Tag size='small' color={STATE_TAG_COLOR[desk.state]}>
          {t(`team.office.state.${desk.state}`)}
        </Tag>
        {desk.state === 'working' && (
          <span className={styles.typing} aria-hidden='true'>
            <span />
            <span />
            <span />
          </span>
        )}
      </div>
      {desk.last_message && (
        <div className='mt-6px text-12px text-t-secondary line-clamp-2' title={desk.last_message}>
          {desk.last_message}
        </div>
      )}
      {footer}
    </Card>
  );
};

export default OfficeDesk;
