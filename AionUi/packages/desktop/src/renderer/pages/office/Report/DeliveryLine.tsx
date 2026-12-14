/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { formatRelativeTime, toExcerpt } from './reportText';
import type { OfficeReport } from './reportTypes';

type Props = {
  report: OfficeReport;
  now: number;
  onOpen: () => void;
};

/** The last delivery of an employee, shown on its desk. Opening it does not open the chat behind the desk. */
const DeliveryLine: React.FC<Props> = ({ report, now, onOpen }) => {
  const { t, i18n } = useTranslation();
  const summary = toExcerpt(report.result || report.request);

  return (
    <div
      className='mt-10px pt-8px border-t border-t-solid border-[color:var(--color-border-2)] cursor-pointer'
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
      data-testid={`office-delivery-${report.backend}`}
    >
      <div className='flex items-center gap-6px text-12px text-t-secondary'>
        {!report.read && (
          <span className='inline-block w-6px h-6px rounded-full bg-[color:var(--color-primary-6)] shrink-0' />
        )}
        <span className='truncate'>
          {t('team.office.report.lastDelivery')} · {formatRelativeTime(report.finished_at, now, i18n.language)}
        </span>
      </div>
      <div className='mt-4px text-12px text-t-primary line-clamp-2' title={summary}>
        {summary}
      </div>
    </div>
  );
};

export default DeliveryLine;
