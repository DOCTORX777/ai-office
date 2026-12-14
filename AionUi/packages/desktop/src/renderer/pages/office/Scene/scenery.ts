/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/** What moves or glows on top of the scenery picture: screens, lamps, server lights and the ping-pong ball. */

import type { OfficeDeskState } from '../officeRoster';
import { DESK_SCREENS, PING_TABLE } from './officeMap';
import type { Activity, Point, Rect } from './officeMap';

const fill = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, color: string) => {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width, height);
};

const CODE_COLORS = ['#6df08a', '#7fc4ff', '#e0b2ff', '#f4efe4', '#f5d84f'];
const STATUS_GLOW: Partial<Record<OfficeDeskState, string>> = {
  working: '109, 240, 138',
  waiting: '255, 178, 61',
  error: '255, 90, 82',
};

/** A screen in use: code scrolling while working, a warning while waiting, a cross after a failure. */
export const drawScreen = (ctx: CanvasRenderingContext2D, screen: Rect, state: OfficeDeskState, tick: number): void => {
  const color = STATUS_GLOW[state];
  if (!color) return;
  const { x, y, width, height } = screen;
  fill(ctx, x - 8, y - 6, width + 16, height + 12, `rgba(${color}, 0.14)`);
  fill(ctx, x, y, width, height, '#0d1520');

  if (state === 'working') {
    const scroll = Math.floor(tick / 5);
    const rows = Math.floor((height - 4) / 5);
    for (let row = 0; row < rows; row += 1) {
      const line = scroll + row;
      const indent = (line % 3) * 4;
      const full = 12 + ((line * 13) % Math.max(8, width - 24));
      const length = row === rows - 1 ? Math.min(full, ((tick % 5) + 1) * 8) : full;
      fill(ctx, x + 3 + indent, y + 3 + row * 5, Math.min(length, width - 6 - indent), 2, CODE_COLORS[line % 5]);
    }
    if (tick % 2 === 0) fill(ctx, x + width - 8, y + height - 7, 4, 4, '#f4efe4');
  } else if (state === 'waiting') {
    if (tick % 6 < 4) {
      fill(ctx, x + width / 2 - 3, y + 4, 6, height - 16, '#ffb23d');
      fill(ctx, x + width / 2 - 3, y + height - 9, 6, 5, '#ffb23d');
    }
  } else {
    for (let i = 0; i < height - 10; i += 3) {
      fill(ctx, x + width / 2 - (height - 10) / 2 + i, y + 5 + i, 4, 4, '#ff5a52');
      fill(ctx, x + width / 2 + (height - 10) / 2 - i, y + 5 + i, 4, 4, '#ff5a52');
    }
  }
};

export const drawScreens = (
  ctx: CanvasRenderingContext2D,
  desks: readonly (OfficeDeskState | undefined)[],
  tick: number
): void => {
  desks.forEach((state, index) => {
    if (state) drawScreen(ctx, DESK_SCREENS[index], state, tick + index * 7);
  });
};

const LAMPS: readonly Point[] = [
  { x: 139, y: 62 },
  { x: 444, y: 66 },
  { x: 603, y: 172 },
  { x: 855, y: 172 },
  { x: 106, y: 448 },
  { x: 396, y: 446 },
  { x: 997, y: 650 },
  { x: 1313, y: 650 },
  { x: 928, y: 46 },
  { x: 1130, y: 46 },
  { x: 1322, y: 46 },
];

/** Warm light around the lamps, breathing very slowly. */
export const drawLights = (ctx: CanvasRenderingContext2D, tick: number): void => {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  LAMPS.forEach(({ x, y }, index) => {
    const strength = 0.1 + 0.035 * Math.sin((tick + index * 11) / 9);
    const glow = ctx.createRadialGradient(x, y, 4, x, y, 56);
    glow.addColorStop(0, `rgba(255, 178, 92, ${strength})`);
    glow.addColorStop(1, 'rgba(255, 178, 92, 0)');
    fill(ctx, x - 56, y - 56, 112, 112, glow as unknown as string);
  });
  ctx.restore();
};

