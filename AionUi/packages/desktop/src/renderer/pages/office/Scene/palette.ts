/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * How each employee looks. Everyone wears a white dress shirt and a tie in the color of the AI it runs on;
 * hair, glasses, beard and headphones give each one a style of its own.
 */

export const HAIRSTYLES = ['short', 'afro', 'ponytail', 'curly', 'long', 'bun', 'spiky', 'bald'] as const;
export type Hairstyle = (typeof HAIRSTYLES)[number];

export type Appearance = {
  style: Hairstyle;
  hair: string;
  skin: string;
  trousers: string;
  tie: string;
  glasses: boolean;
  beard: boolean;
  headphones: boolean;
};

/** Tie colors by AI. The model says more than the app it runs in, so it is looked at first. */
const TIES: readonly (readonly [RegExp, string])[] = [
  [/claude|opus|sonnet|haiku|fable/, '#e8762d'],
  [/deepseek/, '#3f6df0'],
  [/drael/, '#8b5cf6'],
  [/gpt|codex|\bo\d/, '#12a37f'],
  [/gemini/, '#4aa8ff'],
  [/qwen/, '#c0468c'],
  [/llama|mistral/, '#d9a514'],
];
export const OTHER_TIE = '#c0392b';

export const tieColor = (backend: string, model = ''): string => {
  // An API employee carries "provider::model"; only the model names the AI.
  const chosen = model.split('::').at(-1)?.toLowerCase() ?? '';
  const match = TIES.find(([names]) => names.test(chosen)) ?? TIES.find(([names]) => names.test(backend.toLowerCase()));
  return match?.[1] ?? OTHER_TIE;
};

const HAIR = ['#2a2320', '#5a3a22', '#c9a24d', '#8a3a22', '#17151a', '#8d8d92', '#6b2f4a'] as const;
const SKIN = ['#f0c8a0', '#d9a578', '#a8764e', '#6e4a32', '#f6d5b8'] as const;
const TROUSERS = ['#262a38', '#1f2330', '#33303c', '#2b3a44'] as const;

/** Small stable hash, so the same employee always gets the same look. */
export const hashSeed = (seed: string): number => {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

/**
 * The look of an employee. `place` (its desk number) picks the hairstyle and accessories, so two colleagues
 * never look alike; the colors come from its identity.
 */
export const appearanceFor = (seed: string, tie: string = OTHER_TIE, place = hashSeed(seed) % 8): Appearance => {
  const hash = hashSeed(seed);
  const style = HAIRSTYLES[place % HAIRSTYLES.length];
  return {
    style,
    hair: HAIR[(hash + place) % HAIR.length],
    skin: SKIN[(hash >>> 3) % SKIN.length],
    trousers: TROUSERS[(hash >>> 7) % TROUSERS.length],
    tie,
    glasses: place % 3 === 1,
    beard: place % 4 === 3 || style === 'bald',
    headphones: place % 5 === 2,
  };
};
