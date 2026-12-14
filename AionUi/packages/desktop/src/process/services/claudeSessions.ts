/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * The Claude Code conversations started outside the app, so an office employee can pick one up.
 * Read-only: only the session files under `~/.claude/projects` are opened, never credentials.
 */

import type { Dirent } from 'fs';
import { open, readFile, readdir, stat } from 'fs/promises';
import os from 'os';
import path from 'path';
import type { IClaudeMessage, IClaudeSession } from '@/common/adapter/ipcBridge';

const SESSION_FILE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/i;
/** How much of the start and end of a session file is read; files can be many megabytes. */
const CHUNK_BYTES = 128 * 1024;
const MAX_SESSIONS = 100;
/** Files up to this size are searched whole for the name the user gave the session. */
const MAX_SEARCH_BYTES = 40 * 1024 * 1024;
/** The history copied into a chat is capped by count and by total size (the request has to fit). */
const MAX_MESSAGES = 600;
const MAX_MESSAGE_CHARS = 20_000;
const MAX_HISTORY_CHARS = 700_000;
const MAX_TITLE = 90;

type SessionRecord = {
  type?: unknown;
  cwd?: unknown;
  aiTitle?: unknown;
  customTitle?: unknown;
  timestamp?: unknown;
  isCompactSummary?: unknown;
  isVisibleInTranscriptOnly?: unknown;
  isSidechain?: unknown;
  isMeta?: unknown;
  message?: { content?: unknown };
};

const parseLine = (line: string): SessionRecord | null => {
  try {
    const value: unknown = JSON.parse(line);
    return typeof value === 'object' && value !== null ? (value as SessionRecord) : null;
  } catch {
    return null;
  }
};

/** What the user typed, skipping the tool results and injected blocks that are also stored as "user". */
const typedText = (record: SessionRecord): string => {
  if (record.type !== 'user' || record.isMeta || record.isSidechain) return '';
  const content = record.message?.content;
  const text = typeof content === 'string' ? content : '';
  return text.startsWith('<') ? '' : text.replace(/\s+/g, ' ').trim();
};

const lastString = (records: readonly SessionRecord[], key: 'aiTitle' | 'customTitle'): string | undefined =>
  records.map((record) => record[key]).findLast((value): value is string => typeof value === 'string');

/** Folder and title of a session, from some of its lines. A name the user gave it wins. */
export const describeSession = (lines: readonly string[]): { cwd: string; title: string } => {
  const records = lines.map(parseLine).filter((record) => record !== null);
  const cwd = records.map((record) => record.cwd).find((value): value is string => typeof value === 'string') ?? '';
  const title =
    lastString(records, 'customTitle') || lastString(records, 'aiTitle') || records.map(typedText).find(Boolean) || '';
  return { cwd, title: title.slice(0, MAX_TITLE) };
};

/** The rename record can sit anywhere in a long file, so it is searched for separately. */
const findRename = async (file: string, size: number): Promise<string[]> => {
  if (size <= CHUNK_BYTES * 2 || size > MAX_SEARCH_BYTES) return [];
  const text = await readFile(file, 'utf8');
  const at = text.lastIndexOf('"type":"custom-title"');
  if (at === -1) return [];
  const end = text.indexOf('\n', at);
  return [text.slice(text.lastIndexOf('\n', at) + 1, end === -1 ? undefined : end)];
};

const readLines = async (file: string, size: number): Promise<string[]> => {
  const handle = await open(file, 'r');
  try {
    const read = async (position: number): Promise<string> => {
      const buffer = Buffer.alloc(Math.min(CHUNK_BYTES, size - position));
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, position);
      return buffer.toString('utf8', 0, bytesRead);
    };
    const head = await read(0);
    const tail = size > CHUNK_BYTES ? await read(size - CHUNK_BYTES) : '';
    return `${head}\n${tail}`.split('\n');
  } finally {
    await handle.close();
  }
};

/** Sessions the app itself created are already listed as its conversations. */
const isAppSession = (cwd: string): boolean => cwd.includes('aionui-conversations') || cwd.includes('aionui-e2e');