/** Blinking lights of the server rack and the bars of the meeting room's chart. */
export const drawDevices = (ctx: CanvasRenderingContext2D, tick: number): void => {
  for (let row = 0; row < 6; row += 1) {
    const y = 232 + row * 21;
    fill(ctx, 1438, y, 4, 3, (tick + row * 3) % 9 < 6 ? '#6df08a' : '#123021');
    fill(ctx, 1448, y, 4, 3, (tick + row * 5) % 13 < 4 ? '#ffb23d' : '#3a2a10');
  }
  [0, 1, 2, 3].forEach((bar) => {
    const height = 12 + bar * 7 + Math.round(3 * Math.sin((tick + bar * 9) / 7));
    fill(ctx, 1364 + bar * 17, 696 - height, 9, height, '#3d7ec9');
  });
};

/** How long the ball takes from one end of the table to the other, in milliseconds. */
export const RALLY_MS = 620;

/** Where the ball is: flying between two players, or against the far side when there is only one. */
export const ballPosition = (time: number, players: number): Point => {
  const phase = (time % (RALLY_MS * 2)) / RALLY_MS;
  const along = phase < 1 ? phase : 2 - phase;
  const left = PING_TABLE.x + 4;
  // Alone, the ball comes back from a wall raised in the middle of the table.
  const right = players > 1 ? PING_TABLE.x + PING_TABLE.width - 4 : PING_TABLE.x + PING_TABLE.width / 2 - 6;
  return { x: left + (right - left) * along, y: PING_TABLE.y + 8 - Math.sin(along * Math.PI) * 30 };
};

export const drawBall = (ctx: CanvasRenderingContext2D, time: number, players: number): void => {
  if (players === 0) return;
  const { x, y } = ballPosition(time, players);
  fill(ctx, x - 3, PING_TABLE.y + 18, 7, 3, 'rgba(0, 0, 0, 0.3)');
  fill(ctx, x - 4, y - 4, 9, 9, '#141016');
  fill(ctx, x - 2, y - 2, 5, 5, '#f8f4ea');
};

/** Sheets piling up on the boss's desk, one per unread report. */
export const drawBossPapers = (ctx: CanvasRenderingContext2D, unread: number): void => {
  for (let i = 0; i < Math.min(unread, 6); i += 1) {
    fill(ctx, 396, 250 - i * 5, 30, 8, '#141016');
    fill(ctx, 398, 251 - i * 5, 26, 5, '#f4efe4');
  }
};

/** What makes a workstation somebody's: a name strip in its color and a thing of its own on the desk. */
export const drawDeskIdentity = (ctx: CanvasRenderingContext2D, desk: number, color: string, taste: number): void => {
  const screen = DESK_SCREENS[desk % DESK_SCREENS.length];
  const x = screen.x + screen.width + 12;
  const y = screen.y + 6;
  fill(ctx, screen.x + 8, screen.y - 8, screen.width - 16, 6, '#141016');
  fill(ctx, screen.x + 10, screen.y - 7, screen.width - 20, 4, color);

  const item = taste % 4;
  fill(ctx, x - 1, y + 17, 16, 3, 'rgba(0, 0, 0, 0.3)');
  if (item === 0) {
    // Mug
    fill(ctx, x, y + 4, 12, 14, '#141016');
    fill(ctx, x + 2, y + 6, 8, 10, color);
    fill(ctx, x + 12, y + 8, 4, 6, '#141016');
  } else if (item === 1) {
    // Little robot
    fill(ctx, x, y, 14, 12, '#141016');
    fill(ctx, x + 2, y + 2, 10, 8, color);
    fill(ctx, x + 4, y + 4, 2, 2, '#141016');
    fill(ctx, x + 8, y + 4, 2, 2, '#141016');
    fill(ctx, x + 3, y + 12, 8, 6, '#141016');
  } else if (item === 2) {
    // Stack of books
    [color, '#d8b46a', '#f4efe4'].forEach((tone, i) => {
      fill(ctx, x - 1 + i, y + 12 - i * 5, 16, 6, '#141016');
      fill(ctx, x + i, y + 13 - i * 5, 14, 4, tone);
    });
  } else {
    // Framed photo
    fill(ctx, x, y + 1, 15, 16, '#141016');
    fill(ctx, x + 2, y + 3, 11, 12, '#d9b45a');
    fill(ctx, x + 4, y + 5, 7, 8, color);
  }
};

