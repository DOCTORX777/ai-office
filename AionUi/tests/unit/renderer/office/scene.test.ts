import { describe, expect, it, vi } from 'vitest';

import {
  BREAK_MS,
  createActor,
  mustYield,
  planTargets,
  retarget,
  stepActor,
  WALK_SPEED,
} from '@renderer/pages/office/Scene/actors';
import type { Actor, ActorInput } from '@renderer/pages/office/Scene/actors';
import { drawCharacter } from '@renderer/pages/office/Scene/characters';
import { findPath, isWalkable } from '@renderer/pages/office/Scene/navigation';
import {
  BOSS_SEAT,
  COPA_SPOTS,
  DESK_SPOTS,
  LEISURE_SPOTS,
  MEETING_SPOTS,
  OBSTACLES,
  PING_SPOTS,
  PING_TABLE,
  SOFA_SPOTS,
  VISITOR_SPOTS,
  roomAt,
} from '@renderer/pages/office/Scene/officeMap';
import type { Point } from '@renderer/pages/office/Scene/officeMap';
import { chartPoints } from '@renderer/pages/office/Scene/OfficeWindows';
import { HAIR_BLOCKS } from '@renderer/pages/office/Scene/hair';
import { HAIRSTYLES, OTHER_TIE, appearanceFor, tieColor } from '@renderer/pages/office/Scene/palette';
import {
  ballPosition,
  drawBall,
  drawBossPapers,
  drawDeskIdentity,
  drawDevices,
  drawInUse,
  drawScreens,
} from '@renderer/pages/office/Scene/scenery';

const input = (key: string, patch: Partial<ActorInput> = {}): ActorInput => ({
  key,
  state: 'idle',
  unread: false,
  inTeam: false,
  ...patch,
});

const fakeContext = () => ({ fillStyle: '', fillRect: vi.fn() });
const asCtx = (ctx: ReturnType<typeof fakeContext>) => ctx as unknown as CanvasRenderingContext2D;

const inFurniture = ({ x, y }: Point): boolean =>
  OBSTACLES.some((o) => x > o.x + 6 && x < o.x + o.width - 6 && y > o.y + 6 && y < o.y + o.height - 6);

/** Points every few pixels along a walk, leaving out the first and last steps into a chair. */
const walked = (from: Point, to: Point): Point[] => {
  const path = [from, ...findPath(from, to)].slice(1, -1);
  return path.slice(1).flatMap((end, i) => {
    const start = path[i];
    const steps = Math.ceil(Math.hypot(end.x - start.x, end.y - start.y) / 6);
    return Array.from({ length: steps }, (_, s) => ({
      x: start.x + ((end.x - start.x) * s) / steps,
      y: start.y + ((end.y - start.y) * s) / steps,
    }));
  });
};

const everySpot = [
  ...DESK_SPOTS,
  ...VISITOR_SPOTS,
  ...MEETING_SPOTS,
  ...PING_SPOTS,
  ...LEISURE_SPOTS,
  ...COPA_SPOTS,
  ...SOFA_SPOTS,
];

describe('walking through the office', () => {
  it('reaches every place from the lounge', () => {
    const unreachable = everySpot.filter((spot) => spot !== PING_SPOTS[0] && findPath(PING_SPOTS[0], spot).length < 2);

    expect(unreachable).toEqual([]);
  });

  it('never crosses a wall or a piece of furniture', () => {
    const trips = [DESK_SPOTS[0], DESK_SPOTS[8], COPA_SPOTS[0], VISITOR_SPOTS[4], MEETING_SPOTS[2]].flatMap((spot) =>
      walked(PING_SPOTS[1], spot)
    );

    expect(trips.filter((point) => inFurniture(point))).toEqual([]);
  });

  it('goes through the hallway between rooms', () => {
    const rooms = new Set(walked(PING_SPOTS[0], DESK_SPOTS[0]).map(roomAt));

    expect([rooms.has('hall'), rooms.has('meeting')]).toEqual([true, false]);
  });

  it('ends exactly at the chair', () => {
    expect(findPath(PING_SPOTS[0], DESK_SPOTS[4]).at(-1)).toEqual({ x: DESK_SPOTS[4].x, y: DESK_SPOTS[4].y });
  });

  it('has no floor inside the walls or the boss desk', () => {
    expect([isWalkable({ x: 600, y: 160 }), isWalkable(BOSS_SEAT)]).toEqual([false, false]);
  });
});

