/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import classNames from 'classnames';
import styles from './SceneView.module.css';

export type LogLineView = {
  id: number;
  time: string;
  who: string;
  /** Color of the agent's name, so each agent is easy to follow down the log. */
  color: string;
  text: string;
  tone: 'info' | 'warn' | 'error';
};

type FrameProps = { title: string; className: string; children: React.ReactNode };

/** The chrome of a small desktop window: a title bar with inert buttons, over a dark body. */
const WindowFrame: React.FC<FrameProps> = ({ title, className, children }) => (
  <div className={classNames(styles.window, className)}>
    <div className={styles.windowBar}>
      <span>{title}</span>
    </div>
    <div className={styles.windowBody}>{children}</div>
  </div>
);

const TONE_CLASS: Record<LogLineView['tone'], string | undefined> = {
  info: undefined,
  warn: styles.logWarn,
  error: styles.logError,
};

type LogProps = {
  title: string;
  emptyText: string;
  lines: readonly LogLineView[];
};

/** What the agents are doing, one line each, newest at the bottom, like a terminal. */
export const OfficeLogWindow: React.FC<LogProps> = ({ title, emptyText, lines }) => (
  <WindowFrame title={title} className={styles.logWindow}>
    <div data-testid='office-log'>
      {lines.length === 0 ? (
        <div className={styles.logEmpty}>{emptyText}</div>
      ) : (
        lines.map((line) => (
          <div key={line.id} className={classNames(styles.logLine, TONE_CLASS[line.tone])}>
            <span className={styles.logTime}>{line.time}</span>
            <span className={styles.logWho} style={{ color: line.color }}>
              {line.who}:
            </span>
            <span className={styles.logText}>{line.text}</span>
          </div>
        ))
      )}
    </div>
  </WindowFrame>
);

export type TeamRow = {
  key: string;
  name: string;
  /** Model and function, already put together by the caller. */
  detail: string;
  state: string;
  tone: 'info' | 'warn' | 'error' | 'busy';
  onOpen: () => void;
};

const TEAM_TONE_CLASS: Record<TeamRow['tone'], string | undefined> = {
  info: undefined,
  busy: styles.teamBusy,
  warn: styles.logWarn,
  error: styles.logError,
};

/** Who works here, on which model and what each one is doing; a click opens that employee. */
export const OfficeTeamWindow: React.FC<{ title: string; rows: readonly TeamRow[] }> = ({ title, rows }) => (
  <WindowFrame title={title} className={styles.panelWindow}>
    <div data-testid='office-team'>
      {rows.map((row) => (
        <div
          key={row.key}
          role='button'
          tabIndex={0}
          className={styles.teamRow}
          onClick={row.onOpen}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            row.onOpen();
          }}
        >
          <div className={styles.panelRow}>
            <span className={styles.logWho}>{row.name}</span>
            <span className={TEAM_TONE_CLASS[row.tone]}>{row.state}</span>
          </div>
          <div className={styles.teamDetail}>{row.detail}</div>
        </div>
      ))}
    </div>
  </WindowFrame>
);

export type PanelRow = { label: string; value: string; warn?: boolean };

type PanelProps = {
  title: string;
  chartLabel: string;
  rows: readonly PanelRow[];
  /** How many agents were working at each sample, oldest first. */
  history: readonly number[];
};

const CHART_WIDTH = 100;
const CHART_HEIGHT = 30;

/** Points of the line chart. Always at least two, so a single sample still draws a line. */
export const chartPoints = (history: readonly number[]): string => {
  const samples = history.length >= 2 ? history : [0, ...history, ...(history.length === 0 ? [0] : [])];
  const peak = Math.max(1, ...samples);
  return samples
    .map((value, index) => {
      const x = (index / (samples.length - 1)) * CHART_WIDTH;
      const y = CHART_HEIGHT - 2 - (value / peak) * (CHART_HEIGHT - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
};

/** A few live numbers and a small chart of how many agents were working lately. */
export const OfficePanelWindow: React.FC<PanelProps> = ({ title, chartLabel, rows, history }) => (
  <WindowFrame title={title} className={styles.panelWindow}>
    <div data-testid='office-panel'>
      {rows.map((row) => (
        <div key={row.label} className={styles.panelRow}>
          <span>{row.label}</span>
          <span className={classNames(styles.panelValue, row.warn && styles.panelValueWarn)}>{row.value}</span>
        </div>
      ))}
      <svg
        className={styles.chart}
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        preserveAspectRatio='none'
        role='img'
        aria-label={chartLabel}
      >
        <polyline
          points={chartPoints(history)}
          fill='none'
          stroke='#7dffa8'
          strokeWidth='1.4'
          vectorEffect='non-scaling-stroke'
        />
      </svg>
      <div className={styles.chartLabel}>{chartLabel}</div>
    </div>
  </WindowFrame>
);
