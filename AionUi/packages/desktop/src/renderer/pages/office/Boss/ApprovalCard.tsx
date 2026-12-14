/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Message } from '@arco-design/web-react';
import { answerApproval, answerChoice, answerValues } from './approvals';
import type { Approval } from './approvals';

type Props = { approval: Approval; who: string; onAnswered: () => void };

/** One request, with exactly what is being asked, and a yes or a no. */
const ApprovalCard: React.FC<Props> = ({ approval, who, onAnswered }) => {
  const { t } = useTranslation();
  const [sending, setSending] = useState(false);
  const { allow, reject } = answerValues(approval);
  const [picked, setPicked] = useState<string[][]>([]);
  const questions = approval.questions ?? [];
  const chosenAll = questions.every((_, index) => (picked[index]?.length ?? 0) > 0);

  const send = async (run: () => Promise<void>): Promise<void> => {
    setSending(true);
    try {
      await run();
      onAnswered();
    } catch (error) {
      console.error('[office] failed to answer a request:', error);
      Message.error(t('team.office.boss.answerFailed'));
    } finally {
      setSending(false);
    }
  };

  const answer = (value: string): Promise<void> => send(() => answerApproval(approval, value));

  if (questions.length > 0) {
    return (
      <div className='px-10px py-8px rd-8px bg-fill-2' data-testid='office-choice'>
        <div className='text-13px text-t-primary'>
          <span className='font-[600]'>{who}</span> {t('team.office.boss.asksYou')}
        </div>
        {questions.map((question, index) => (
          <div key={question.question} className='mt-8px'>
            <div className='text-13px text-t-primary'>{question.question}</div>
            <div className='mt-6px flex flex-col gap-6px'>
              {question.options.map((option) => (
                <Button
                  key={option.label}
                  size='small'
                  type={picked[index]?.includes(option.label) ? 'primary' : 'secondary'}
                  onClick={() =>
                    setPicked((previous) => {
                      const next = questions.map((_, i) => previous[i] ?? []);
                      next[index] = [option.label];
                      return next;
                    })
                  }
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>
        ))}
        <Button
          size='small'
          type='primary'
          className='mt-8px'
          disabled={!chosenAll}
          loading={sending}
          onClick={() => void send(() => answerChoice(approval, picked))}
        >
          {t('team.office.boss.answer')}
        </Button>
      </div>
    );
  }

  return (
    <div className='px-10px py-8px rd-8px bg-fill-2' data-testid='office-approval'>
      <div className='text-13px text-t-primary'>
        <span className='font-[600]'>{who}</span> {t('team.office.boss.wants', { tool: approval.title })}
      </div>
      {approval.detail && (
        <pre className='m-0 mt-6px max-h-120px overflow-auto whitespace-pre-wrap break-all text-12px'>
          {approval.detail}
        </pre>
      )}
      <div className='mt-8px flex gap-8px'>
        {allow && (
          <Button
            size='small'
            type='primary'
            loading={sending}
            onClick={() => void answer(allow)}
            data-testid='office-approve'
          >
            {t('team.office.boss.approve')}
          </Button>
        )}
        {reject && (
          <Button size='small' status='danger' disabled={sending} onClick={() => void answer(reject)}>
            {t('team.office.boss.reject')}
          </Button>
        )}
      </div>
    </div>
  );
};

export default ApprovalCard;
