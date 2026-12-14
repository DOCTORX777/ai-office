/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Tag } from '@arco-design/web-react';
import { countUnread } from './reportList';
import { formatRelativeTime, toExcerpt } from './reportText';
import type { OfficeReport, OfficeReportStatus } from './reportTypes';

type Props = {
  reports: readonly OfficeReport[];
  now: number;
  nameOf: (owner: string) => string;
  onOpen: (report: OfficeReport) => void;
};

/** Newest deliveries shown on the page; the full history stays in the store. */
const FEED_SIZE = 8;

const STATUS_COLOR: Record<OfficeReportStatus, string> = { done: 'green', error: 'red', stopped: 'gray' };

/** What every employee has handed in lately, newest first. The boss reads and opens them from here. */
const ReportsFeed: React.FC<Props> = ({ reports, now, nameOf, onOpen }) => {
  const { t, i18n } = useTranslation();
  const unread = countUnread(reports);

  return (
    <section data-testid='office-deliveries'>
      <div className='mb-10px flex items-center gap-8px'>
        <span className='text-14px font-[500] text-t-secondary'>{t('team.office.report.feedTitle')}</span>
        {unread > 0 && (
          <Tag size='small' color='arcoblue' data-testid='office-unread-count'>
            {t('team.office.report.unread', { count: unread })}
          </Tag>
        )}
      </div>

      {reports.length === 0 ? (
        <div className='text-13px text-t-secondary'>{t('team.office.report.feedEmpty')}</div>
      ) : (
        <div className='flex flex-col gap-6px'>
          {reports.slice(0, FEED_SIZE).map((report) => (
            <div
              key={report.id}
              className='flex items-center gap-10px px-12px py-8px rd-8px cursor-pointer bg-fill-2 hover:bg-fill-3 transition-colors'
              onClick={() => onOpen(report)}
              data-testid={`office-feed-${report.id}`}
            >
              <span
                className={`inline-block w-6px h-6px rounded-full shrink-0 ${report.read ? 'bg-transparent' : 'bg-[color:var(--color-primary-6)]'}`}
              />
              <span className='shrink-0 text-13px font-[500] text-t-primary'>
                {nameOf(report.owner ?? report.backend)}
              </span>
              <Tag size='small' color={STATUS_COLOR[report.status]}>
                {t(`team.office.report.status.${report.status}`)}
              </Tag>
              <span className='min-w-0 flex-1 truncate text-13px text-t-secondary'>
                {toExcerpt(report.request, 140)}
              </span>
              <span className='shrink-0 text-12px text-t-secondary'>
                {formatRelativeTime(report.finished_at, now, i18n.language)}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export default ReportsFeed;
