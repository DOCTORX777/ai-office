/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input, Modal, Select } from '@arco-design/web-react';
import type { ManagedAgent } from '@renderer/utils/model/agentTypes';
import ModelFields from './ModelFields';
import { API_BACKEND, resolveApiModel } from './apiModels';
import { useProvidersQuery } from '@renderer/hooks/agent/useModelProviderList';
import { backendOf } from '../officeRoster';
import { EMPTY_PROFILE } from './employeeProfile';
import type { EmployeeProfile } from './employeeProfile';

export type NewEmployee = { name: string; backend: string; profile: EmployeeProfile };

type Props = {
  visible: boolean;
  /** Agents that can be hired, one per backend. */
  agents: readonly ManagedAgent[];
  onHire: (employee: NewEmployee) => void;
  onClose: () => void;
};

const Label: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className='mt-12px mb-4px text-13px font-[500] text-t-secondary'>{children}</div>
);

/** Add an employee by hand: a name, which agent it runs on, its model and its function. */
const HireModal: React.FC<Props> = ({ visible, agents, onHire, onClose }) => {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [backend, setBackend] = useState<string | undefined>(undefined);
  const [profile, setProfile] = useState<EmployeeProfile>(EMPTY_PROFILE);

  useEffect(() => {
    if (!visible) return;
    setName('');
    setBackend(undefined);
    setProfile(EMPTY_PROFILE);
  }, [visible]);

  const { data: providers } = useProvidersQuery();
  const agent = agents.find((item) => backendOf(item) === backend);
  // Without a model an employee on an API key could not take any task.
  const ready =
    !!name.trim() && !!agent && (backend !== API_BACKEND || !!resolveApiModel(providers ?? [], profile.model));

  return (
    <Modal
      title={t('team.office.staff.hire')}
      visible={visible}
      okText={t('team.office.staff.confirmHire')}
      cancelText={t('team.office.report.cancel')}
      okButtonProps={{ disabled: !ready }}
      onOk={() => {
        if (ready && backend) onHire({ name: name.trim(), backend, profile });
      }}
      onCancel={onClose}
      unmountOnExit
    >
      <div data-testid='office-hire'>
        <div className='mb-4px text-13px font-[500] text-t-secondary'>{t('team.office.staff.name')}</div>
        <Input value={name} onChange={setName} maxLength={30} data-testid='office-hire-name' />
        <Label>{t('team.office.staff.agent')}</Label>
        <Select
          className='w-full'
          value={backend}
          placeholder={t('team.office.staff.agentPlaceholder')}
          // A model belongs to one agent, so changing the agent clears the choice.
          onChange={(value: string) => {
            setBackend(value);
            setProfile((previous) => ({ ...previous, model: '', effort: '' }));
          }}
          data-testid='office-hire-agent'
        >
          {agents.map((item) => (
            <Select.Option key={item.id} value={backendOf(item) as string}>
              {backendOf(item) === API_BACKEND ? t('team.office.staff.apiAgent') : item.name}
            </Select.Option>
          ))}
        </Select>
        <div className='mt-4px text-12px text-t-secondary'>{t('team.office.staff.draelSoon')}</div>
        {agent && (
          <ModelFields
            agent={agent}
            profile={profile}
            onChange={(patch) => setProfile((previous) => ({ ...previous, ...patch }))}
          />
        )}
        <Label>{t('team.office.panel.role')}</Label>
        <Input
          value={profile.role}
          onChange={(role) => setProfile((previous) => ({ ...previous, role }))}
          maxLength={40}
          placeholder={t('team.office.panel.rolePlaceholder')}
        />
      </div>
    </Modal>
  );
};

export default HireModal;
