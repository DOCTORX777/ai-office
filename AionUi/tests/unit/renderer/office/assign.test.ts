import { beforeEach, describe, expect, it, vi } from 'vitest';

const listAssistants = vi.fn();
const createConversation = vi.fn();
const sendMessage = vi.fn();
const ensureRuntime = vi.fn();
const removeConversation = vi.fn();
const setConfigOption = vi.fn();

vi.mock('@/common', () => ({
  ipcBridge: {
    application: { readClaudeHistory: { invoke: async () => [{ role: 'user', content: 'old', created_at: 1 }] } },
    assistants: { list: { invoke: (...args: unknown[]) => listAssistants(...args) } },
    conversation: {
      create: { invoke: (...args: unknown[]) => createConversation(...args) },
      ensureRuntime: { invoke: (...args: unknown[]) => ensureRuntime(...args) },
      remove: { invoke: (...args: unknown[]) => removeConversation(...args) },
    },
    acpConversation: {
      sendMessage: { invoke: (...args: unknown[]) => sendMessage(...args) },
      setConfigOption: { invoke: (...args: unknown[]) => setConfigOption(...args) },
    },
  },
}));
vi.mock('@renderer/utils/emitter', () => ({ emitter: { emit: vi.fn() } }));

import type { Assistant } from '@/common/types/agent/assistantTypes';
import {
  NoAssistantError,
  assignTask,
  importClaudeSession,
  loadAgentModels,
  pickAssistant,
} from '@renderer/pages/office/Employee/assignTask';
import { EMPTY_PROFILE, composeTask, parseProfiles } from '@renderer/pages/office/Employee/employeeProfile';

const assistant = (id: string, patch: Partial<Assistant> = {}): Assistant =>
  ({
    id,
    enabled: true,
    source: 'builtin',
    agent: { type: 'acp', source: 'builtin', acp_backend: 'claude' },
    ...patch,
  }) as Assistant;

const request = { backend: 'claude', message: 'do it', title: 'do it', locale: 'pt-BR', workspace: '' };
const labels = { role: 'Função', personality: 'Personalidade', instructions: 'Instruções' };

const noWait = () => Promise.resolve();

beforeEach(() => {
  vi.clearAllMocks();
  listAssistants.mockResolvedValue([assistant('a1')]);
  createConversation.mockResolvedValue({ id: 'c1' });
  sendMessage.mockResolvedValue({});
});

describe('choosing who runs a task', () => {
  it('prefers a built-in assistant over a customised one', () => {
    expect(pickAssistant([assistant('mine', { source: 'user' }), assistant('plain')], 'claude')?.id).toBe('plain');
  });

  it('finds nothing when the only match is disabled', () => {
    expect(pickAssistant([assistant('a1', { enabled: false })], 'claude')).toBeUndefined();
  });
});

describe('handing a task to an employee', () => {
  it('starts a chat and sends the message to it', async () => {
    await assignTask(request);

    expect(sendMessage).toHaveBeenCalledWith({ input: 'do it', conversation_id: 'c1', files: [] });
  });

  it('never asks for a permission mode, so the agent keeps asking before sensitive actions', async () => {
    await assignTask(request);

    expect(createConversation.mock.calls[0][0].assistant).toEqual({ id: 'a1', locale: 'pt-BR' });
  });

  it('uses the model and reasoning level chosen for the employee', async () => {
    await assignTask({ ...request, model: 'opus', effort: 'high' });

    expect(createConversation.mock.calls[0][0].assistant.conversation_overrides).toEqual({
      model: 'opus',
      thought_level: 'high',
    });
  });

  it('sets the choices on the session before the task is sent', async () => {
    await assignTask({ ...request, model: 'm1', effort: 'low', effortOptionId: 'reasoning_effort' });

    expect(setConfigOption.mock.calls.map(([arg]) => [arg.option_id, arg.value])).toEqual([
      ['model', 'm1'],
      ['reasoning_effort', 'low'],
    ]);
    expect(setConfigOption.mock.invocationCallOrder[1]).toBeLessThan(sendMessage.mock.invocationCallOrder[0]);
  });

  it('does not send the task when the chosen model cannot be set', async () => {
    setConfigOption.mockRejectedValueOnce(new Error('unknown model'));

    await expect(assignTask({ ...request, model: 'nope' })).rejects.toThrow('unknown model');
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('runs in the chosen folder', async () => {
    await assignTask({ ...request, workspace: ' C:\\proj ' });

    expect(createConversation.mock.calls[0][0].extra).toEqual({ workspace: 'C:\\proj', custom_workspace: true });
  });

  it('continues an existing chat without creating another', async () => {
    await assignTask({ ...request, conversationId: 'old' });

    expect(createConversation).not.toHaveBeenCalled();
  });

  it('fails clearly and sends nothing when no assistant serves the agent', async () => {
    listAssistants.mockResolvedValue([]);

    await expect(assignTask(request)).rejects.toBeInstanceOf(NoAssistantError);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('sends nothing when the chat cannot be created', async () => {
    createConversation.mockResolvedValue(undefined);

    await expect(assignTask(request)).rejects.toThrow('not created');
    expect(sendMessage).not.toHaveBeenCalled();
  });
});

describe('bringing a chat from Claude Code', () => {
  const session = { id: 's1', cwd: 'C:\\\\p', title: 'My chat', updated_at: 1 };

  it('creates the chat with its history, in the folder where it ran, sending nothing', async () => {
    await importClaudeSession(session, 'pt-BR');

    expect(createConversation.mock.calls[0][0].extra).toEqual({
      workspace: 'C:\\\\p',
      custom_workspace: true,
      resume_session_id: 's1',
      imported_history: [{ role: 'user', content: 'old', created_at: 1 }],
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });
});

describe('asking an agent for its models', () => {
  it('opens a session without sending anything and removes the throwaway chat', async () => {
    const found = await loadAgentModels('claude', 'pt-BR', async () => true, noWait);

    expect([found, sendMessage.mock.calls.length]).toEqual([true, 0]);
    expect(removeConversation).toHaveBeenCalledWith({ id: 'c1' });
  });

  it('reports that nothing came when the agent never lists models', async () => {
    await expect(loadAgentModels('claude', 'pt-BR', async () => false, noWait)).resolves.toBe(false);
  });

  it('still removes the chat when the session cannot start', async () => {
    ensureRuntime.mockRejectedValueOnce(new Error('not signed in'));

    await expect(loadAgentModels('claude', 'pt-BR', async () => true, noWait)).rejects.toThrow('not signed in');
    expect(removeConversation).toHaveBeenCalledWith({ id: 'c1' });
  });
});

describe('employee functions and instructions', () => {
  it('leaves the task as typed when the employee has none', () => {
    expect(composeTask('  fix the bug ', EMPTY_PROFILE, labels)).toBe('fix the bug');
  });

  it('puts the task first and the function after it', () => {
    const message = composeTask('fix', { ...EMPTY_PROFILE, role: 'Tester' }, labels);

    expect(message).toBe('fix\n\n---\nFunção: Tester');
  });

  it('reads stored profiles and fills missing fields', () => {
    expect(parseProfiles('{"claude":{"role":"Dev","instructions":5}}')).toEqual({
      claude: {
        approvals: 'important',
        role: 'Dev',
        personality: '',
        instructions: '',
        workspace: '',
        model: '',
        effort: '',
      },
    });
  });

  it.each([null, 'not json', '[1]', '"text"'])('ignores unusable stored data: %s', (raw) => {
    expect(parseProfiles(raw)).toEqual({});
  });
});
