/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * A meeting the boss calls: each participant gives an opinion, reads the others' and answers once, and one of
 * them closes with the decision in a single sentence. Only the boss starts one.
 */

export type Participant = { id: string; name: string };

export type Contribution = { who: string; text: string };

export type MeetingWords = {
  /** First round: the subject, and to only discuss. */
  opinion: (topic: string) => string;
  /** Second round: what the colleagues said. */
  react: (colleagues: string) => string;
  /** Closing: the whole discussion, to be put in one sentence. */
  decide: (discussion: string) => string;
};

export type MeetingResult = { decision: string; transcript: Contribution[] };

/** Sends a message to a participant's chat of this meeting and returns the answer. */
export type Ask = (participant: Participant, message: string) => Promise<string>;

const quote = (contributions: readonly Contribution[]): string =>
  contributions.map((item) => `${item.who}: ${item.text}`).join('\n\n');

/** The first non-empty line, without markdown marks: the decision has to fit in one sentence. */
export const oneSentence = (answer: string, max = 220): string => {
  const line = answer
    .split('\n')
    .map((item) => item.replace(/^[\s>*#-]+|\*\*/g, '').trim())
    .find(Boolean);
  const sentence = /^.*?[.!?](?=\s|$)/.exec(line ?? '')?.[0] ?? line ?? '';
  return sentence.length > max ? `${sentence.slice(0, max)}…` : sentence;
};

export const runMeeting = async (
  topic: string,
  participants: readonly Participant[],
  words: MeetingWords,
  ask: Ask,
  onSaid: (contribution: Contribution) => void = () => undefined
): Promise<MeetingResult> => {
  if (participants.length < 2) throw new Error('a meeting needs at least two participants');
  const transcript: Contribution[] = [];
  const say = (participant: Participant, text: string): Contribution => {
    const contribution = { who: participant.name, text: text.trim() };
    transcript.push(contribution);
    onSaid(contribution);
    return contribution;
  };

  // Opinions are given at the same time, before anyone has read the others.
  const opinions = await Promise.all(
    participants.map(async (participant) => ({ participant, answer: await ask(participant, words.opinion(topic)) }))
  );
  const first = opinions.map(({ participant, answer }) => say(participant, answer));

  const replies = await Promise.all(
    participants.map(async (participant) => ({
      participant,
      answer: await ask(participant, words.react(quote(first.filter((item) => item.who !== participant.name)))),
    }))
  );
  replies.forEach(({ participant, answer }) => say(participant, answer));

  const closing = await ask(participants[0], words.decide(quote(transcript)));
  return { decision: oneSentence(closing), transcript };
};

/** A line by which an agent asks the boss to call a meeting. */
const REQUEST = /^\s*(?:REUNI[ÃA]O|MEETING)\s*:\s*(.{3,200})$/im;

export const meetingRequest = (result: string): string | undefined => REQUEST.exec(result)?.[1].trim();
