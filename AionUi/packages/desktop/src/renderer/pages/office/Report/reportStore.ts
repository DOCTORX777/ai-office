/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { useSyncExternalStore } from 'react';
import { loadOfficeFile, saveOfficeFile } from '../Employee/officeFile';
import { markReportRead, parseStoredReports, upsertReport } from './reportList';
import type { OfficeReport } from './reportTypes';

/**
 * Reports are kept on this computer only: in browser storage and in `Documents/AI OFFICE`. The first version
 * of the key is part of the name so a later format change can start clean instead of misreading old data.
 */
const STORAGE_KEY = 'ai-office:reports:v1';

let reports: readonly OfficeReport[] | null = null;
let fileRead = false;
const listeners = new Set<() => void>();

const readStorage = (): string | null => {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
};

const writeStorage = (value: readonly OfficeReport[]): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch (error) {
    // Storage can be blocked or full. The reports stay available until the app closes.
    console.warn('[office] could not save reports:', error);
  }
};

const getSnapshot = (): readonly OfficeReport[] => {
  if (reports === null) reports = parseStoredReports(readStorage());
  return reports;
};

const notify = (): void => listeners.forEach((listener) => listener());

/** Bring in what the file has and browser storage lost. Runs once, then keeps the file up to date. */
const mergeFile = (): void => {
  if (fileRead) return;
  fileRead = true;
  void loadOfficeFile('reports').then((raw) => {
    const current = getSnapshot();
    const missing = parseStoredReports(raw).filter((saved) => !current.some((item) => item.id === saved.id));
    if (missing.length === 0) return;
    reports = missing.reduce<readonly OfficeReport[]>((list, report) => upsertReport(list, report), current);
    writeStorage(reports);
    notify();
  });
};

const commit = (next: readonly OfficeReport[]): void => {
  reports = next;
  writeStorage(next);
  saveOfficeFile('reports', JSON.stringify(next, null, 2));
  notify();
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  mergeFile();
  return () => {
    listeners.delete(listener);
  };
};

export const addOfficeReport = (report: OfficeReport): void => {
  commit(upsertReport(getSnapshot(), report));
};

export const markOfficeReportRead = (id: string): void => {
  const current = getSnapshot();
  const next = markReportRead(current, id);
  if (next !== current) commit(next);
};

/** Reports of every employee, newest first. Re-renders when one arrives or is read. */
export const useOfficeReports = (): readonly OfficeReport[] =>
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
