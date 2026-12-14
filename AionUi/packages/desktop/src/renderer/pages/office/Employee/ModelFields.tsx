/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Button, Message, Select } from '@arco-design/web-react';
import { refreshManagedAgentCatalogAndAssistants } from '@renderer/hooks/agent/useManagedAgents';
import {
  buildAgentRuntimeModelInfo,
  buildAgentRuntimeThoughtLevelOption,
} from '@renderer/utils/model/agentRuntimeCatalog';
import type { ManagedAgent } from '@renderer/utils/model/agentTypes';
import { API_BACKEND, encodeApiModel, resolveApiModel } from './apiModels';
import { loadAgentModels } from './assignTask';
import { useProvidersQuery } from '@renderer/hooks/agent/useModelProviderList';
import { getAvailableModels } from '@renderer/pages/guid/utils/modelUtils';
import { backendOf } from '../officeRoster';
import type { EmployeeProfile } from './employeeProfile';

type Props = {
  agent: ManagedAgent | undefined;
  profile: EmployeeProfile;
  onChange: (patch: Partial<EmployeeProfile>) => void;
};

/**
 * Which model and how much reasoning this employee uses. The choices are the ones the agent itself
 * reports; empty means "do not override", so the agent uses what is configured in its own tool.
 */
const CliModelFields: React.FC<Props> = ({ agent, profile, onChange }) => {
  const { t, i18n } = useTranslation();
  const [loading, setLoading] = useState(false);
  const models = buildAgentRuntimeModelInfo(agent)?.available_models ?? [];
  const effort = buildAgentRuntimeThoughtLevelOption(agent);

  // Asking the agent for its catalog opens a short session with it; no task is sent.
  const loadModels = async (): Promise<void> => {
    if (!agent?.backend) return;
    setLoading(true);
    try {
      const found = await loadAgentModels(agent.backend, i18n.language, async () => {
        const catalog = await refreshManagedAgentCatalogAndAssistants();
        const current = catalog?.find((entry) => entry.id === agent.id);
        return (buildAgentRuntimeModelInfo(current)?.available_models.length ?? 0) > 0;
      });
      if (!found) Message.warning(t('team.office.panel.loadModelsFailed'));
    } catch (error) {
      console.error('[office] failed to load the models of an agent:', error);
      Message.error(t('team.office.panel.loadModelsFailed'));
    } finally {
      setLoading(false);
    }
  };

  const fallback = t('team.office.panel.defaultModel');

  return (
    <div data-testid='office-model-fields'>
      <div className='mt-12px mb-4px text-13px font-[500] text-t-secondary'>{t('team.office.panel.model')}</div>
      <div className='flex gap-8px'>
        <Select
          className='flex-1 min-w-0'
          value={profile.model}
          onChange={(model: string) => onChange({ model })}
          data-testid='office-model-select'
        >
          <Select.Option value=''>{fallback}</Select.Option>
          {models.map((model) => (
            <Select.Option key={model.id} value={model.id}>
              {model.label}
            </Select.Option>
          ))}
        </Select>
        <Button loading={loading} disabled={!agent} onClick={loadModels} data-testid='office-load-models'>
          {t('team.office.panel.loadModels')}
        </Button>
      </div>
      {effort && effort.options.length > 0 && (
        <>
          <div className='mt-12px mb-4px text-13px font-[500] text-t-secondary'>{t('team.office.panel.effort')}</div>
          <Select className='w-full' value={profile.effort} onChange={(value: string) => onChange({ effort: value })}>
            <Select.Option value=''>{fallback}</Select.Option>
            {effort.options.map((option) => (
              <Select.Option key={option.value} value={option.value}>
                {option.label}
              </Select.Option>
            ))}
          </Select>
        </>
      )}
      <div className='mt-4px text-12px text-t-secondary'>{t('team.office.panel.modelHint')}</div>
    </div>
  );
};

/** Models of the providers registered with an API key in the app's model settings. */
const ApiModelFields: React.FC<Props> = ({ profile, onChange }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data } = useProvidersQuery();
  const providers = (data ?? []).filter((provider) => getAvailableModels(provider).length > 0);

  return (
    <div data-testid='office-model-fields'>
      <div className='mt-12px mb-4px text-13px font-[500] text-t-secondary'>{t('team.office.panel.model')}</div>
      <Select
        className='w-full'
        showSearch
        value={resolveApiModel(providers, profile.model) ? profile.model : undefined}
        placeholder={t('team.office.staff.pickApiModel')}
        notFoundContent={t('team.office.staff.noProviders')}
        onChange={(model: string) => onChange({ model })}
        data-testid='office-api-model-select'
      >
        {providers.map((provider) => (
          <Select.OptGroup key={provider.id} label={provider.name}>
            {getAvailableModels(provider).map((model) => (
              <Select.Option key={encodeApiModel(provider.id, model)} value={encodeApiModel(provider.id, model)}>
                {model}
              </Select.Option>
            ))}
          </Select.OptGroup>
        ))}
      </Select>
      <Button size='small' className='mt-8px' onClick={() => void navigate('/settings/model')}>
        {t('team.office.staff.configureApis')}
      </Button>
      <div className='mt-4px text-12px text-t-secondary'>{t('team.office.staff.apiHint')}</div>
    </div>
  );
};

const ModelFields: React.FC<Props> = (props) =>
  props.agent && backendOf(props.agent) === API_BACKEND ? <ApiModelFields {...props} /> : <CliModelFields {...props} />;

export default ModelFields;
