/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Where each agent should be, and why. Work and requests decide most of it; the free ones pass the time
 * between the lounge, the coffee corner and the ping-pong table. Pure functions.
 */

import type { OfficeDeskState } from '../officeRoster';
import { findPath } from './navigation';
import { hashSeed } from './palette';
import {
  COPA_SPOTS,
  DESK_SPOTS,
  LEISURE_SPOTS,
  MEETING_SPOTS,
  PING_SPOTS,
  SOFA_SPOTS,
  VISITOR_SPOTS,
} from './officeMap';
import type { Point, Spot } from './officeMap';

export type Pose =
  | 'sit'
  | 'type'
  | 'stand'
  | 'raise'
  | 'paper'
  | 'slump'
  | 'walk'
  | 'play'
  | 'drink'
  | 'read'
  | 'snack'
  | 'reach';

/** The posture that goes with what a place is for. */
const poseAt = (spot: Spot): Pose => {
  if (spot.activity === 'drink' || spot.activity === 'coffee') return 'drink';
  if (spot.activity === 'read') return 'read';
  if (spot.activity === 'snack') return 'snack';
  if (spot.activity === 'arcade' || spot.activity === 'wash' || spot.activity === 'terminal') return 'reach';
  if (spot.activity === 'heat' || spot.activity === 'fridge') return 'reach';
  return spot.seated ? 'sit' : 'stand';
};

export type ActorInput = {
  key: string;
  state: OfficeDeskState;
  /** Has a delivery the boss has not read yet. */
  unread: boolean;
  /** Member of a team: waits in the meeting room. */
  inTeam: boolean;
  /** Taking part in a meeting the boss called. */
  meeting?: boolean;
  /** Its own workstation; without one the order in the office is used. */
  desk?: number;
};

export type Target = { spot: Spot; pose: Pose };

export type Actor = {
  x: number;
  y: number;
  /** Points still to walk through; empty once the agent has arrived. */
  path: Point[];
  target: Target;
};

export const WALK_SPEED = 260;
/** How long the free ones stay where they are before choosing again. */
export const BREAK_MS = 60_000;
/** Closer than this to someone ahead, a walker waits instead of passing through. */
const PERSONAL_SPACE = 44;

const BREAK_SPOTS: readonly Spot[] = [...LEISURE_SPOTS, ...COPA_SPOTS];

const pick = (spots: readonly Spot[], index: number): Spot => spots[index % spots.length];

const at = (spot: Spot, pose: Pose): Target => ({ spot, pose });

/** What an agent with something to show for its state should be doing; undefined for the free ones. */
const busyTarget = (input: ActorInput, index: number): Target | undefined => {
  if (input.meeting) return at(pick(MEETING_SPOTS, index), 'sit');
  const own = pick(DESK_SPOTS, input.desk ?? index);
  if (input.state === 'working') return at(own, 'type');
  if (input.state === 'error') return at(own, 'slump');
  if (input.state === 'waiting') return at(pick(VISITOR_SPOTS, index), 'raise');
  if (input.unread) return at(pick(VISITOR_SPOTS, index), 'paper');
  if (input.state === 'sleeping') return at(pick(SOFA_SPOTS, index), 'sit');
  if (input.inTeam) return at(pick(MEETING_SPOTS, index), 'sit');
  return undefined;
};

/** A shuffle that stays the same for one break, so nobody jumps around between frames. */
const shuffled = <T>(items: readonly T[], keyOf: (item: T) => string, turn: number): T[] =>
  items.toSorted((a, b) => hashSeed(`${keyOf(a)}:${turn}`) - hashSeed(`${keyOf(b)}:${turn}`));

/**
 * Where everyone should be. Each agent keeps its own place while it has something to do. The free ones are
 * drawn at random for the ping-pong table (two of them), the lounge or the coffee corner, and draw again
 * after a while. One alone plays against the table sometimes; no second player is made up.
 */
export const planTargets = (inputs: readonly ActorInput[], time: number): Target[] => {
  const busy = inputs.map((input, index) => busyTarget(input, index));
  const turn = Math.floor(time / BREAK_MS);
  const free = shuffled(
    inputs.map((input, index) => ({ key: input.key, index })).filter(({ index }) => !busy[index]),
    (item) => item.key,
    turn
  );
  const playing = free.length >= 2 || (free.length === 1 && hashSeed(`${free[0].key}:${turn}`) % 2 === 0);
  const breaks = shuffled(BREAK_SPOTS, (spot) => `${spot.x},${spot.y}`, turn);

  const result = [...busy];
  free.forEach(({ index }, order) => {
    if (playing && order < 2) {
      result[index] = at(PING_SPOTS[order], 'play');
      return;
    }
    const spot = pick(breaks, playing ? order - 2 : order);
    result[index] = at(spot, poseAt(spot));
  });
  return result as Target[];
};

const samePlace = (a: Spot, b: Spot): boolean => a.x === b.x && a.y === b.y;

/** A new actor starts already in place, so opening the page does not send everyone walking. */
export const createActor = (target: Target): Actor => ({
  x: target.spot.x,
  y: target.spot.y,
  path: [],
  target,
});

/** Give the actor a new destination; keeps walking the current way when the place did not change. */
export const retarget = (actor: Actor, target: Target): Actor =>
  samePlace(actor.target.spot, target.spot)
    ? { ...actor, target }
    : { ...actor, target, path: findPath(actor, target.spot) };

/** True when somebody with right of way is just ahead. Only walkers are waited for: they will move on. */
export const mustYield = (actor: Actor, ahead: readonly Actor[]): boolean => {
  const [next] = actor.path;
  if (!next) return false;
  return ahead.some((other) => {
    if (other.path.length === 0) return false;
    const dx = other.x - actor.x;
    const dy = other.y - actor.y;
    if (Math.hypot(dx, dy) > PERSONAL_SPACE) return false;
    return dx * (next.x - actor.x) + dy * (next.y - actor.y) > 0;
  });
};

/** Advance the actor along its path by `seconds` of walking. */
export const stepActor = (actor: Actor, seconds: number): Actor => {
  if (actor.path.length === 0) return actor;
  let { x, y } = actor;
  const path = [...actor.path];
  let budget = WALK_SPEED * seconds;

  while (path.length > 0 && budget > 0) {
    const next = path[0];
    const distance = Math.hypot(next.x - x, next.y - y);
    if (distance <= budget) {
      ({ x, y } = next);
      budget -= distance;
      path.shift();
    } else {
      x += ((next.x - x) / distance) * budget;
      y += ((next.y - y) / distance) * budget;
      budget = 0;
    }
  }

  return { ...actor, x, y, path };
};
