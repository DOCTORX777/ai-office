/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  buildOfficeEmployees,
  buildOfficeRooms,
  getDeskKey,
  isOfficeEmployeeAgent,
  resolveDeskState,
  summarizeCards,
  summarizeRooms,
} from '@renderer/pages/office/officeRoster';
import type { OfficeAgentInput, OfficeLiveStatusMap } from '@renderer/pages/office/officeRoster';
import type { TeamAssistant, TTeam } from '@/common/types/team/teamTypes';

const makeAssistant = (overrides: Partial<TeamAssistant> = {}): TeamAssistant => ({
  slot_id: 'slot-1',
  conversation_id: 'conv-1',
  role: 'teammate',
  assistant_backend: 'claude',
  assistant_name: 'Claude',
  status: 'idle',
  context_reset: { supported: true, availability: 'ready' },
  ...overrides,
});

const makeTeam = (overrides: Partial<TTeam> = {}): TTeam => ({
  id: 'team-1',
  user_id: 'user-1',
  name: 'Alpha',
  workspace: 'C:\\work',
  workspace_mode: 'shared',
  leader_assistant_id: 'slot-lead',
  assistants: [],
  created_at: 0,
  updated_at: 0,
  ...overrides,
});

describe('resolveDeskState', () => {
  it('maps backend statuses to desk states', () => {
    expect(resolveDeskState('active', 0)).toBe('working');
    expect(resolveDeskState('idle', 0)).toBe('idle');
    expect(resolveDeskState('pending', 0)).toBe('idle');
    expect(resolveDeskState('dormant', 0)).toBe('sleeping');
    expect(resolveDeskState('completed', 0)).toBe('done');
    expect(resolveDeskState('failed', 0)).toBe('error');
  });

  it('shows waiting when approvals are pending, even while working', () => {
    expect(resolveDeskState('active', 2)).toBe('waiting');
    expect(resolveDeskState('idle', 1)).toBe('waiting');
  });

  it('keeps errors visible over pending approvals', () => {
    expect(resolveDeskState('failed', 3)).toBe('error');
  });
});

describe('buildOfficeRooms', () => {
  it('puts the leader first in each room', () => {
    const team = makeTeam({
      assistants: [
        makeAssistant({ slot_id: 'a', assistant_name: 'Codex', assistant_backend: 'codex' }),
        makeAssistant({ slot_id: 'lead', assistant_name: 'Claude', role: 'leader' }),
      ],
    });

    const [room] = buildOfficeRooms([team], new Map());

    expect(room.desks.map((desk) => desk.name)).toEqual(['Claude', 'Codex']);
  });

  it('skips teams without members', () => {
    expect(buildOfficeRooms([makeTeam({ assistants: [] })], new Map())).toEqual([]);
  });

  it('lets live status override the persisted one', () => {
    const team = makeTeam({ assistants: [makeAssistant({ slot_id: 'a', status: 'idle' })] });
    const live: OfficeLiveStatusMap = new Map([
      [getDeskKey('team-1', 'a'), { status: 'active', last_message: 'reading files' }],
    ]);

    const [room] = buildOfficeRooms([team], live);

    expect(room.desks[0].state).toBe('working');
    expect(room.desks[0].last_message).toBe('reading files');
  });

  it('does not mix up members that share a slot id across teams', () => {
    const teams = [
      makeTeam({ id: 't1', assistants: [makeAssistant({ slot_id: 'same' })] }),
      makeTeam({ id: 't2', assistants: [makeAssistant({ slot_id: 'same' })] }),
    ];
    const live: OfficeLiveStatusMap = new Map([[getDeskKey('t2', 'same'), { status: 'failed' }]]);

    const rooms = buildOfficeRooms(teams, live);

    expect(rooms[0].desks[0].state).toBe('idle');
    expect(rooms[1].desks[0].state).toBe('error');
  });
});

const makeAgent = (overrides: Partial<OfficeAgentInput> = {}): OfficeAgentInput => ({
  id: 'agent-claude',
  name: 'Claude',
  backend: 'claude',
  enabled: true,
  installed: true,
  status: 'online',
  ...overrides,
});

describe('isOfficeEmployeeAgent', () => {
  it('accepts usable agents, including ones not health-checked yet', () => {
    expect(isOfficeEmployeeAgent(makeAgent())).toBe(true);
    expect(isOfficeEmployeeAgent(makeAgent({ status: 'unchecked' }))).toBe(true);
  });

  it('rejects missing, offline, disabled, uninstalled and backend-less agents', () => {
    expect(isOfficeEmployeeAgent(makeAgent({ status: 'missing' }))).toBe(false);
    expect(isOfficeEmployeeAgent(makeAgent({ status: 'offline' }))).toBe(false);
    expect(isOfficeEmployeeAgent(makeAgent({ enabled: false }))).toBe(false);
    expect(isOfficeEmployeeAgent(makeAgent({ installed: false }))).toBe(false);
    expect(isOfficeEmployeeAgent(makeAgent({ backend: undefined }))).toBe(false);
  });
});

