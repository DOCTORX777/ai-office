import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { officeFolder, readOfficeFile, writeOfficeFile } from '@process/services/officeFiles';
import type { OfficeFileName } from '@process/services/officeFiles';

let folder: string;

beforeAll(async () => {
  folder = await fs.mkdtemp(path.join(os.tmpdir(), 'office-files-'));
});

afterAll(async () => {
  await fs.rm(folder, { recursive: true, force: true });
});

describe('the office files', () => {
  it('are empty before the first save', async () => {
    expect(await readOfficeFile(folder, 'reports')).toBe('');
  });

  it('keep the previous version and how the day started', async () => {
    await writeOfficeFile(folder, 'staff', 'one', '2026-01-01');
    await writeOfficeFile(folder, 'staff', 'two', '2026-01-01');
    await writeOfficeFile(folder, 'staff', 'three', '2026-01-01');

    const read = (...parts: string[]) => fs.readFile(path.join(folder, ...parts), 'utf8');
    expect([await readOfficeFile(folder, 'staff'), await read('escritorio.json.anterior')]).toEqual(['three', 'two']);
    expect(await read('copias', '2026-01-01-escritorio.json')).toBe('one');
  });

  it('refuse any name that is not one of the office files', async () => {
    await expect(writeOfficeFile(folder, '..\\x' as OfficeFileName, 'x')).rejects.toThrow('unknown office file');
  });

  it('stay out of the real documents during automated tests', () => {
    expect(officeFolder('D:\\Docs', 'T:\\profile')).toBe(path.join('T:\\profile', 'AI OFFICE'));
  });
});
