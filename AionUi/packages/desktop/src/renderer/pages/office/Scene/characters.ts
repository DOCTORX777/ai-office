/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * The people of the office as pixel art: hand-written sprites of 16 columns, drawn with an outline, in three
 * directions (the fourth is mirrored) with a walking cycle. (x, y) is the point between their feet.
 */

import type { Facing } from './officeMap';
import type { Appearance } from './palette';
import { HAIR_BLOCKS } from './hair';
import type { Block, HairView } from './hair';
import type { Pose } from './actors';

/** Size of one art pixel in map pixels. */
export const PIXEL = 3;
export const CHARACTER_HEIGHT = 24 * PIXEL;

const OUTLINE = '#141016';
const TROUSERS_LIGHT = 'rgba(255, 255, 255, 0.14)';
const SHOE = '#17131a';
const PAPER = '#f4efe4';
const PAPER_LINE = '#a89f8d';

/** The head without hair: S skin, E eye, s neck shade. Hair is added per style. W collar, C shirt, c shade. */
const HEAD_FRONT = [
  '....SSSSSSS.....',
  '..SSSSSSSSSSS...',
  '.SSSSSSSSSSSSS..',
  '.SSSSSSSSSSSSS..',
  '.SSSSSSSSSSSSS..',
  '.sSSEESSSEESSs..',
  '.sSSEESSSEESSs..',
  '..SSSSSSSSSSS...',
  '..sSSSsssSSSs...',
  '...sSSSSSSSs....',
];
const HEAD_BACK = [
  '....SSSSSSS.....',
  '..SSSSSSSSSSS...',
  '.SSSSSSSSSSSSS..',
  '.SSSSSSSSSSSSS..',
  '.SSSSSSSSSSSSS..',
  '.sSSSSSSSSSSSs..',
  '.sSSSSSSSSSSSs..',
  '..SSSSSSSSSSS...',
  '..sSSSSSSSSSs...',
  '...sSSSSSSSs....',
];
const HEAD_SIDE = [
  '.....SSSSSSS....',
  '...SSSSSSSSSS...',
  '..SSSSSSSSSSSS..',
  '..SSSSSSSSSSSS..',
  '..SSSSSSSSSSSS..',
  '..SEESSSSSSSSS..',
  '..SEESSSSsSSSs..',
  '..SSSSSSSsSSs...',
  '...sSSSSSsss....',
  '....sSSSSs......',
];
const TORSO_FRONT = [
  '....cWWWWWc.....',
  '..CCCcWWWcCCC...',
  '.CCCCCcWcCCCCC..',
  '.CCcCCCcCCCcCC..',
  '.CCcCCCcCCCcCC..',
  '.SScCCCCCCCcSS..',
  '.sSccccccccSs...',
  '...ccccccccc....',
];
const TORSO_BACK = [
  '....cccccccc....',
  '..CCCCCCCCCCC...',
  '.CCCCCCCCCCCCC..',
  '.CCcCCCCCCCcCC..',
  '.CCcCCCCCCCcCC..',
  '.SScCCCCCCCcSS..',
  '.sSccccccccSs...',
  '...ccccccccc....',
];
const TORSO_SIDE = [
  '.....cccc.......',
  '....CCCCCC......',
  '...CCcCCCCC.....',
  '...CCcCCCCC.....',
  '...CCccCCCC.....',
  '....SScCCCC.....',
  '....cSSccc......',
  '....cccccc......',
];

export type Frame = 0 | 1 | 2 | 3;

type Paint = (x: number, y: number, width: number, height: number, color: string) => void;

const paintRows = (paint: Paint, rows: readonly string[], top: number, colors: Record<string, string>): void => {
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const key = row[x];
      let end = x + 1;
      while (row[end] === key) end += 1;
      if (key !== '.') paint(x, top + y, end - x, 1, colors[key]);
      x = end;
    }
  });
};

/** The dark line around the figure: the same shapes, one art pixel out in each direction. */
const outline = (paint: Paint, rows: readonly string[], top: number): void => {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === '.') continue;
      paint(x - 1, top + y, 3, 1, OUTLINE);
      paint(x, top + y - 1, 1, 3, OUTLINE);
    }
  });
};

const legs = (paint: Paint, facing: Facing, step: Frame, trousers: string): void => {
  if (facing === 'left' || facing === 'right') {
    const spread = step === 1 ? 2 : step === 3 ? -2 : 0;
    paint(4 - spread, 18, 4, 5, OUTLINE);
    paint(7 + spread, 18, 4, 5, OUTLINE);
    paint(5 - spread, 18, 2, 4, trousers);
    paint(8 + spread, 18, 2, 4, trousers);
    paint(4 - spread, 22, 3, 2, SHOE);
    paint(7 + spread, 22, 3, 2, SHOE);
    return;
  }
  const lift = (side: number): number => ((step === 1 && side === 0) || (step === 3 && side === 1) ? 1 : 0);
  [3, 8].forEach((x, side) => {
    const up = lift(side);
    paint(x - 1, 18, 6, 6 - up, OUTLINE);
    paint(x, 18, 4, 4 - up, trousers);
    paint(x, 18, 1, 4 - up, TROUSERS_LIGHT);
    paint(x, 22 - up, 4, 2, SHOE);
  });
};

