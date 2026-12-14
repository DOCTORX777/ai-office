import { describe, expect, it, vi } from 'vitest';

vi.mock('@renderer/pages/office/Employee/officeFile', () => ({
  loadOfficeFile: async () => '',
  saveOfficeFile: vi.fn(),
}));

import { meetingRequest, oneSentence, runMeeting } from '@renderer/pages/office/Boss/meeting';
import type { Ask, MeetingWords } from '@renderer/pages/office/Boss/meeting';
import { parseMeetings } from '@renderer/pages/office/Boss/meetingStore';
import { isSales } from '@renderer/pages/office/officeRoster';

const words: MeetingWords = {
  opinion: (topic) => `opinion on ${topic}`,
  react: (colleagues) => `react to ${colleagues}`,
  decide: (discussion) => `decide ${discussion}`,
};
const people = [
  { id: 'a', name: 'Ana' },
  { id: 'b', name: 'Bia' },
];

const scripted: Ask = async (who, message) => {
  if (message.startsWith('decide')) return '**We ship on Friday.** And more talk.';
  return `${who.name} ${message.startsWith('react') ? 'agrees' : 'proposes'}`;
};

describe('a meeting', () => {
  it('ends with the decision in one sentence', async () => {
    const result = await runMeeting('release', people, words, scripted);

    expect(result.decision).toBe('We ship on Friday.');
  });

  it('records each opinion and then each answer', async () => {
    const result = await runMeeting('release', people, words, scripted);

    expect(result.transcript.map((item) => item.text)).toEqual([
      'Ana proposes',
      'Bia proposes',
      'Ana agrees',
      'Bia agrees',
    ]);
  });

  it('shows each one only the colleagues, after everyone has spoken', async () => {
    const ask = vi.fn(scripted);

    await runMeeting('release', people, words, ask);

    expect(ask.mock.calls[2][1]).toBe('react to Bia: Bia proposes');
  });

  it('needs at least two people', async () => {
    await expect(runMeeting('x', [people[0]], words, scripted)).rejects.toThrow('two participants');
  });

  it('fails when somebody does not answer', async () => {
    const silent: Ask = async () => Promise.reject(new Error('no answer'));

    await expect(runMeeting('x', people, words, silent)).rejects.toThrow('no answer');
  });

  it('cuts a very long decision', () => {
    expect(oneSentence('a'.repeat(300), 20)).toBe(`${'a'.repeat(20)}…`);
  });
});

describe('an agent asking for a meeting', () => {
  it.each(['Done.\nREUNIÃO: prazo do projeto', 'MEETING: prazo do projeto'])('is read from %s', (result) => {
    expect(meetingRequest(result)).toBe('prazo do projeto');
  });

  it('is not guessed from ordinary talk', () => {
    expect(meetingRequest('We had a meeting: it went well')).toBeUndefined();
  });
});

describe('stored meetings', () => {
  it('counts a meeting left running by a closed app as failed', () => {
    expect(parseMeetings('[{"id":"m","topic":"t","status":"running"}]')[0].status).toBe('failed');
  });

  it('ignores unusable data', () => {
    expect(parseMeetings('nope')).toEqual([]);
  });
});
