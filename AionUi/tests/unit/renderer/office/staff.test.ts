import { describe, expect, it } from 'vitest';

import {
  EMPTY_STAFF,
  dismiss,
  hire,
  linkConversation,
  briefingOf,
  markBriefed,
  ownerOf,
  parseStaff,
  seedStaff,
  updateMember,
} from '@renderer/pages/office/Employee/staff';
import { EMPTY_PROFILE } from '@renderer/pages/office/Employee/employeeProfile';

const agents = [
  { name: 'Claude Code', backend: 'claude' },
  { name: 'Codex CLI', backend: 'codex' },
];
const seeded = seedStaff(EMPTY_STAFF, agents);
const withTwo = hire(seeded, { id: 'rev', name: 'Revisora', backend: 'claude', profile: EMPTY_PROFILE });

describe('who works in the office', () => {
  it('starts with one employee per agent, keeping settings saved earlier', () => {
    const staff = seedStaff(EMPTY_STAFF, agents, { claude: { ...EMPTY_PROFILE, role: 'Dev' } });

    expect(staff.members.map((member) => [member.id, member.profile.role])).toEqual([
      ['claude', 'Dev'],
      ['codex', ''],
    ]);
  });

  it('does not bring back an employee that was removed', () => {
    expect(seedStaff(dismiss(seeded, 'codex'), agents).members.map((member) => member.id)).toEqual(['claude']);
  });

  it('allows several employees on the same agent', () => {
    expect(withTwo.members.filter((member) => member.backend === 'claude')).toHaveLength(2);
  });

  it('renames an employee without touching the others', () => {
    const staff = updateMember(seeded, 'claude', { name: 'Ana' });

    expect(staff.members.map((member) => member.name)).toEqual(['Ana', 'Codex CLI']);
  });
});

describe('whose conversation it is', () => {
  it('belongs to the employee it was linked to', () => {
    expect(ownerOf(linkConversation(withTwo, 'rev', 'c1', false).members, 'c1', 'claude')).toBe('rev');
  });

  it('counts for the first employee of the agent when nobody claimed it', () => {
    expect(ownerOf(withTwo.members, 'loose', 'claude')).toBe('claude');
  });

  it('falls back to the agent itself when no employee uses it', () => {
    expect(ownerOf(withTwo.members, 'c9', 'gemini')).toBe('gemini');
  });

  it('moves a conversation, and its pin, from one employee to another', () => {
    const first = linkConversation(withTwo, 'claude', 'c1', true);
    const moved = linkConversation(first, 'rev', 'c1', true);

    expect(moved.members.map((member) => member.pinned_id)).toEqual([undefined, undefined, 'c1']);
  });
});

describe('stored staff', () => {
  it('reads back what was saved', () => {
    expect(parseStaff(JSON.stringify(withTwo)).members).toHaveLength(3);
  });

  it('drops broken entries and repairs missing fields', () => {
    const staff = parseStaff('{"members":[{"id":"a","name":"A","backend":"claude"},{"id":7}],"seeded":[1,"x"]}');

    expect([staff.members[0].profile, staff.members.length, staff.seeded]).toEqual([EMPTY_PROFILE, 1, ['x']]);
  });

  it.each([null, 'nope', '{"members":5}'])('starts empty from unusable data: %s', (raw) => {
    expect(parseStaff(raw).members).toEqual([]);
  });
});

describe('function and instructions of a carried-on chat', () => {
  const profile = { ...EMPTY_PROFILE, role: 'Suporte', instructions: 'Never send without asking.' };

  it('change version when the instructions change', () => {
    expect(briefingOf(profile)).not.toBe(briefingOf({ ...profile, instructions: 'Other rules.' }));
  });

  it('have nothing to send when empty', () => {
    expect(briefingOf(EMPTY_PROFILE)).toBe('');
  });

  it('are remembered per chat, also after saving and reading back', () => {
    const staff = markBriefed(seeded, 'claude', 'c1', briefingOf(profile));

    expect(parseStaff(JSON.stringify(staff)).members[0].briefed).toEqual({ c1: briefingOf(profile) });
  });
});

describe('a desk of its own', () => {
  it('gives each new employee the first free one', () => {
    expect(withTwo.members.map((member) => member.desk)).toEqual([0, 1, 2]);
  });

  it('keeps the others where they are when somebody leaves, and reuses the empty one', () => {
    const staff = hire(dismiss(withTwo, 'claude'), { id: 'n', name: 'N', backend: 'codex', profile: EMPTY_PROFILE });

    expect(staff.members.map((member) => [member.id, member.desk])).toEqual([
      ['codex', 1],
      ['rev', 2],
      ['n', 0],
    ]);
  });

  it('seats staff saved before desks existed', () => {
    const old = '{"members":[{"id":"a","name":"A","backend":"claude"},{"id":"b","name":"B","backend":"codex"}]}';

    expect(parseStaff(old).members.map((member) => member.desk)).toEqual([0, 1]);
  });
});
