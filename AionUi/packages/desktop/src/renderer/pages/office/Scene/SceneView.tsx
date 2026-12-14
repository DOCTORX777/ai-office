/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { Popover } from '@arco-design/web-react';
import type { OfficeDeskState } from '../officeRoster';
import { createActor, mustYield, planTargets, retarget, stepActor } from './actors';
import type { Actor } from './actors';
import officeArt from './art/office.webp';
import bossArt from './art/boss.png';
import { CHARACTER_HEIGHT, drawCharacter } from './characters';
import { BOSS_SEAT, DESK_SPOTS, MAP_HEIGHT, MAP_WIDTH, SIGNS, roomAt } from './officeMap';
import type { Cover, RoomId } from './officeMap';
import { appearanceFor, hashSeed } from './palette';
import { drawBall, drawBossPapers, drawDeskIdentity, drawDevices, drawInUse, drawLights, drawScreens } from './scenery';
import styles from './SceneView.module.css';

/** One employee as the view needs to show it. Texts arrive already translated. */
export type SceneDeskView = {
  key: string;
  name: string;
  /** Function of the employee in the office, shown after the name. */
  role?: string;
  /** Anything stable about the employee, so the same person always looks the same. */
  seed: string;
  state: OfficeDeskState;
  unread: boolean;
  inTeam: boolean;
  /** Taking part in a meeting. */
  meeting?: boolean;
  /** Its own workstation. */
  desk?: number;
  /** Color of its tie: the AI it runs on. */
  tie: string;
  /** Text of the status bubble above the character; none means no bubble. */
  bubble?: string;
  ariaLabel: string;
  onOpen: () => void;
};

/** What a sector shows when its sign is clicked. */
export type SectorView = { name: string; lines: readonly string[] };

type Props = {
  desks: readonly SceneDeskView[];
  /** Reports the boss has not read yet; shown as papers on the boss desk. */
  unreadReports: number;
  sectors: Record<Exclude<RoomId, 'hall'>, SectorView>;
  emptySector: string;
  bossName: string;
  bossAriaLabel: string;
  onBossOpen: () => void;
  /** Characters walk and move; off keeps a still picture with everyone already in place. */
  animate: boolean;
};

const FRAME_MS = 1000 / 15;

const BUBBLE_CLASS: Partial<Record<OfficeDeskState, string>> = {
  waiting: styles.bubbleWaiting,
  error: styles.bubbleError,
};

const percentX = (x: number): string => `${(x / MAP_WIDTH) * 100}%`;
const percentY = (y: number): string => `${(y / MAP_HEIGHT) * 100}%`;

/** Where the boss and the chair go, in the picture: centred on the desk, down to the top of the monitor. */
const BOSS_BOX = { x: 298, y: 132, width: 69, height: 66 };

/** Sign over the head; only what needs the boss gets one, so the picture stays clean. */
const BADGE: Partial<Record<OfficeDeskState, string>> = { waiting: '!', error: '✕' };

const onActivate =
  (action: () => void) =>
  (event: React.KeyboardEvent): void => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      action();
    }
  };

/** Paint again the part of the scenery that stands in front of somebody. */
const coverWith = (ctx: CanvasRenderingContext2D, art: CanvasImageSource, area: Cover): void => {
  ctx.drawImage(art, area.x, area.y, area.width, area.height, area.x, area.y, area.width, area.height);
};

/**
 * The office seen from above: a painted floor plan with the agents walking through it. The picture is a
 * canvas; names, bubbles and click areas are real HTML that follows each character, so text stays sharp.
 */