describe('buildOfficeEmployees', () => {
  const none = new Set<string>();
  const staff = [
    { id: 'claude', name: 'Claude', backend: 'claude' },
    { id: 'gemini', name: 'Gemini', backend: 'gemini' },
  ];
  // Every conversation belongs to the first employee of its agent.
  const seat = (
    agents: OfficeAgentInput[],
    conversations: { id: string; backend: string; modified_at: number }[],
    generating: Set<string>,
    waiting: Set<string>
  ) => buildOfficeEmployees(staff, agents, conversations, generating, waiting, (_id, backend) => backend);

  it('creates one idle employee per usable agent with no conversations', () => {
    const agents = [
      makeAgent(),
      makeAgent({ id: 'agent-gemini', name: 'Gemini', backend: 'gemini', status: 'missing' }),
    ];

    const employees = seat(agents, [], none, none);

    expect(employees).toHaveLength(1);
    expect(employees[0]).toMatchObject({ name: 'Claude', state: 'idle', active_conversations: 0 });
    expect(employees[0].latest_conversation_id).toBeUndefined();
  });

  it('marks the agent as working while one of its chats is generating', () => {
    const conversations = [
      { id: 'c1', backend: 'claude', modified_at: 1 },
      { id: 'c2', backend: 'claude', modified_at: 2 },
    ];

    const [employee] = seat([makeAgent()], conversations, new Set(['c1']), none);

    expect(employee.state).toBe('working');
    expect(employee.active_conversations).toBe(1);
  });

  it('prefers waiting over working when both happen', () => {
    const conversations = [
      { id: 'c1', backend: 'claude', modified_at: 1 },
      { id: 'c2', backend: 'claude', modified_at: 2 },
    ];

    const [employee] = seat([makeAgent()], conversations, new Set(['c1']), new Set(['c2']));

    expect(employee.state).toBe('waiting');
    expect(employee.active_conversations).toBe(2);
  });

  it('seats two employees of one agent, each with only its own chats', () => {
    const two = [...staff, { id: 'rev', name: 'Revisora', backend: 'claude' }];
    const conversations = [
      { id: 'c1', backend: 'claude', modified_at: 1 },
      { id: 'c2', backend: 'claude', modified_at: 2 },
    ];

    const employees = buildOfficeEmployees(two, [makeAgent()], conversations, new Set(['c2']), none, (id) =>
      id === 'c2' ? 'rev' : 'claude'
    );

    expect(employees.map((employee) => [employee.name, employee.state])).toEqual([
      ['Claude', 'idle'],
      ['Revisora', 'working'],
    ]);
  });

  it('carries on the pinned chat even when a newer one exists', () => {
    const pinned = [{ id: 'claude', name: 'Claude', backend: 'claude', pinned_id: 'old' }];
    const conversations = [
      { id: 'old', backend: 'claude', modified_at: 1 },
      { id: 'new', backend: 'claude', modified_at: 2 },
    ];

    const [employee] = buildOfficeEmployees(pinned, [makeAgent()], conversations, none, none, () => 'claude');

    expect(employee.latest_conversation_id).toBe('old');
  });

  it('ignores activity from other agents and resumes the most recent own chat', () => {
    const conversations = [
      { id: 'old', backend: 'claude', modified_at: 10 },
      { id: 'new', backend: 'claude', modified_at: 20 },
      { id: 'other', backend: 'codex', modified_at: 99 },
    ];

    const [employee] = seat([makeAgent()], conversations, new Set(['other']), none);

    expect(employee.state).toBe('idle');
    expect(employee.latest_conversation_id).toBe('new');
  });
});

describe('summarizeCards', () => {
  it('counts any card-like objects by state', () => {
    expect(summarizeCards([{ state: 'working' }, { state: 'working' }, { state: 'error' }])).toEqual({
      working: 2,
      waiting: 0,
      idle: 0,
      sleeping: 0,
      error: 1,
      done: 0,
    });
  });
});

describe('summarizeRooms', () => {
  it('counts desks by state across rooms', () => {
    const team = makeTeam({
      assistants: [
        makeAssistant({ slot_id: 'a', status: 'active' }),
        makeAssistant({ slot_id: 'b', status: 'active' }),
        makeAssistant({ slot_id: 'c', status: 'failed' }),
        makeAssistant({ slot_id: 'd', status: 'idle', pending_confirmations: 1 }),
      ],
    });

    const summary = summarizeRooms(buildOfficeRooms([team], new Map()));

    expect(summary).toEqual({ working: 2, waiting: 1, idle: 0, sleeping: 0, error: 1, done: 0 });
  });
});
