/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/** Finding a way through the office without crossing walls or furniture: A* over a grid of the floor plan. */

import { DOORS, MAP_HEIGHT, MAP_WIDTH, OBSTACLES, ROOMS } from './officeMap';
import type { Point, Rect } from './officeMap';

export const CELL = 12;
const COLUMNS = Math.ceil(MAP_WIDTH / CELL);
const ROWS = Math.ceil(MAP_HEIGHT / CELL);

const inside = (area: Rect, x: number, y: number): boolean =>
  x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height;

const cellCenter = (index: number): Point => ({
  x: (index % COLUMNS) * CELL + CELL / 2,
  y: Math.floor(index / COLUMNS) * CELL + CELL / 2,
});

const cellOf = ({ x, y }: Point): number =>
  Math.min(ROWS - 1, Math.max(0, Math.floor(y / CELL))) * COLUMNS +
  Math.min(COLUMNS - 1, Math.max(0, Math.floor(x / CELL)));

const FLOOR = [...Object.values(ROOMS), ...DOORS];

/** True where a character can walk. */
export const isWalkable = ({ x, y }: Point): boolean =>
  FLOOR.some((area) => inside(area, x, y)) && !OBSTACLES.some((area) => inside(area, x, y));

const GRID = Uint8Array.from({ length: COLUMNS * ROWS }, (_, index) => (isWalkable(cellCenter(index)) ? 1 : 0));

/** The free cell closest to a point: chairs and couches are inside furniture, so the walk ends beside them. */
const nearestFree = (point: Point): number => {
  const start = cellOf(point);
  if (GRID[start]) return start;
  let best = start;
  let bestDistance = Infinity;
  for (let index = 0; index < GRID.length; index += 1) {
    if (!GRID[index]) continue;
    const center = cellCenter(index);
    const distance = Math.hypot(center.x - point.x, center.y - point.y);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  }
  return best;
};

const NEIGHBOURS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, 1.414],
  [1, -1, 1.414],
  [-1, 1, 1.414],
  [-1, -1, 1.414],
] as const;

/** A binary heap of cells ordered by estimated total cost. */
const createQueue = () => {
  const items: [number, number][] = [];
  const swap = (a: number, b: number) => {
    [items[a], items[b]] = [items[b], items[a]];
  };
  return {
    push(cost: number, cell: number) {
      items.push([cost, cell]);
      let i = items.length - 1;
      while (i > 0 && items[(i - 1) >> 1][0] > items[i][0]) {
        swap(i, (i - 1) >> 1);
        i = (i - 1) >> 1;
      }
    },
    pop(): number | undefined {
      if (items.length === 0) return undefined;
      const [top] = items;
      const last = items.pop() as [number, number];
      if (items.length > 0) {
        items[0] = last;
        let i = 0;
        for (;;) {
          const left = 2 * i + 1;
          const right = left + 1;
          let least = i;
          if (left < items.length && items[left][0] < items[least][0]) least = left;
          if (right < items.length && items[right][0] < items[least][0]) least = right;
          if (least === i) break;
          swap(i, least);
          i = least;
        }
      }
      return top[1];
    },
  };
};

/** True when the straight line between two points stays on the floor. */
const clearLine = (a: Point, b: Point): boolean => {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (CELL / 2));
  for (let i = 1; i < steps; i += 1) {
    if (!GRID[cellOf({ x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps })]) return false;
  }
  return true;
};

/** Keep only the corners, so characters walk straight lines and not a staircase of cells. */
const straighten = (points: Point[]): Point[] => {
  if (points.length <= 2) return points;
  const result = [points[0]];
  let anchor = 0;
  for (let i = 2; i < points.length; i += 1) {
    if (!clearLine(points[anchor], points[i])) {
      anchor = i - 1;
      result.push(points[anchor]);
    }
  }
  result.push(points.at(-1) as Point);
  return result;
};

/**
 * Points to walk through from one place to another. The last point is the destination itself, which may be
 * a chair: the walk goes to the free floor beside it and then sits.
 */
export const findPath = (from: Point, to: Point): Point[] => {
  const start = nearestFree(from);
  const goal = nearestFree(to);
  const goalCenter = cellCenter(goal);
  const estimate = (cell: number): number => {
    const center = cellCenter(cell);
    return Math.hypot(center.x - goalCenter.x, center.y - goalCenter.y) / CELL;
  };

  const cost = new Float32Array(GRID.length).fill(Infinity);
  const previous = new Int32Array(GRID.length).fill(-1);
  const queue = createQueue();
  cost[start] = 0;
  queue.push(estimate(start), start);

  for (let cell = queue.pop(); cell !== undefined && cell !== goal; cell = queue.pop()) {
    const column = cell % COLUMNS;
    const row = Math.floor(cell / COLUMNS);
    for (const [dx, dy, step] of NEIGHBOURS) {
      const c = column + dx;
      const r = row + dy;
      if (c < 0 || c >= COLUMNS || r < 0 || r >= ROWS) continue;
      const next = r * COLUMNS + c;
      // No squeezing diagonally between two pieces of furniture.
      if (!GRID[next] || (dx && dy && (!GRID[row * COLUMNS + c] || !GRID[r * COLUMNS + column]))) continue;
      const total = cost[cell] + step;
      if (total >= cost[next]) continue;
      cost[next] = total;
      previous[next] = cell;
      queue.push(total + estimate(next), next);
    }
  }

  if (cost[goal] === Infinity) return [{ x: to.x, y: to.y }];
  const cells: number[] = [];
  for (let cell = goal; cell !== -1; cell = previous[cell]) cells.push(cell);
  return [...straighten(cells.toReversed().map(cellCenter)), { x: to.x, y: to.y }];
};