describe('where each agent should be', () => {
  it('sits at its own desk while working, whatever its place in the list', () => {
    const [target] = planTargets([input('a', { state: 'working', desk: 4 })], 0);

    expect(target).toEqual({ spot: DESK_SPOTS[4], pose: 'type' });
  });

  it.each([
    [{ state: 'waiting' as const }, VISITOR_SPOTS[0], 'raise'],
    [{ unread: true }, VISITOR_SPOTS[0], 'paper'],
    [{ state: 'sleeping' as const }, SOFA_SPOTS[0], 'sit'],
    [{ meeting: true, state: 'working' as const }, MEETING_SPOTS[0], 'sit'],
    [{ inTeam: true }, MEETING_SPOTS[0], 'sit'],
  ])('goes where %o asks', (patch, spot, pose) => {
    expect(planTargets([input('a', patch)], 0)[0]).toEqual({ spot, pose });
  });

  it('sends two free agents to play ping-pong against each other', () => {
    const targets = planTargets([input('a'), input('b')], 0);

    expect(targets.map((target) => target.pose)).toEqual(['play', 'play']);
    expect(new Set(targets.map((target) => target.spot))).toEqual(new Set(PING_SPOTS));
  });

  it('gives the third one a break in the lounge or coffee corner', () => {
    const resting = planTargets([input('a'), input('b'), input('c')], 0).filter((target) => target.pose !== 'play');

    expect(resting).toHaveLength(1);
    expect([...LEISURE_SPOTS, ...COPA_SPOTS]).toContain(resting[0].spot);
  });

  it('has room for a full office to rest', () => {
    expect(LEISURE_SPOTS.length + COPA_SPOTS.length + PING_SPOTS.length).toBeGreaterThanOrEqual(18);
  });

  it('never puts two resting agents on the same spot', () => {
    const targets = planTargets(
      Array.from({ length: 7 }, (_, i) => input(`k${i}`)),
      0
    );

    expect(new Set(targets.map((target) => target.spot)).size).toBe(7);
  });

  it('invents no partner for somebody alone', () => {
    const turns = Array.from({ length: 12 }, (_, turn) => planTargets([input('solo')], turn * BREAK_MS)[0]);

    expect(turns.every((target) => target.spot !== PING_SPOTS[1])).toBe(true);
    expect(new Set(turns.map((target) => target.pose)).size).toBeGreaterThan(1);
  });

  it('stays put during a break', () => {
    const at = (time: number) => planTargets([input('a'), input('b'), input('c')], time);

    expect(at(1000)).toEqual(at(BREAK_MS - 1));
  });
});

describe('moving', () => {
  const resting = createActor({ spot: PING_SPOTS[0], pose: 'play' });
  const toDesk = retarget(resting, { spot: DESK_SPOTS[0], pose: 'type' });

  it('covers only part of the way in a short step', () => {
    const after = stepActor(toDesk, 0.05);

    expect(Math.hypot(after.x - resting.x, after.y - resting.y)).toBeLessThanOrEqual(WALK_SPEED * 0.05 + 0.01);
  });

  it('arrives exactly and stops', () => {
    const arrived = stepActor(toDesk, 60);

    expect([arrived.x, arrived.y, arrived.path.length]).toEqual([DESK_SPOTS[0].x, DESK_SPOTS[0].y, 0]);
  });

  it('keeps its way when the destination is unchanged', () => {
    expect(retarget(toDesk, { spot: DESK_SPOTS[0], pose: 'type' }).path).toBe(toDesk.path);
  });

  it('waits for a walker just ahead, and not for one behind or sitting', () => {
    const walker = (x: number, path: Point[]): Actor => ({ ...resting, x, y: 0, path });
    const me = walker(0, [{ x: 200, y: 0 }]);

    expect([
      mustYield(me, [walker(30, [{ x: 200, y: 0 }])]),
      mustYield(me, [walker(-30, [{ x: 200, y: 0 }])]),
      mustYield(me, [walker(30, [])]),
    ]).toEqual([true, false, false]);
  });
});

