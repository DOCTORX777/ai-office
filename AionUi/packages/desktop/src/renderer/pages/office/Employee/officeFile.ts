/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/** The renderer's side of the office files. Outside the desktop app there is no file, only browser storage. */

import { ipcBridge } from '@/common';
import { isElectronDesktop } from '@renderer/utils/platform';

type Name = 'staff' | 'reports' | 'usage' | 'meetings';

export const loadOfficeFile = async (name: Name): Promise<string> => {
  if (!isElectronDesktop()) return '';
  try {
    return (await ipcBridge.application.readOfficeFile.invoke({ name })) ?? '';
  } catch (error) {
    console.warn('[office] could not read the saved file:', error);
    return '';
  }
};

// One write at a time, in order, so an older version can never land on top of a newer one.
let queue: Promise<unknown> = Promise.resolve();

export const saveOfficeFile = (name: Name, content: string): void => {
  if (!isElectronDesktop()) return;
  queue = queue
    .then(() => ipcBridge.application.writeOfficeFile.invoke({ name, content }))
    .catch((error: unknown) => console.warn('[office] could not save the file:', error));
};
