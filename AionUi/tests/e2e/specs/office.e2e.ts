/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { execFileSync } from 'child_process';
import fs from 'fs';
import http from 'http';
import type { AddressInfo } from 'net';
import os from 'os';
import path from 'path';
import type { ElectronApplication, Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { goToGuid, httpDelete, httpGet, httpPost } from '../helpers';

/**
 * Office page: the pixel-art office, the employee list, the delivery reports and the layout at several sizes.
 *
 * Set E2E_OFFICE_SHOTS=<dir> to save a screenshot of each step.
 * Set E2E_OFFICE_LIVE=1 to also run a real, tiny task with an installed agent (uses a little of its quota).
 */

const SHOTS_DIR = process.env.E2E_OFFICE_SHOTS;
const LIVE = process.env.E2E_OFFICE_LIVE === '1';

const SIZES = [
  { name: 'wide', width: 1600, height: 900 },
  { name: 'laptop', width: 1280, height: 720 },
  { name: 'tablet', width: 900, height: 800 },
  { name: 'narrow', width: 640, height: 800 },
  { name: 'phone', width: 420, height: 800 },
] as const;

async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS_DIR) return;
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, `${name}.png`) });
}

async function resizeWindow(app: ElectronApplication, width: number, height: number): Promise<void> {
  await app.evaluate(
    ({ BrowserWindow }, size) => {
      const win = BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().startsWith('devtools://'));
      win?.setContentSize(size.width, size.height);
    },
    { width, height }
  );
}

/** A button of the Office | List switch. Scoped to the page: the sidebar also has an "Office" entry. */
function viewButton(page: Page, label: RegExp) {
  return page.locator('[data-testid="office-page"] .arco-radio-button').filter({ hasText: label });
}

async function openOffice(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.location.hash = '#/office';
  });
  await expect(page.locator('[data-testid="office-page"]')).toBeVisible({ timeout: 20_000 });
}

/** Share of the canvas that is not the empty background, so a blank or failed drawing is caught. */
async function drawnShare(page: Page): Promise<number> {
  return page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="office-scene"] canvas');
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return -1;
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let drawn = 0;
    for (let i = 0; i < data.length; i += 4) {
      // The empty background is #14161f.
      if (data[i] !== 0x14 || data[i + 1] !== 0x16 || data[i + 2] !== 0x1f) drawn += 1;
    }
    return drawn / (canvas.width * canvas.height);
  });
}

/** A stand-in for an API provider on this machine, answering every chat with the same word. */
async function mockProvider(answer: string): Promise<{ url: string; close: () => void }> {
  const server = http.createServer((request, response) => {
    request.resume();
    request.on('end', () => {
      if (!request.url?.includes('chat/completions')) {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ data: [{ id: 'mock-model' }] }));
        return;
      }
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      const chunk = (delta: object, finish_reason: string | null) =>
        `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', model: 'mock-model', choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
      response.write(chunk({ role: 'assistant', content: answer }, null));
      response.write(chunk({}, 'stop'));
      response.end('data: [DONE]\n\n');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}/v1`, close: () => server.close() };
}