export type CharacterOptions = {
  facing: Facing;
  pose: Pose;
  /** Legs are behind the furniture or folded on the chair. */
  seated: boolean;
  /** Animation tick. */
  tick: number;
};

const SHIRT = '#eef0ec';
const SHIRT_SHADE = '#c6ccd8';
const FRAME = '#1c1c24';

/** Hair over the head: the dark line of every block first, so blocks of one style merge without seams. */
const drawHair = (paint: Paint, blocks: readonly Block[], top: number, color: string): void => {
  blocks.forEach(([x, y, width, height]) => {
    paint(x - 1, top + y, width + 2, height, OUTLINE);
    paint(x, top + y - 1, width, height + 2, OUTLINE);
  });
  blocks.forEach(([x, y, width, height]) => {
    paint(x, top + y, width, height, color);
    // A light strand gives the hair some volume.
    if (width > 4) paint(x + 2, top + y, 3, 1, 'rgba(255, 255, 255, 0.18)');
  });
};

export const drawCharacter = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  look: Appearance,
  { facing, pose, seated, tick }: CharacterOptions
): void => {
  const step = (pose === 'walk' ? tick % 4 : 0) as Frame;
  // A bounce while walking, a slow breath the rest of the time.
  const bob = pose === 'walk' ? (step % 2 === 1 ? -1 : 0) : tick % 18 < 4 ? -1 : 0;
  const mirrored = facing === 'right';
  const left = Math.round(x) - 7 * PIXEL;
  const top = Math.round(y) - CHARACTER_HEIGHT + (seated ? 4 * PIXEL : 0);
  const paint: Paint = (px, py, width, height, color) => {
    ctx.fillStyle = color;
    const column = mirrored ? 15 - px - width : px;
    ctx.fillRect(left + column * PIXEL, top + py * PIXEL, width * PIXEL, height * PIXEL);
  };

  if (!seated) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.fillRect(left + 2 * PIXEL, Math.round(y) - PIXEL, 11 * PIXEL, 2 * PIXEL);
    legs(paint, facing, step, look.trousers);
  }

  const view: HairView = facing === 'left' || facing === 'right' ? 'side' : facing === 'up' ? 'back' : 'front';
  const side = view === 'side';
  const head = side ? HEAD_SIDE : view === 'back' ? HEAD_BACK : HEAD_FRONT;
  const torso = side ? TORSO_SIDE : view === 'back' ? TORSO_BACK : TORSO_FRONT;
  const headTop = 1 + bob + (pose === 'slump' ? 3 : 0);
  const torsoTop = 11 + bob + (pose === 'slump' ? 1 : 0);
  const colors = { S: look.skin, s: look.skin, C: SHIRT, c: SHIRT_SHADE, E: OUTLINE, W: SHIRT };

  // Sitting and facing us, or sideways, the lap and the feet show; from behind the chair hides them.
  if (seated && view === 'front') {
    [3, 8].forEach((column) => {
      paint(column - 1, 18, 6, 5, OUTLINE);
      paint(column, 18, 4, 3, look.trousers);
      paint(column, 21, 4, 2, SHOE);
    });
  } else if (seated && view === 'side') {
    paint(-1, 16, 9, 5, OUTLINE);
    paint(0, 17, 7, 3, look.trousers);
    paint(0, 20, 3, 2, look.trousers);
    paint(-1, 22, 4, 2, SHOE);
  }

  outline(paint, torso, torsoTop);
  paintRows(paint, torso, torsoTop, colors);

  // The tie: knot and blade from the front, its band over the collar from behind.
  if (view === 'front') {
    paint(6, torsoTop, 3, 2, look.tie);
    paint(7, torsoTop + 2, 1, 1, look.tie);
    paint(6, torsoTop + 3, 3, 3, look.tie);
    paint(7, torsoTop + 6, 1, 1, look.tie);
  } else if (view === 'back') {
    paint(4, torsoTop, 7, 1, look.tie);
    paint(5, torsoTop + 1, 5, 1, SHIRT_SHADE);
  } else {
    paint(3, torsoTop + 1, 2, 5, look.tie);
  }

  outline(paint, head, headTop);
  paintRows(paint, head, headTop, colors);
  // A shaded jaw gives the face some volume.
  if (view !== 'back') paint(side ? 4 : 3, headTop + 8, side ? 5 : 3, 1, 'rgba(0, 0, 0, 0.16)');
  if (look.beard && view !== 'back') {
    paint(side ? 2 : 4, headTop + 8, side ? 5 : 7, 2, look.hair);
    paint(side ? 2 : 5, headTop + 7, side ? 3 : 5, 1, look.hair);
  }
  drawHair(paint, HAIR_BLOCKS[look.style][view], headTop, look.hair);

  if (look.glasses && view !== 'back') {
    const lenses = side ? [2] : [3, 8];
    lenses.forEach((column) => {
      paint(column, headTop + 4, 4, 1, FRAME);
      paint(column, headTop + 7, 4, 1, FRAME);
      paint(column, headTop + 5, 1, 2, FRAME);
      paint(column + 3, headTop + 5, 1, 2, FRAME);
    });
    paint(side ? 6 : 7, headTop + 5, side ? 5 : 1, 1, FRAME);
  }
  if (look.headphones) {
    const cups = side ? [9] : [0, 13];
    paint(2, headTop - 2, 11, 1, FRAME);
    cups.forEach((column) => {
      paint(column, headTop + 3, 3, 5, FRAME);
      paint(column + 1, headTop + 4, 1, 3, look.tie);
    });
  }

  if (pose === 'type') {
    // Hands hammering the keys, one up while the other is down.
    const reach = tick % 2;
    paint(0, torsoTop + 3 - reach, 3, 4, SHIRT_SHADE);
    paint(12, torsoTop + 2 + reach, 3, 4, SHIRT_SHADE);
    paint(0, torsoTop + 1 - reach, 3, 2, look.skin);
    paint(12, torsoTop + reach, 3, 2, look.skin);
  } else if (pose === 'raise') {
    const wave = tick % 4 < 2 ? 0 : 1;
    paint(13, torsoTop - 8 + wave, 3, 10, OUTLINE);
    paint(14, torsoTop - 6 + wave, 2, 8, SHIRT);
    paint(14, torsoTop - 9 + wave, 2, 3, look.skin);
  } else if (pose === 'paper') {
    paint(3, torsoTop + 2, 9, 8, OUTLINE);
    paint(4, torsoTop + 3, 7, 6, PAPER);
    paint(5, torsoTop + 4, 5, 1, PAPER_LINE);
    paint(5, torsoTop + 6, 5, 1, PAPER_LINE);
    paint(2, torsoTop + 4, 2, 2, look.skin);
    paint(11, torsoTop + 4, 2, 2, look.skin);
  } else if (pose === 'drink') {
    // The cup goes up to the mouth and down again.
    const up = tick % 24 < 8;
    const hand = up ? torsoTop - 3 : torsoTop + 3;
    const column = side ? 0 : 10;
    paint(column, hand - 1, 5, 6, OUTLINE);
    paint(column + 1, hand, 3, 4, PAPER);
    paint(column + 1, hand, 3, 1, '#7a4a2a');
    paint(column + 1, hand + 3, 3, 2, look.skin);
  } else if (pose === 'snack') {
    const up = tick % 16 < 6;
    const hand = up ? torsoTop - 2 : torsoTop + 3;
    const column = side ? 0 : 3;
    paint(column, hand - 1, 7, 5, OUTLINE);
    paint(column + 1, hand, 5, 1, '#e8b45a');
    paint(column + 1, hand + 1, 5, 1, '#6aa84f');
    paint(column + 1, hand + 2, 5, 1, '#e8b45a');
    paint(column + 1, hand + 3, 2, 2, look.skin);
  } else if (pose === 'read') {
    // An open book; a page turns now and then.
    paint(1, torsoTop + 2, 13, 7, OUTLINE);
    paint(2, torsoTop + 3, 5, 5, PAPER);
    paint(8, torsoTop + 3, 5, 5, PAPER);
    paint(7, torsoTop + 3, 1, 5, '#8a3a22');
    [4, 6].forEach((row) => {
      paint(3, torsoTop + row, 3, 1, PAPER_LINE);
      paint(9, torsoTop + row, 3, 1, PAPER_LINE);
    });
    if (tick % 40 < 3) paint(8, torsoTop + 1, 3, 3, PAPER);
    paint(1, torsoTop + 7, 2, 2, look.skin);
    paint(12, torsoTop + 7, 2, 2, look.skin);
  } else if (pose === 'reach') {
    // Both hands busy on what is in front.
    const move = tick % 6 < 3 ? 0 : 1;
    if (side) {
      paint(-2, torsoTop + 2 + move, 6, 3, OUTLINE);
      paint(-1, torsoTop + 3 + move, 4, 1, SHIRT_SHADE);
      paint(-3, torsoTop + 2 + move, 2, 3, look.skin);
    } else {
      paint(0, torsoTop + move, 3, 4, SHIRT_SHADE);
      paint(12, torsoTop + 1 - move, 3, 4, SHIRT_SHADE);
      paint(0, torsoTop - 2 + move, 3, 2, look.skin);
      paint(12, torsoTop - 1 - move, 3, 2, look.skin);
    }
  } else if (pose === 'play') {
    // The paddle arm, stretched towards the table; it swings.
    const swing = tick % 4 < 2 ? 0 : 2;
    paint(-3, torsoTop + 2 - swing, 5, 3, OUTLINE);
    paint(-2, torsoTop + 3 - swing, 4, 1, look.skin);
    paint(-6, torsoTop - swing, 4, 6, OUTLINE);
    paint(-5, torsoTop + 1 - swing, 2, 4, '#c6423c');
  }
};