/** The thing somebody is using comes alive: steam, a lit door, a game on the screen, bubbles in the water. */
export const drawInUse = (ctx: CanvasRenderingContext2D, activity: Activity, object: Rect, tick: number): void => {
  const { x, y, width, height } = object;
  const glow = (color: string) => fill(ctx, x - 4, y - 4, width + 8, height + 8, color);

  if (activity === 'coffee') {
    fill(ctx, x + width / 2 - 2, y + height - 16, 4, 8 + (tick % 3) * 2, '#5a3018');
    [0, 1, 2].forEach((i) => {
      const rise = (tick + i * 5) % 14;
      fill(ctx, x + width / 2 - 6 + i * 6, y + 6 - rise * 2, 3, 4, `rgba(255, 255, 255, ${0.6 - rise * 0.04})`);
    });
    fill(ctx, x + 8, y + 9, 4, 4, tick % 4 < 2 ? '#ff5a52' : '#6df08a');
  } else if (activity === 'drink') {
    [0, 1, 2, 3].forEach((i) => {
      const rise = (tick * 2 + i * 9) % (height - 8);
      fill(ctx, x + 8 + ((i * 11) % (width - 18)), y + height - 8 - rise, 4, 4, 'rgba(235, 248, 255, 0.9)');
    });
  } else if (activity === 'television' || activity === 'arcade' || activity === 'terminal') {
    const palette = ['#3f6df0', '#12a37f', '#e8762d', '#c0468c'];
    const scene = Math.floor(tick / (activity === 'television' ? 20 : 6)) % palette.length;
    glow(`${palette[scene]}33`);
    fill(ctx, x, y, width, height, '#0d1520');
    for (let i = 0; i < 7; i += 1) {
      const column = (tick * 3 + i * 29) % Math.max(1, width - 10);
      const row = (i * 13 + tick) % Math.max(1, height - 8);
      fill(
        ctx,
        x + 3 + column,
        y + 3 + row,
        activity === 'terminal' ? 10 : 6,
        3,
        palette[(i + scene) % palette.length]
      );
    }
  } else if (activity === 'fridge') {
    fill(ctx, x - 14, y + 30, 16, height - 34, '#eef2f6');
    fill(ctx, x + 2, y + 34, width - 4, height - 40, 'rgba(255, 244, 190, 0.75)');
    [44, 60].forEach((shelf) => fill(ctx, x + 4, y + shelf, width - 8, 3, '#9aa6b4'));
  } else if (activity === 'heat') {
    glow('rgba(255, 190, 80, 0.3)');
    fill(ctx, x + 5, y + 6, width - 18, height - 12, tick % 4 < 2 ? '#ffb23d' : '#ff9a2a');
  } else if (activity === 'wash') {
    fill(ctx, x + width / 2, y + 2, 4, 20, 'rgba(160, 214, 255, 0.95)');
    fill(ctx, x + width / 2 - 6 + (tick % 3) * 5, y + 22, 4, 3, 'rgba(220, 240, 255, 0.9)');
  } else if (activity === 'snack') {
    fill(ctx, x + 6, y + 10 + (tick % 5) * 14, width - 12, 4, '#fff2a8');
  } else if (activity === 'read') {
    fill(ctx, x + 8 + (tick % 4), y + 6, 6, 3, 'rgba(255, 255, 255, 0.35)');
  }
};
