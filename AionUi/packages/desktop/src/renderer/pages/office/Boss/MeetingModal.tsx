/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Checkbox, Input, Modal } from '@arco-design/web-react';

type Props = {
  visible: boolean;
  /** Who can be invited. */
  people: readonly { id: string; name: string }[];
  /** Filled in when an agent asked for the meeting. */
  initialTopic?: string;
  initialPeople?: readonly string[];
  onStart: (topic: string, participants: string[]) => void;
  onClose: () => void;
};

/** The boss calls a meeting: the subject and who takes part. */
const MeetingModal: React.FC<Props> = ({ visible, people, initialTopic, initialPeople, onStart, onClose }) => {
  const { t } = useTranslation();
  const [topic, setTopic] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);

  useEffect(() => {
    if (!visible) return;
    setTopic(initialTopic ?? '');
    setChosen([...(initialPeople ?? [])]);
    // Only when it opens: typing must not be overwritten while it is open.
  }, [visible]);

  const ready = topic.trim().length > 0 && chosen.length >= 2;

  return (
    <Modal
      title={t('team.office.meeting.call')}
      visible={visible}
      okText={t('team.office.meeting.start')}
      cancelText={t('team.office.report.cancel')}
      okButtonProps={{ disabled: !ready }}
      onOk={() => {
        if (ready) onStart(topic.trim(), chosen);
      }}
      onCancel={onClose}
      unmountOnExit
    >
      <div data-testid='office-meeting-form'>
        <div className='mb-4px text-13px font-[500] text-t-secondary'>{t('team.office.meeting.topic')}</div>
        <Input.TextArea
          value={topic}
          onChange={setTopic}
          autoSize={{ minRows: 3, maxRows: 8 }}
          placeholder={t('team.office.meeting.topicPlaceholder')}
        />
        <div className='mt-12px mb-4px text-13px font-[500] text-t-secondary'>{t('team.office.meeting.who')}</div>
        <Checkbox.Group value={chosen} onChange={(value: string[]) => setChosen(value)} direction='vertical'>
          {people.map((person) => (
            <Checkbox key={person.id} value={person.id}>
              {person.name}
            </Checkbox>
          ))}
        </Checkbox.Group>
        <div className='mt-8px text-12px text-t-secondary'>{t('team.office.meeting.hint')}</div>
      </div>
    </Modal>
  );
};

export default MeetingModal;
