/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * The floor plan, in pixels of the scenery picture (`art/office.webp`): where one can walk, what is in the
 * way, where each kind of work happens. Pure data.
 */

export const MAP_WIDTH = 1501;
export const MAP_HEIGHT = 1198;

export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; width: number; height: number };
export type RoomId = 'boss' | 'lounge' | 'copa' | 'hall' | 'ops' | 'meeting';
export type Facing = 'up' | 'down' | 'left' | 'right';

const rect = (x0: number, y0: number, x1: number, y1: number): Rect => ({
  x: x0,
  y: y0,
  width: x1 - x0,
  height: y1 - y0,
});

export const ROOMS: Record<RoomId, Rect> = {
  boss: rect(42, 130, 592, 405),
  lounge: rect(42, 470, 592, 746),
  copa: rect(46, 956, 592, 1108),
  hall: rect(618, 112, 842, 1108),
  ops: rect(870, 140, 1472, 600),
  meeting: rect(870, 716, 1472, 1112),
};

/** Openings in the walls along the hallway. */
export const DOORS: readonly Rect[] = [
  rect(580, 282, 630, 345),
  rect(580, 510, 630, 588),
  rect(580, 1030, 630, 1104),
  rect(830, 270, 882, 344),
  rect(830, 522, 882, 598),
  rect(830, 752, 882, 835),
];

/** Furniture, plants and fixtures nobody walks through. */
export const OBSTACLES: readonly Rect[] = [
  // Boss room
  rect(214, 196, 460, 292),
  rect(302, 140, 364, 196),
  rect(205, 316, 272, 380),
  rect(410, 316, 484, 380),
  rect(296, 320, 386, 376),
  rect(58, 170, 108, 308),
  rect(52, 132, 112, 165),
  rect(52, 316, 112, 402),
  // Lounge
  rect(48, 470, 102, 578),
  rect(170, 470, 294, 538),
  rect(298, 470, 392, 536),
  rect(418, 488, 470, 542),
  rect(508, 488, 542, 536),
  rect(204, 596, 386, 672),
  rect(56, 622, 124, 678),
  rect(64, 682, 126, 734),
  rect(432, 604, 520, 668),
  rect(404, 692, 546, 740),
  rect(553, 566, 592, 656),
  rect(544, 662, 592, 740),
  // Kitchen
  rect(141, 895, 444, 956),
  rect(440, 895, 508, 956),
  rect(179, 984, 426, 1046),
  rect(46, 956, 82, 1048),
  rect(530, 908, 592, 1028),
  rect(52, 900, 95, 948),
  rect(552, 1088, 592, 1108),
  // Hallway
  rect(618, 386, 652, 476),
  rect(800, 394, 842, 488),
  rect(796, 614, 842, 746),
  rect(620, 112, 662, 128),
  rect(800, 112, 842, 128),
  // Operations
  ...[904, 1096, 1286].flatMap((x) => [118, 272, 424].map((y) => rect(x, y, x + 160, y + 82))),
  rect(1424, 206, 1472, 372),
  rect(1426, 380, 1472, 600),
  // Meeting room
  rect(960, 786, 1380, 908),
  rect(884, 1030, 928, 1102),
  rect(1416, 1030, 1464, 1102),
  rect(1032, 1028, 1102, 1098),
  rect(1122, 1040, 1214, 1096),
  rect(1238, 1028, 1312, 1098),
  rect(994, 716, 1048, 750),
  rect(1288, 716, 1340, 750),
];

/** Areas of the picture that sit in front of someone behind or in them, so they are painted again on top. */
export type Cover = Rect;

/** What somebody is doing at a place. The object in use comes alive with them. */
export type Activity =
  | 'rest'
  | 'read'
  | 'arcade'
  | 'television'
  | 'coffee'
  | 'drink'
  | 'snack'
  | 'wash'
  | 'heat'
  | 'fridge'
  | 'terminal';

export type Spot = Point & {
  activity?: Activity;
  /** The object being used, in picture pixels. */
  object?: Rect;
  room: RoomId;
  facing: Facing;
  /** Sitting hides the legs; `cover` is what of the scenery goes in front. */
  seated: boolean;
  cover?: Cover;
};

const spot = (room: RoomId, x: number, y: number, facing: Facing, seated = false, cover?: Cover): Spot => ({
  room,
  x,
  y,
  facing,
  seated,
  cover,
});

/** The boss, in the chair behind the desk. */
export const BOSS_SEAT: Spot = spot('boss', 332, 222, 'down', true, rect(214, 197, 460, 292));

/** Where agents stand when they come to the boss: asking for approval or bringing a report. */
export const VISITOR_SPOTS: readonly Spot[] = [
  spot('boss', 240, 312, 'up'),
  spot('boss', 434, 312, 'up'),
  spot('boss', 176, 340, 'up'),
  spot('boss', 510, 340, 'up'),
  spot('boss', 340, 398, 'up'),
  spot('boss', 250, 398, 'up'),
  spot('boss', 436, 398, 'up'),
  spot('boss', 540, 392, 'up'),
  spot('boss', 140, 396, 'up'),
];

export const DESK_COLUMNS = [984, 1176, 1356] as const;
export const DESK_ROWS = [178, 332, 497] as const;

