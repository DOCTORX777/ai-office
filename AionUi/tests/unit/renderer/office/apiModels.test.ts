import { describe, expect, it } from 'vitest';

import type { IProvider } from '@/common/config/storage';
import { encodeApiModel, modelLabel, resolveApiModel } from '@renderer/pages/office/Employee/apiModels';
import { backendOf, isOfficeEmployeeAgent } from '@renderer/pages/office/officeRoster';

const provider = {
  id: 'p1',
  platform: 'custom',
  name: 'DeepSeek',
  base_url: 'https://example.test/v1',
  api_key: 'k',
  models: ['deepseek-chat', 'off'],
  model_enabled: { off: false },
} as IProvider;

describe('a model reached by API key', () => {
  it('resolves to the provider with the chosen model', () => {
    const resolved = resolveApiModel([provider], encodeApiModel('p1', 'deepseek-chat'));

    expect([resolved?.id, resolved?.use_model]).toEqual(['p1', 'deepseek-chat']);
  });

  it.each(['', 'deepseek-chat', 'gone::deepseek-chat', 'p1::unknown', 'p1::off'])('gives nothing for %s', (value) => {
    expect(resolveApiModel([provider], value)).toBeUndefined();
  });

  it('shows only the model name', () => {
    expect([modelLabel('p1::deepseek-chat'), modelLabel('opus')]).toEqual(['deepseek-chat', 'opus']);
  });
});

describe('the built-in agent as an employee', () => {
  const builtin = { id: 'a', name: 'Aion CLI', agent_type: 'aionrs', enabled: true, installed: true } as const;

  it('can be hired although the catalog gives it no backend', () => {
    expect(isOfficeEmployeeAgent({ ...builtin, status: 'online' })).toBe(true);
  });

  it('is not usable when turned off', () => {
    expect([backendOf(builtin), isOfficeEmployeeAgent({ ...builtin, status: 'online', enabled: false })]).toEqual([
      'aionrs',
      false,
    ]);
  });
});