const SceneView: React.FC<Props> = ({
  desks,
  unreadReports,
  sectors,
  emptySector,
  bossName,
  bossAriaLabel,
  onBossOpen,
  animate,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const actorsRef = useRef(new Map<string, Actor>());
  const nodesRef = useRef(new Map<string, HTMLDivElement>());
  const propsRef = useRef({ desks, unreadReports });
  const renderRef = useRef<() => void>(() => undefined);
  const artRef = useRef<HTMLImageElement | null>(null);
  const bossRef = useRef<HTMLImageElement | null>(null);
  const [artReady, setArtReady] = useState(false);

  useEffect(() => {
    const image = new Image();
    image.addEventListener('load', () => {
      artRef.current = image;
      setArtReady(true);
      renderRef.current();
    });
    image.src = officeArt;
    const avatar = new Image();
    avatar.addEventListener('load', () => {
      bossRef.current = avatar;
      renderRef.current();
    });
    avatar.src = bossArt;
  }, []);

  useEffect(() => {
    propsRef.current = { desks, unreadReports };
    renderRef.current();
  }, [desks, unreadReports]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d') ?? null;
    const still = !animate;
    let last = performance.now();

    const render = (): void => {
      const now = performance.now();
      // A hidden or throttled window must not make everyone jump across the office when it comes back.
      const seconds = Math.min((now - last) / 1000, 0.2);
      last = now;
      const tick = still ? 0 : Math.floor(now / 130);
      const actors = actorsRef.current;
      const current = propsRef.current;
      const targets = planTargets(current.desks, still ? 0 : Date.now());

      const moved: Actor[] = [];
      current.desks.forEach((desk, index) => {
        const known = actors.get(desk.key);
        let actor = !known || still ? createActor(targets[index]) : retarget(known, targets[index]);
        if (!mustYield(actor, moved)) actor = stepActor(actor, seconds);
        actors.set(desk.key, actor);
        moved.push(actor);

        const node = nodesRef.current.get(desk.key);
        if (node) {
          node.style.left = percentX(actor.x);
          node.style.top = percentY(actor.y);
          node.dataset.walking = String(actor.path.length > 0);
          node.dataset.room = roomAt(actor);
          node.dataset.pose = actor.path.length > 0 ? 'walk' : actor.target.pose;
          node.style.zIndex = String(Math.round(actor.y));
        }
      });

      const art = artRef.current;
      if (!ctx || !art) return;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(art, 0, 0, MAP_WIDTH, MAP_HEIGHT);
      drawDevices(ctx, tick);
      current.desks.forEach((desk) => {
        if (desk.desk !== undefined) {
          drawDeskIdentity(ctx, desk.desk, desk.tie, hashSeed(desk.seed));
        }
      });

      const arrived = current.desks
        .map((desk, index) => ({ desk, actor: moved[index] }))
        .filter(({ actor }) => actor.path.length === 0);
      const stateAt = (spot: { x: number; y: number }): OfficeDeskState | undefined =>
        arrived.find(({ actor }) => actor.target.spot.x === spot.x && actor.target.spot.y === spot.y)?.desk.state;
      drawScreens(ctx, DESK_SPOTS.map(stateAt), tick);
      arrived.forEach(({ actor }) => {
        const { activity, object } = actor.target.spot;
        if (activity && object) drawInUse(ctx, activity, object, tick);
      });

      // The boss's avatar, breathing slowly, behind the desk.
      const avatar = bossRef.current;
      if (avatar) {
        const breathe = tick % 18 < 4 ? -1 : 0;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(avatar, BOSS_BOX.x, BOSS_BOX.y + breathe, BOSS_BOX.width, BOSS_BOX.height - breathe);
        ctx.imageSmoothingEnabled = false;
      }
      drawBossPapers(ctx, current.unreadReports);

      current.desks
        .map((desk, index) => ({ desk, actor: moved[index] }))
        .toSorted((a, b) => a.actor.y - b.actor.y)
        .forEach(({ desk, actor }) => {
          const [next] = actor.path;
          const { spot } = actor.target;
          let { facing } = spot;
          if (next) {
            const dx = next.x - actor.x;
            const dy = next.y - actor.y;
            facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
          }
          drawCharacter(ctx, actor.x, actor.y, appearanceFor(desk.seed, desk.tie, desk.desk), {
            facing,
            pose: next ? 'walk' : actor.target.pose,
            seated: !next && spot.seated,
            tick,
          });
          // The chair back or the table in front of somebody who has sat down.
          if (!next && spot.cover) coverWith(ctx, art, spot.cover);
        });

      const players = arrived.filter(({ actor }) => actor.target.pose === 'play').length;
      drawBall(ctx, still ? 0 : now, players);
      drawLights(ctx, tick);
    };

    renderRef.current = render;
    render();
    if (still) return undefined;

    const timer = setInterval(() => {
      if (!document.hidden) render();
    }, FRAME_MS);
    return () => clearInterval(timer);
  }, [animate]);

  return (
    <div className={styles.stage} data-testid='office-scene' data-art={artReady ? 'ready' : 'loading'}>
      <canvas ref={canvasRef} className={styles.canvas} width={MAP_WIDTH} height={MAP_HEIGHT} aria-hidden='true' />

      {(Object.keys(sectors) as (keyof typeof sectors)[]).map((room) => (
        <Popover
          key={room}
          trigger='click'
          position='top'
          title={sectors[room].name}
          content={
            <div className='max-w-280px text-12px' data-testid='office-sector-info'>
              {sectors[room].lines.length === 0
                ? emptySector
                : sectors[room].lines.map((line) => <div key={line}>{line}</div>)}
            </div>
          }
        >
          <div
            role='button'
            tabIndex={0}
            aria-label={sectors[room].name}
            title={sectors[room].name}
            className={styles.sign}
            style={{
              left: percentX(SIGNS[room].x),
              top: percentY(SIGNS[room].y),
              width: percentX(SIGNS[room].width),
              height: percentY(SIGNS[room].height),
            }}
            data-testid={`office-sector-${room}`}
          />
        </Popover>
      ))}

      <div
        role='button'
        tabIndex={0}
        aria-label={bossAriaLabel}
        className={styles.boss}
        style={{ left: percentX(BOSS_SEAT.x), top: percentY(BOSS_SEAT.y + 14) }}
        onClick={onBossOpen}
        onKeyDown={onActivate(onBossOpen)}
        data-testid='office-scene-boss'
      >
        <div className={classNames(styles.tag, styles.tagBoss)}>
          <span aria-hidden='true'>♛ </span>
          {bossName}
        </div>
      </div>

      {desks.map((desk) => (
        <div
          key={desk.key}
          ref={(node) => {
            if (node) nodesRef.current.set(desk.key, node);
            else nodesRef.current.delete(desk.key);
          }}
          role='button'
          tabIndex={0}
          aria-label={desk.ariaLabel}
          title={[desk.name, desk.role, desk.bubble].filter(Boolean).join(' · ')}
          className={styles.actor}
          style={{ '--character-height': CHARACTER_HEIGHT / MAP_HEIGHT } as React.CSSProperties}
          onClick={desk.onOpen}
          onKeyDown={onActivate(desk.onOpen)}
          data-testid={`office-scene-desk-${desk.key}`}
          data-state={desk.state}
        >
          {BADGE[desk.state] && (
            <div
              className={classNames(styles.badge, BUBBLE_CLASS[desk.state])}
              data-testid={`office-scene-bubble-${desk.key}`}
              title={desk.bubble}
            >
              {BADGE[desk.state]}
            </div>
          )}
          <div className={styles.tag}>
            <span className={styles.dot} style={{ background: desk.tie }} />
            {desk.name}
          </div>
        </div>
      ))}
    </div>
  );
};

export default SceneView;