/** Workstations in operations. Feet sit a little below the chair's top; the chair back covers the hips. */
export const DESK_SPOTS: readonly Spot[] = DESK_ROWS.flatMap((top) =>
  DESK_COLUMNS.map((x) => spot('ops', x, top + 32, 'up', true, rect(x - 24, top + 30, x + 24, top + 58)))
);
/** Monitor screen of each workstation, in the same order. */
export const DESK_SCREENS: readonly Rect[] = [102, 256, 408].flatMap((y) =>
  [962, 1149, 1328].map((x) => rect(x, y, x + 57, y + 28))
);

export const MEETING_SPOTS: readonly Spot[] = [
  spot('meeting', 1064, 808, 'down', true, rect(962, 788, 1380, 906)),
  spot('meeting', 1277, 808, 'down', true, rect(962, 788, 1380, 906)),
  spot('meeting', 1064, 938, 'up', true, rect(1030, 930, 1098, 970)),
  spot('meeting', 1277, 938, 'up', true, rect(1244, 930, 1312, 970)),
  spot('meeting', 928, 875, 'right', true),
  spot('meeting', 1408, 875, 'left', true),
  spot('meeting', 1171, 808, 'down', true, rect(962, 788, 1380, 906)),
  spot('meeting', 1171, 938, 'up', true, rect(1138, 930, 1206, 970)),
];
export const PING_TABLE: Rect = rect(208, 600, 380, 646);

/** The two ends of the ping-pong table, left first. */
export const PING_SPOTS: readonly Spot[] = [spot('lounge', 186, 652, 'right'), spot('lounge', 402, 652, 'left')];

const use = (place: Spot, activity: Activity, object?: Rect): Spot => ({ ...place, activity, object });

const armchair = (x: number, y: number, cover: Rect) => use(spot('lounge', x, y, 'down', true, cover), 'read');
const couch = (x: number) => use(spot('lounge', x, 728, 'up', true, rect(x - 20, 718, x + 20, 738)), 'rest');
const beanBag = (x: number, y: number) =>
  use(spot('lounge', x, y, 'up', true, rect(x - 26, y - 4, x + 26, y + 10)), 'rest');

const TELEVISION = rect(172, 442, 290, 493);

/** Places to rest: sofa, armchairs, cushions, the arcade, the water cooler, the books, the television. */
export const LEISURE_SPOTS: readonly Spot[] = [
  couch(434),
  couch(474),
  couch(514),
  armchair(94, 668, rect(64, 664, 122, 678)),
  armchair(104, 728, rect(82, 722, 124, 736)),
  beanBag(254, 732),
  beanBag(312, 733),
  use(spot('lounge', 118, 566, 'left'), 'arcade', rect(65, 494, 92, 518)),
  use(spot('lounge', 488, 566, 'up'), 'read', rect(428, 441, 530, 480)),
  use(spot('lounge', 220, 566, 'up'), 'television', TELEVISION),
  use(spot('lounge', 266, 570, 'up'), 'television', TELEVISION),
  use(spot('lounge', 524, 650, 'right'), 'drink', rect(556, 564, 584, 600)),
];
/** The kitchen, the things along the hallway and the sitting corner by the meeting room. */
export const COPA_SPOTS: readonly Spot[] = [
  use(spot('copa', 180, 972, 'up'), 'coffee', rect(159, 863, 201, 908)),
  use(spot('copa', 320, 972, 'up'), 'wash', rect(289, 866, 353, 908)),
  use(spot('copa', 414, 972, 'up'), 'heat', rect(392, 873, 436, 906)),
  use(spot('copa', 474, 972, 'up'), 'fridge', rect(440, 836, 508, 954)),
  use(spot('copa', 238, 1080, 'up', true), 'snack'),
  use(spot('copa', 369, 1080, 'up', true), 'snack'),
  use(spot('copa', 116, 1042, 'left'), 'drink', rect(50, 956, 78, 992)),
  use(spot('hall', 688, 466, 'left'), 'drink', rect(620, 384, 648, 420)),
  use(spot('hall', 768, 462, 'right'), 'terminal', rect(808, 398, 838, 448)),
  use(spot('hall', 778, 694, 'left'), 'rest'),
  use(spot('meeting', 1066, 1088, 'down', true, rect(1032, 1080, 1102, 1100)), 'read'),
  use(spot('meeting', 1276, 1088, 'down', true, rect(1238, 1080, 1312, 1100)), 'rest'),
];
/** The sofa, for agents that are dormant. */
export const SOFA_SPOTS: readonly Spot[] = [couch(434), couch(474), couch(514)];
/** Signs on the floor: where a click shows who is in that sector. */
export const SIGNS: Record<Exclude<RoomId, 'hall'>, Rect> = {
  boss: rect(282, 384, 398, 416),
  lounge: rect(224, 674, 342, 706),
  copa: rect(79, 813, 139, 883),
  ops: rect(1098, 560, 1232, 596),
  meeting: rect(1108, 973, 1240, 1015),
};
export const roomAt = ({ x, y }: Point): RoomId => {
  const found = (Object.entries(ROOMS) as [RoomId, Rect][]).find(
    ([, area]) => x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height
  );
  return found?.[0] ?? 'hall';
};