test.describe('Office', () => {
  test('is reachable from the sidebar and draws the office', async ({ page }) => {
    await goToGuid(page);
    const entry = page.locator('[data-testid="sider-office-entry"]');
    await expect(entry).toBeVisible({ timeout: 20_000 });
    await entry.click();

    await expect(page.locator('[data-testid="office-page"]')).toBeVisible({ timeout: 20_000 });
    expect(await page.evaluate(() => window.location.hash)).toBe('#/office');

    await expect(page.locator('[data-testid="office-scene"]')).toBeVisible();
    await expect.poll(() => drawnShare(page), { timeout: 10_000 }).toBeGreaterThan(0.2);
    await shot(page, '01-office');
  });

  test('puts every installed agent in the office, and the boss in the boss room', async ({ page }) => {
    await openOffice(page);

    const desks = page.locator('[data-testid^="office-scene-desk-"]');
    await expect.poll(() => desks.count(), { timeout: 20_000 }).toBeGreaterThan(0);
    await expect(page.locator('[data-testid="office-scene-boss"]')).toBeVisible();

    // Everyone is reachable by keyboard and named for screen readers.
    const first = desks.first();
    await expect(first).toHaveAttribute('role', 'button');
    await expect(first).toHaveAttribute('tabindex', '0');
    expect(((await first.getAttribute('aria-label')) ?? '').length).toBeGreaterThan(2);

    // Nothing is working yet, so no status bubble is showing.
    await expect(page.locator('[data-testid^="office-scene-bubble-"]')).toHaveCount(0);
    await shot(page, '02-desks');
  });

  test('sends the free agents to the ping-pong table and tells who is in each sector', async ({ page }) => {
    await openOffice(page);
    await expect(page.locator('[data-testid="office-scene"]')).toHaveAttribute('data-art', 'ready');
    await expect(page.locator('[data-testid^="office-scene-desk-"][data-pose="play"]')).toHaveCount(2, {
      timeout: 30_000,
    });
    await expect(page.locator('[data-testid^="office-scene-desk-"][data-room="lounge"]').first()).toBeVisible();
    await page.waitForTimeout(800);
    await shot(page, '00-pingpong');

    await page.locator('[data-testid="office-sector-lounge"]').click();
    await expect(page.locator('[data-testid="office-sector-info"]')).toContainText(/Livre|Free/);
    await shot(page, '00-sector');
    await page.locator('[data-testid="office-sector-lounge"]').click();
  });

  test('switches between the office and the list, and remembers the choice', async ({ page }) => {
    await openOffice(page);

    await viewButton(page, /^(List|Lista)$/).click();
    await expect(page.locator('[data-testid="office-scene"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="office-employees"]')).toBeVisible();
    await shot(page, '03-list');

    await page.reload();
    await expect(page.locator('[data-testid="office-page"]')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-testid="office-employees"]')).toBeVisible();

    await viewButton(page, /^(Office|Escritório)$/).click();
    await expect(page.locator('[data-testid="office-scene"]')).toBeVisible();
  });

  test('opens the employee panel with a task box when a character is clicked', async ({ page }) => {
    await openOffice(page);

    await page
      .locator('[data-testid^="office-scene-desk-"]')
      .filter({ hasText: /Claude/ })
      .click();
    const panel = page.locator('[data-testid="office-employee-panel"]');
    await expect(panel).toBeVisible();

    // Nothing can be sent until a task is written.
    const send = panel.locator('[data-testid="office-task-send"]');
    await expect(send).toBeDisabled();
    await panel.locator('textarea').first().fill('something');
    await expect(send).toBeEnabled();
    await shot(page, '04-panel');
    await page.keyboard.press('Escape');
  });

  test('keeps the function given to an employee and shows it in the office', async ({ page }) => {
    await openOffice(page);
    const claude = page.locator('[data-testid^="office-scene-desk-"]').filter({ hasText: /Claude/ });

    await claude.click();
    await page.locator('[data-testid="office-role-input"]').fill('Revisor');
    await page.keyboard.press('Escape');
    await page.reload();

    await expect(claude).toHaveAttribute('title', /Revisor/, { timeout: 20_000 });
    await shot(page, '05-role');
  });

  for (const agent of [
    { name: 'Claude', model: /Haiku/ },
    { name: 'Codex', model: /GPT-6-Luna/i },
  ]) {
    test(`loads the models of ${agent.name} and runs a task on the chosen one`, async ({ page }) => {
      test.skip(!LIVE, 'Asking an agent for its models needs a signed-in agent.');
      test.setTimeout(240_000);
      await openOffice(page);
      const character = page.locator('[data-testid^="office-scene-desk-"]').filter({ hasText: new RegExp(agent.name) });
      await character.click();
      const panel = page.locator('[data-testid="office-employee-panel"]');

      await panel.locator('[data-testid="office-load-models"]').click();
      await expect(panel.locator('[data-testid="office-load-models"].arco-btn-loading')).toHaveCount(0, {
        timeout: 120_000,
      });
      await panel.locator('[data-testid="office-model-fields"] .arco-select').first().click();
      const option = page.locator('.arco-select-option').filter({ hasText: agent.model }).first();
      await expect(option).toBeVisible({ timeout: 20_000 });
      console.log('[office] models:', (await page.locator('.arco-select-option:visible').allInnerTexts()).join(' | '));
      await shot(page, `06-models-${agent.name}`);
      await option.click();

      await panel.locator('textarea').first().fill(`Reply with exactly the single word: ${agent.name.toLowerCase()}ok`);
      await panel.locator('[data-testid="office-task-send"]').click();
      await expect(panel).toBeHidden();

      const row = page
        .locator('[data-testid^="office-feed-"]')
        .filter({ hasText: `${agent.name.toLowerCase()}ok` })
        .first();
      await expect(row).toBeVisible({ timeout: 150_000 });
      await row.click();
      const report = page.locator('[data-testid="office-report"]');
      await expect(report).toBeVisible();
      await page.waitForTimeout(1500);
      await shot(page, `07-report-${agent.name}`);
      // The answer itself, not just the request echoed back.
      await expect
        .poll(
          () =>
            report.evaluate((root) =>
              Array.from(root.querySelectorAll('*'))
                .map((el) => el.shadowRoot?.textContent ?? '')
                .join(' ')
            ),
          { timeout: 20_000 }
        )
        .toContain(`${agent.name.toLowerCase()}ok`);
      console.log('[office] report:', (await report.innerText()).replace(/\s+/g, ' ').slice(0, 260));
      await page.locator('.arco-drawer-close-icon:visible').click();
      await expect(report).toBeHidden();
    });
  }

  test('hires a second employee on the same agent, renames it and removes it', async ({ page }) => {
    await openOffice(page);
    const characters = page.locator('[data-testid^="office-scene-desk-"]');
    const before = await characters.count();

    await page.locator('[data-testid="office-hire-button"]').click();
    const modal = page.locator('.arco-modal');
    await modal.locator('[data-testid="office-hire-name"]').fill('Revisora');
    await modal.locator('[data-testid="office-hire-agent"]').click();
    await page
      .locator('.arco-select-option')
      .filter({ hasText: /Claude/ })
      .first()
      .click();
    await shot(page, '08-hire');
    await modal.locator('.arco-btn-primary').click();

    // The new employee's panel opens straight away.
    const panel = page.locator('[data-testid="office-employee-panel"]');
    await expect(panel).toBeVisible();
    await expect(characters).toHaveCount(before + 1);
    await panel.locator('[data-testid="office-name-input"]').fill('Marina');
    await expect(characters.filter({ hasText: 'Marina' })).toHaveCount(1);
    await shot(page, '09-hired');

    await panel.locator('[data-testid="office-dismiss"]').click();
    await page.locator('.arco-popconfirm .arco-btn-primary').click();
    await expect(characters).toHaveCount(before);
  });

  test('continues a Claude Code chat that was started in the terminal', async ({ page }) => {
    test.skip(!LIVE, 'Needs a signed-in Claude Code.');
    test.setTimeout(240_000);
    // A throwaway session of our own, holding a word only that session knows.
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'office-resume-'));
    const word = `abacaxi${Date.now() % 100000}`;
    execFileSync('claude', ['-p', `Remember this code word: ${word}. Reply only with OK.`, '--model', 'haiku'], {
      cwd: folder,
      timeout: 120_000,
    });

    await openOffice(page);
    await page
      .locator('[data-testid^="office-scene-desk-"]')
      .filter({ hasText: /Claude/ })
      .first()
      .click();
    const panel = page.locator('[data-testid="office-employee-panel"]');
    await panel.locator('[data-testid="office-list-sessions"]').click();
    const sessions = panel.locator('[data-testid="office-session-select"]');
    await sessions.click();
    await page.keyboard.type(path.basename(folder));
    await page.locator('.arco-select-option:visible').first().click();
    await expect(page.getByText(/Conversa conectada|Chat connected/)).toBeVisible({ timeout: 30_000 });
    await shot(page, '24-connected');

    // The question does not contain the word: only the resumed session can answer it.
    await panel.locator('textarea').first().fill('What was the code word? Reply with the word only.');
    await panel.locator('[data-testid="office-task-send"]').click();
    await expect(panel).toBeHidden();

    const row = page.locator('[data-testid^="office-feed-"]').filter({ hasText: 'What was the code word' }).first();
    await expect(row).toBeVisible({ timeout: 150_000 });
    await row.click();
    const report = page.locator('[data-testid="office-report"]');
    await expect
      .poll(
        () =>
          report.evaluate((root) =>
            Array.from(root.querySelectorAll('*'))
              .map((el) => el.shadowRoot?.textContent ?? '')
              .join(' ')
          ),
        { timeout: 20_000 }
      )
      .toContain(word);
    await shot(page, '25-resumed');
    await page.locator('.arco-drawer-close-icon:visible').click();
    await expect(report).toBeHidden();
  });

  test('opens one of my Claude Code chats from the list, with its history', async ({ page }) => {
    test.skip(!LIVE, 'Needs a signed-in Claude Code.');
    test.setTimeout(240_000);
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'office-history-'));
    const word = `melancia${Date.now() % 100000}`;
    execFileSync('claude', ['-p', `Remember this code word: ${word}. Reply only with OK.`, '--model', 'haiku'], {
      cwd: folder,
      timeout: 120_000,
    });

    await openOffice(page);
    await page.locator('[data-testid="office-sessions-button"]').click();
    const list = page.locator('[data-testid="office-sessions"]');
    await list.locator('input').fill(path.basename(folder));
    await shot(page, '26-my-chats');
    await list.locator('[data-testid^="office-session-"]').first().click();

    // The app chat opens showing what was said in the terminal.
    await page.waitForFunction(() => /#\/conversation\//.test(window.location.hash), undefined, { timeout: 30_000 });
    // Both sides of the terminal chat are stored in the app chat...
    const conversationId = await page.evaluate(() => window.location.hash.split('/').pop());
    const stored = await httpGet<{ items: Array<{ type: string; position?: string; content: { content?: string } }> }>(
      page,
      `/api/conversations/${conversationId}/messages?limit=50&content_mode=full`
    );
    const texts = stored.items.filter((item) => item.type === 'text');
    console.log('[office] history:', JSON.stringify(texts.map((item) => [item.position, item.content.content])));
    expect(texts.some((item) => item.position === 'right' && item.content.content?.includes(word))).toBe(true);
    expect(texts.some((item) => item.position === 'left' && item.content.content?.includes('OK'))).toBe(true);
    // ...and are drawn in the message list, not just in the title of the chat.
    await expect(page.locator('[data-testid="message-text-right"]').filter({ hasText: word }).first()).toBeVisible({
      timeout: 60_000,
    });
    await shot(page, '27-history');
  });

  test('hires an employee that runs on an API key and gets its report', async ({ page }) => {
    test.setTimeout(240_000);
    // A stand-in for an API provider on this machine: the whole path runs without a real key.
    const answer = 'respostadaapi';
    const provider = http.createServer((request, response) => {
      request.resume();
      request.on('end', () => {
        if (!request.url?.includes('chat/completions')) {
          response.writeHead(200, { 'content-type': 'application/json' });
          response.end(JSON.stringify({ data: [{ id: 'mock-model' }] }));
          return;
        }
        response.writeHead(200, { 'content-type': 'text/event-stream' });
        const chunk = (delta: object, finish_reason: string | null) =>
          `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', model: 'mock-model', choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
        response.write(chunk({ role: 'assistant', content: answer }, null));
        response.write(chunk({}, 'stop'));
        response.end('data: [DONE]\n\n');
      });
    });
    await new Promise<void>((resolve) => provider.listen(0, '127.0.0.1', resolve));
    const { port } = provider.address() as AddressInfo;

    await openOffice(page);
    const created = await httpPost<{ id: string }>(page, '/api/providers', {
      platform: 'custom',
      name: 'Provedor de teste',
      base_url: `http://127.0.0.1:${port}/v1`,
      api_key: 'test-key',
      models: ['mock-model'],
    });
    try {
      await page.reload();
      await openOffice(page);
      await page.locator('[data-testid="office-hire-button"]').click();
      const modal = page.locator('.arco-modal');
      await modal.locator('[data-testid="office-hire-name"]').fill('Apiano');
      await modal.locator('[data-testid="office-hire-agent"]').click();
      await page.locator('.arco-select-option').filter({ hasText: /API/ }).first().click();
      await modal.locator('[data-testid="office-api-model-select"]').click();
      await page.locator('.arco-select-option').filter({ hasText: 'mock-model' }).first().click();
      await shot(page, '28-hire-api');
      await modal.locator('.arco-modal-footer .arco-btn-primary').click();

      const panel = page.locator('[data-testid="office-employee-panel"]');
      await panel.locator('textarea').first().fill('tarefa para a api');
      await panel.locator('[data-testid="office-task-send"]').click();
      await expect(panel).toBeHidden();

      const row = page.locator('[data-testid^="office-feed-"]').filter({ hasText: 'tarefa para a api' }).first();
      await expect(row).toBeVisible({ timeout: 120_000 });
      await expect(row).toContainText('Apiano');
      await row.click();
      const report = page.locator('[data-testid="office-report"]');
      await expect
        .poll(
          () =>
            report.evaluate((root) =>
              Array.from(root.querySelectorAll('*'))
                .map((el) => el.shadowRoot?.textContent ?? '')
                .join(' ')
            ),
          { timeout: 20_000 }
        )
        .toContain(answer);
      await shot(page, '29-api-report');
      await page.locator('.arco-drawer-close-icon:visible').click();
    } finally {
      await httpDelete(page, `/api/providers/${created.id}`);
      provider.close();
    }
  });

  test('keeps moving even when the computer has animations turned off', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openOffice(page);
    const picture = () =>
      page.evaluate(() =>
        document.querySelector<HTMLCanvasElement>('[data-testid="office-scene"] canvas')?.toDataURL()
      );

    const before = await picture();
    await expect.poll(picture, { timeout: 15_000 }).not.toBe(before);

    // The switch is the one thing that stops it.
    await page.locator('[data-testid="office-animate"]').click();
    await page.waitForTimeout(500);
    const still = await picture();
    await page.waitForTimeout(1500);
    expect(await picture()).toBe(still);
    await page.locator('[data-testid="office-animate"]').click();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  });

  test('saves the employees to a file and brings them back if the app storage is lost', async ({
    page,
    electronApp,
  }) => {
    await openOffice(page);
    const profile = await electronApp.evaluate(() => process.env.AIONUI_E2E_USER_DATA_DIR ?? '');
    const file = path.join(profile, 'AI OFFICE', 'escritorio.json');

    await page.locator('[data-testid^="office-scene-desk-"]').filter({ hasText: /Codex/ }).click();
    await page.locator('[data-testid="office-name-input"]').fill('Arquivado');
    await page.keyboard.press('Escape');
    await expect
      .poll(() => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''), { timeout: 10_000 })
      .toContain('Arquivado');

    await page.evaluate(() => localStorage.removeItem('ai-office:staff:v1'));
    await page.reload();
    await openOffice(page);
    const restored = page.locator('[data-testid^="office-scene-desk-"]').filter({ hasText: 'Arquivado' });
    await expect(restored).toHaveCount(1, { timeout: 20_000 });

    await restored.click();
    await page.locator('[data-testid="office-name-input"]').fill('Codex CLI');
    await page.keyboard.press('Escape');
  });

  test('lets reading and searching through without asking the boss', async ({ page, electronApp }) => {
    test.skip(!LIVE, 'Needs a signed-in Claude Code.');
    test.setTimeout(300_000);
    await resizeWindow(electronApp, 1440, 900);
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'office-read-'));
    fs.writeFileSync(path.join(folder, 'segredo.txt'), 'palavra: jabuticaba');
    const through: string[] = [];
    page.on('console', (message) => {
      if (message.text().includes('let through')) through.push(message.text());
    });

    await openOffice(page);
    const claude = page
      .locator('[data-testid^="office-scene-desk-"]')
      .filter({ hasText: /Claude/ })
      .first();
    await claude.click();
    const panel = page.locator('[data-testid="office-employee-panel"]');
    await panel.locator('[data-testid="office-chat-select"]').click();
    await page
      .locator('.arco-select-option')
      .filter({ hasText: /conversa nova|New chat/ })
      .first()
      .click();
    await panel.getByPlaceholder(/Vazio|Empty/).fill(os.tmpdir());
    await panel
      .locator('textarea')
      .first()
      .fill(
        `Using the PowerShell tool, run exactly: Get-Content "${path.join(folder, 'segredo.txt')}" | Select-String palavra. Then reply with only the word after "palavra:".`
      );
    await panel.locator('[data-testid="office-task-send"]').click();
    await expect(panel).toBeHidden();

    const row = page.locator('[data-testid^="office-feed-"]').filter({ hasText: 'Using the PowerShell tool' }).first();
    await expect(row).toBeVisible({ timeout: 150_000 });
    console.log('[office] let through:', JSON.stringify(through).slice(0, 400));
    // The report proves the command ran, and nobody was asked to allow it.
    await row.click();
    const report = page.locator('[data-testid="office-report"]');
    await expect
      .poll(
        () =>
          report.evaluate((root) =>
            Array.from(root.querySelectorAll('*'))
              .map((el) => el.shadowRoot?.textContent ?? '')
              .join(' ')
          ),
        { timeout: 20_000 }
      )
      .toContain('jabuticaba');
    await page.locator('.arco-drawer-close-icon:visible').click();
    await expect(page.locator('[data-testid="office-to-approve"]')).toHaveCount(0);
  });

  test('asks the boss before running a command, and runs it once approved', async ({ page, electronApp }) => {
    test.skip(!LIVE, 'Needs a signed-in Claude Code.');
    test.setTimeout(300_000);
    await resizeWindow(electronApp, 1440, 900);
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'office-approve-'));
    await openOffice(page);
    const claude = page
      .locator('[data-testid^="office-scene-desk-"]')
      .filter({ hasText: /Claude/ })
      .first();
    await claude.click();
    const panel = page.locator('[data-testid="office-employee-panel"]');
    // A new chat, so it runs in the folder of this test and not in an earlier conversation.
    await panel.locator('[data-testid="office-chat-select"]').click();
    await page
      .locator('.arco-select-option')
      .filter({ hasText: /conversa nova|New chat/ })
      .first()
      .click();
    await panel.getByPlaceholder(/Vazio|Empty/).fill(folder);
    await panel
      .locator('textarea')
      .first()
      .fill(
        'Run this exact PowerShell command and nothing else: Set-Content rascunho.tmp 1; Remove-Item rascunho.tmp; Set-Content pagina.html ok; Start-Sleep -Seconds 25'
      );
    await panel.locator('[data-testid="office-task-send"]').click();
    await expect(panel).toBeHidden();

    // The request reaches the boss: a button on top, and the boss's desk with the exact command.
    await expect(page.locator('[data-testid="office-to-approve"]')).toBeVisible({ timeout: 90_000 });
    await page.locator('[data-testid="office-scene-boss"]').click();
    const desk = page.locator('[data-testid="office-boss-desk"]');
    await expect(desk.locator('[data-testid="office-approval"]')).toContainText('Remove-Item', { timeout: 30_000 });
    await shot(page, '30-approval');
    await desk.locator('[data-testid="office-approve"]').click();

    // Approved: it goes back and sits at its desk to work.
    await page.locator('.arco-drawer-close-icon:visible').click();
    await expect(claude).toHaveAttribute('data-state', 'working', { timeout: 30_000 });
    await expect(claude).toHaveAttribute('data-walking', 'false', { timeout: 20_000 });
    await page.waitForTimeout(700);
    await shot(page, '32-working-at-desk');
    // The drawer that was just closed must be gone, or the click lands on it.
    await expect(desk).toBeHidden();
    await page.locator('[data-testid="office-scene-boss"]').click();
    await expect(desk).toBeVisible();

    await expect(page.locator('[data-testid="office-to-approve"]')).toHaveCount(0, { timeout: 90_000 });
    // The agent may ask again (another command, or a retry): the boss keeps deciding until the file is there.
    await expect
      .poll(
        async () => {
          const approve = desk.locator('[data-testid="office-approve"]').first();
          if (await approve.isVisible()) await approve.click().catch((): void => undefined);
          return fs.existsSync(path.join(folder, 'pagina.html'));
        },
        { timeout: 120_000, intervals: [2000] }
      )
      .toBe(true);
    // One line per employee, and the tokens of the task that just ran.
    const row = desk
      .locator('[data-testid="office-boss-row"]')
      .filter({ hasText: /Claude/ })
      .first();
    await expect(row).toContainText(/Terminou|Done/, { timeout: 90_000 });
    await expect(row).toContainText(/(hoje|today): [1-9]/, { timeout: 30_000 });
    console.log('[office] boss row:', (await row.innerText()).replace(/\s+/g, ' '));
    await shot(page, '31-boss-desk');
    await page.locator('.arco-drawer-close-icon:visible').click();
  });

  test('holds a meeting and brings the boss the decision in one sentence', async ({ page }) => {
    test.setTimeout(300_000);
    const answer = 'decidimosentregarsexta';
    const provider = await mockProvider(answer);
    await openOffice(page);
    const created = await httpPost<{ id: string }>(page, '/api/providers', {
      platform: 'custom',
      name: 'Provedor de reuniao',
      base_url: provider.url,
      api_key: 'test-key',
      models: ['mock-model'],
    });
    try {
      await page.reload();
      await openOffice(page);
      for (const name of ['Ana', 'Bruno']) {
        await page.locator('[data-testid="office-hire-button"]').click();
        const modal = page.locator('.arco-modal:visible');
        await modal.locator('[data-testid="office-hire-name"]').fill(name);
        await modal.locator('[data-testid="office-hire-agent"]').click();
        await page.locator('.arco-select-option:visible').filter({ hasText: /API/ }).first().click();
        await modal.locator('[data-testid="office-api-model-select"]').click();
        await page.locator('.arco-select-option:visible').filter({ hasText: 'mock-model' }).first().click();
        await modal.locator('.arco-modal-footer .arco-btn-primary').click();
        await expect(page.locator('[data-testid="office-employee-panel"]')).toBeVisible();
        await page.locator('.arco-drawer-close-icon:visible').click();
        await expect(page.locator('[data-testid="office-employee-panel"]')).toBeHidden();
      }

      await page.locator('[data-testid="office-meeting-button"]').click();
      const form = page.locator('[data-testid="office-meeting-form"]');
      await form.locator('textarea').fill('Quando entregar o pedido?');
      await form.locator('.arco-checkbox').filter({ hasText: 'Ana' }).click();
      await form.locator('.arco-checkbox').filter({ hasText: 'Bruno' }).click();
      await shot(page, '33-call-meeting');
      await page.locator('.arco-modal-footer .arco-btn-primary:visible').click();

      await expect
        .poll(() => page.locator('[data-testid^="office-scene-desk-"][data-room="meeting"]').count(), {
          timeout: 40_000,
        })
        .toBeGreaterThanOrEqual(1);
      await shot(page, '34-meeting');

      await page.locator('[data-testid="office-scene-boss"]').click();
      const decision = page.locator('[data-testid="office-decision"]').first();
      await expect(decision).toContainText(answer, { timeout: 180_000 });
      await decision.click();
      await expect(decision).toContainText('Quando entregar o pedido?');
      await shot(page, '35-decision');
      await page.locator('.arco-drawer-close-icon:visible').click();

      // Leave the office as it was.
      for (const name of ['Ana', 'Bruno']) {
        await page.locator('[data-testid^="office-scene-desk-"]').filter({ hasText: name }).click();
        await page.locator('[data-testid="office-dismiss"]').click();
        await page.locator('.arco-popconfirm .arco-btn-primary').click();
      }
    } finally {
      await httpDelete(page, `/api/providers/${created.id}`);
      provider.close();
    }
  });

  test('lets the boss choose their own name', async ({ page }) => {
    await openOffice(page);
    await page.locator('[data-testid="office-scene-boss"]').click();
    await page.locator('[data-testid="office-boss-name"]').fill('Alex');
    await page.locator('.arco-drawer-close-icon:visible').click();
    await page.reload();
    await openOffice(page);

    await expect(page.locator('[data-testid="office-scene-boss"]')).toContainText('Alex', { timeout: 20_000 });
    await page.waitForTimeout(1500);
    await shot(page, '36-boss');

    await page.locator('[data-testid="office-scene-boss"]').click();
    await page.locator('[data-testid="office-boss-name"]').fill('');
    await expect(page.locator('[data-testid="office-scene-boss"]')).toContainText(/Chefe|Boss/);
    await page.locator('.arco-drawer-close-icon:visible').click();
  });

  for (const size of SIZES) {
    test(`fits a ${size.name} window (${size.width}x${size.height}) without sideways scrolling`, async ({
      page,
      electronApp,
    }) => {
      await resizeWindow(electronApp, size.width, size.height);
      await openOffice(page);
      await page.waitForTimeout(600);

      // Nothing on the page may stick out of the panel that holds it (the panel clips, so this is what hides content).
      const stickingOut = await page.evaluate(() => {
        const root = document.querySelector('[data-testid="office-page"]');
        if (!root) return ['office page missing'];
        const box = root.getBoundingClientRect();
        const found: string[] = [];
        for (const el of root.querySelectorAll<HTMLElement>('*')) {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          if (rect.width === 0 || rect.height === 0 || style.display === 'none' || style.visibility === 'hidden')
            continue;
          if (rect.left < box.left - 1 || rect.right > box.right + 1) {
            found.push(
              `${el.tagName.toLowerCase()}[${(el.getAttribute('data-testid') ?? el.className ?? '').toString().slice(0, 40)}] ` +
                `${Math.round(rect.left)}..${Math.round(rect.right)} outside ${Math.round(box.left)}..${Math.round(box.right)}`
            );
          }
        }
        return found.slice(0, 8);
      });
      expect(stickingOut).toEqual([]);

      // A page too narrow for the picture shows the list instead; a wide enough one shows the picture within the window height.
      const layout = await page.evaluate(() => {
        const root = document.querySelector('[data-testid="office-page"]');
        const scene = document.querySelector('[data-testid="office-scene"]');
        return {
          pageWidth: root?.clientWidth ?? 0,
          hasScene: Boolean(scene),
          sceneHeight: scene?.getBoundingClientRect().height ?? 0,
          windowHeight: window.innerHeight,
        };
      });
      if (layout.pageWidth < 600) {
        expect(layout.hasScene).toBe(false);
        await expect(page.locator('[data-testid="office-employees"]')).toBeVisible();
      } else {
        expect(layout.hasScene).toBe(true);
        expect(layout.sceneHeight).toBeLessThanOrEqual(layout.windowHeight);
      }

      // Text must stay readable wherever the picture is shown.
      const smallest = await page.evaluate(() => {
        const sizes = Array.from(
          document.querySelectorAll<HTMLElement>('[data-testid="office-scene"] [data-testid^="office-scene-bubble-"]')
        ).map((el) => parseFloat(getComputedStyle(el).fontSize));
        return sizes.length > 0 ? Math.min(...sizes) : 99;
      });
      expect(smallest).toBeGreaterThanOrEqual(9);

      await shot(page, `10-${size.name}`);
    });
  }

  test.afterAll(async ({ electronApp }) => {
    await resizeWindow(electronApp, 1280, 800);
  });

  test.describe('with a real task', () => {
    test.skip(!LIVE, 'Set E2E_OFFICE_LIVE=1 to run a real task with an installed agent.');

    test('shows the agent working, then delivers a report to the boss', async ({ page, electronApp }) => {
      test.setTimeout(240_000);
      await resizeWindow(electronApp, 1440, 860);

      // The whole flow happens inside the office: click the character, write the task, send.
      await openOffice(page);
      await page
        .locator('[data-testid^="office-scene-desk-"]')
        .filter({ hasText: /Claude/ })
        .click();
      const panel = page.locator('[data-testid="office-employee-panel"]');
      await panel.locator('textarea').first().fill('Reply with exactly the single word: pong');
      await shot(page, '20-about-to-send');
      await panel.locator('[data-testid="office-task-send"]').click();
      await expect(panel).toBeHidden();

      // While the agent works its desk is marked and a bubble hangs over it.
      await expect
        .poll(() => page.locator('[data-testid^="office-scene-desk-"][data-state="working"]').count(), {
          timeout: 60_000,
        })
        .toBeGreaterThan(0);
      // Nothing floats over somebody who is working: the screen at the desk shows it.
      await expect(page.locator('[data-testid^="office-scene-bubble-"]')).toHaveCount(0);
      await shot(page, '21-working');

      // When it finishes, the desk calms down and a delivery arrives.
      await expect
        .poll(() => page.locator('[data-testid^="office-scene-desk-"][data-state="working"]').count(), {
          timeout: 120_000,
        })
        .toBe(0);
      const feedRow = page.locator('[data-testid^="office-feed-"]').first();
      await expect(feedRow).toBeVisible({ timeout: 30_000 });
      await expect(feedRow).toContainText('pong');
      // The delivery counts as unread until the boss opens it.
      await expect(page.locator('[data-testid="office-unread-count"]')).toBeVisible();
      await shot(page, '22-delivered');

      // Opening it shows the request and the result.
      await feedRow.click();
      const report = page.locator('[data-testid="office-report"]');
      await expect(report).toBeVisible();
      await expect(report).toContainText('Reply with exactly the single word: pong');
      await expect(report).toContainText(/pong/i);
      await shot(page, '23-report');

      // Reading it clears the unread mark.
      await page.keyboard.press('Escape');
      // The delivery just opened is no longer unread; others from earlier tasks may still be.
      await expect
        .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('ai-office:reports:v1') ?? '[]')[0]?.read))
        .toBe(true);
    });
  });
});