describe('drawing', () => {
  it.each([
    'sit',
    'type',
    'stand',
    'raise',
    'paper',
    'slump',
    'walk',
    'play',
    'drink',
    'read',
    'snack',
    'reach',
  ] as const)('draws the %s pose', (pose) => {
    const ctx = fakeContext();

    drawCharacter(asCtx(ctx), 50, 90, appearanceFor('x'), { facing: 'left', pose, seated: false, tick: 1 });

    expect(ctx.fillRect.mock.calls.length).toBeGreaterThan(50);
  });

  it('draws nothing on the screen of an empty desk', () => {
    const ctx = fakeContext();

    drawScreens(asCtx(ctx), [undefined, 'idle'], 3);

    expect(ctx.fillRect).not.toHaveBeenCalled();
  });

  it.each(['working', 'waiting', 'error'] as const)('lights the screen of a %s desk', (state) => {
    const ctx = fakeContext();

    drawScreens(asCtx(ctx), [state], 1);

    expect(ctx.fillRect).toHaveBeenCalled();
  });

  it('gives each desk its own thing, lights the devices and piles the unread reports', () => {
    const ctx = fakeContext();

    [0, 1, 2, 3].forEach((taste) => drawDeskIdentity(asCtx(ctx), taste, '#fff', taste));
    drawDevices(asCtx(ctx), 2);
    drawBossPapers(asCtx(ctx), 50);

    expect(ctx.fillRect.mock.calls.length).toBeGreaterThan(40);
  });

  it('flies the ball between two players, and only halfway for one', () => {
    const far = (players: number) => Math.max(...Array.from({ length: 40 }, (_, i) => ballPosition(i * 31, players).x));

    expect(far(2)).toBeGreaterThan(PING_TABLE.x + PING_TABLE.width - 12);
    expect(far(1)).toBeLessThan(PING_TABLE.x + PING_TABLE.width / 2);
  });

  it('has no ball when nobody plays', () => {
    const ctx = fakeContext();

    drawBall(asCtx(ctx), 100, 0);

    expect(ctx.fillRect).not.toHaveBeenCalled();
  });
});

describe('the activity chart', () => {
  it('draws a line even before the first sample', () => {
    expect(chartPoints([]).split(' ')).toHaveLength(2);
  });

  it('draws one point per sample', () => {
    expect(chartPoints([0, 1, 2]).split(' ')).toHaveLength(3);
  });
});

describe('how employees dress', () => {
  it.each([
    ['claude', '', '#e8762d'],
    ['codex', '', '#12a37f'],
    ['claude', 'sonnet', '#e8762d'],
    ['aionrs', 'p1::deepseek-chat', '#3f6df0'],
    ['aionrs', 'p1::drael-v2', '#8b5cf6'],
    ['aionrs', 'p1::something-else', OTHER_TIE],
  ])('wears the tie of its AI: %s %s', (backend, model, color) => {
    expect(tieColor(backend, model)).toBe(color);
  });

  it('gives each of the first eight desks a different haircut', () => {
    const styles = Array.from({ length: 8 }, (_, place) => appearanceFor('x', OTHER_TIE, place).style);

    expect(new Set(styles).size).toBe(8);
  });

  it.each(HAIRSTYLES)('draws the %s hair from every side', (style) => {
    expect(Object.values(HAIR_BLOCKS[style]).every((blocks) => blocks.length > 0)).toBe(true);
    const ctx = fakeContext();
    const look = { ...appearanceFor('x'), style, glasses: true, beard: true, headphones: true };

    (['down', 'up', 'left', 'right'] as const).forEach((facing) =>
      drawCharacter(asCtx(ctx), 50, 90, look, { facing, pose: 'stand', seated: false, tick: 0 })
    );

    expect(ctx.fillRect.mock.calls.length).toBeGreaterThan(200);
  });
});

describe('using the things in the office', () => {
  const places = [...LEISURE_SPOTS, ...COPA_SPOTS];

  it('has something to use for every activity', () => {
    const activities = new Set(places.map((spot) => spot.activity));

    expect([...activities].toSorted()).toEqual([
      'arcade',
      'coffee',
      'drink',
      'fridge',
      'heat',
      'read',
      'rest',
      'snack',
      'television',
      'terminal',
      'wash',
    ]);
  });

  it('sends a resting agent to use the thing with the matching gesture', () => {
    const gestures = Array.from({ length: 200 }, (_, turn) => planTargets([input('solo')], turn * BREAK_MS)[0])
      .filter((target) => target.spot.activity === 'drink')
      .map((target) => target.pose);

    expect(new Set(gestures)).toEqual(new Set(['drink']));
  });

  it.each(places.filter((spot) => spot.object).map((spot) => [spot.activity, spot.object]))(
    'brings the object alive while %s',
    (activity, object) => {
      const ctx = fakeContext();

      drawInUse(asCtx(ctx), activity!, object!, 3);

      expect(ctx.fillRect).toHaveBeenCalled();
    }
  );
});