export const listClaudeSessions = async (
  root: string = path.join(os.homedir(), '.claude', 'projects')
): Promise<IClaudeSession[]> => {
  const projects = await readdir(root, { withFileTypes: true }).catch((): Dirent[] => []);

  const perProject = await Promise.all(
    projects
      .filter((entry) => entry.isDirectory() && !entry.name.includes('aionui'))
      .map(async (entry) => {
        const folder = path.join(root, entry.name);
        const names = await readdir(folder).catch((): string[] => []);
        return Promise.all(
          names.map(async (name) => {
            const id = SESSION_FILE.exec(name)?.[1];
            if (!id) return null;
            const file = path.join(folder, name);
            const info = await stat(file).catch((): null => null);
            return info ? { id, file, size: info.size, updated_at: info.mtimeMs } : null;
          })
        );
      })
  );

  const newest = perProject
    .flat()
    .filter((item) => item !== null)
    .toSorted((a, b) => b.updated_at - a.updated_at)
    .slice(0, MAX_SESSIONS);

  const described = await Promise.all(
    newest.map(async ({ id, file, size, updated_at }) => {
      const lines = await readLines(file, size).catch((): string[] => []);
      lines.push(...(await findRename(file, size).catch((): string[] => [])));
      return { id, updated_at, ...describeSession(lines) };
    })
  );

  // Without a folder the session cannot be resumed; without any text there is nothing to recognise it by.
  return described.filter((session) => session.cwd && session.title && !isAppSession(session.cwd));
};

/** Text of a message as it was shown in the terminal; tool calls, tool results and injected blocks are not. */
const shownText = (record: SessionRecord): string => {
  if (record.isMeta || record.isSidechain || record.isCompactSummary || record.isVisibleInTranscriptOnly) return '';
  if (record.type !== 'user' && record.type !== 'assistant') return '';
  const content = record.message?.content;
  const blocks =
    typeof content === 'string' ? [{ type: 'text', text: content }] : Array.isArray(content) ? content : [];
  return blocks
    .map((block) => (block as { type?: unknown; text?: unknown }) ?? {})
    .filter((block) => block.type === 'text' && typeof block.text === 'string')
    .map((block) => (block.text as string).trim())
    .filter((text) => text && !(record.type === 'user' && text.startsWith('<')))
    .join('\n\n');
};

/** The conversation in a session file, oldest first, keeping the newest when it is too long to copy. */
export const readTranscript = (lines: readonly string[]): IClaudeMessage[] => {
  const messages: IClaudeMessage[] = [];
  for (const record of lines.map(parseLine)) {
    if (!record) continue;
    const text = shownText(record);
    const created_at = typeof record.timestamp === 'string' ? Date.parse(record.timestamp) : Number.NaN;
    if (!text || Number.isNaN(created_at)) continue;
    const role = record.type === 'user' ? 'user' : 'assistant';
    messages.push({ role, content: text.slice(0, MAX_MESSAGE_CHARS), created_at });
  }

  let total = 0;
  let first = messages.length;
  while (first > 0 && messages.length - first < MAX_MESSAGES) {
    total += messages[first - 1].content.length;
    if (total > MAX_HISTORY_CHARS) break;
    first -= 1;
  }
  return messages.slice(first);
};

/** History of one session, found by its id in any project folder. */
export const readClaudeHistory = async (
  id: string,
  root: string = path.join(os.homedir(), '.claude', 'projects')
): Promise<IClaudeMessage[]> => {
  // The id becomes part of a path, so only the exact id shape is accepted.
  if (!SESSION_FILE.test(`${id}.jsonl`)) return [];
  const projects = await readdir(root, { withFileTypes: true }).catch((): Dirent[] => []);
  const texts = await Promise.all(
    projects
      .filter((entry) => entry.isDirectory())
      .map((entry) => readFile(path.join(root, entry.name, `${id}.jsonl`), 'utf8').catch((): string => ''))
  );
  return readTranscript((texts.find(Boolean) ?? '').split('\n'));
};
