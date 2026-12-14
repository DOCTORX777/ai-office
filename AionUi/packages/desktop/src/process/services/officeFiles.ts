/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * The office's own data kept in plain files the user can see and copy, so hiring and configuring employees
 * is not lost with the app's browser storage. Every save keeps the previous version and one copy per day.
 */

import { copyFile, mkdir, readFile, rename, writeFile } from 'fs/promises';
import path from 'path';

const FILES = { staff: 'escritorio.json', reports: 'relatorios.json', usage: 'consumo.json', meetings: 'reunioes.json' } as const;

export type OfficeFileName = keyof typeof FILES;

/** `Documents/AI OFFICE`; automated tests use their throwaway profile instead of the real documents. */
export const officeFolder = (documents: string, testProfile: string | undefined): string =>
  testProfile ? path.join(testProfile, 'AI OFFICE') : path.join(documents, 'AI OFFICE');

const fileIn = (folder: string, name: OfficeFileName): string => {
  if (!Object.hasOwn(FILES, name)) throw new Error('unknown office file');
  return path.join(folder, FILES[name]);
};

/** Content of a saved file, or empty when there is none yet. */
export const readOfficeFile = async (folder: string, name: OfficeFileName): Promise<string> =>
  readFile(fileIn(folder, name), 'utf8').catch((error: NodeJS.ErrnoException): string => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });

export const writeOfficeFile = async (
  folder: string,
  name: OfficeFileName,
  content: string,
  today: string = new Date().toISOString().slice(0, 10)
): Promise<void> => {
  const file = fileIn(folder, name);
  const backups = path.join(folder, 'copias');
  await mkdir(backups, { recursive: true });
  // The first save of a day keeps how things were before it; later saves do not overwrite that copy.
  await copyFile(file, path.join(backups, `${today}-${FILES[name]}`), 1).catch((): void => undefined);
  await copyFile(file, `${file}.anterior`).catch((): void => undefined);
  // Written aside and renamed, so a crash never leaves half a file.
  await writeFile(`${file}.novo`, content, 'utf8');
  await rename(`${file}.novo`, file);
};
