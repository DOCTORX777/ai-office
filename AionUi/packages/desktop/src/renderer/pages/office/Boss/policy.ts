/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * What an agent may do without asking the boss. The boss wants to decide only what reaches a client (a
 * message going out) and the choices; working with files, scripts and connectors must not stop anybody.
 *
 * So everything goes ahead except what is recognised as sending, deleting, publishing or reading a
 * credential. It reads the request, not the inside of a script file: an employee whose every action has to
 * be seen is set to "ask always".
 */

export type ToolRequest = {
  /** Tool asking, such as `Read`, `PowerShell` or `mcp__whatsapp__send_message`. */
  tool: string;
  /** Command or target, as far as it is known. */
  detail: string;
};

/** Built-in tools of the agents. An unknown one (such as leaving plan mode) is a decision for the boss. */
const SAFE_TOOLS =
  /^(read|glob|grep|ls|list|search|websearch|webfetch|toolsearch|edit|write|multiedit|notebookedit|todowrite|read file|search files|skill|task|agent|bashoutput)$/i;

/** Connector actions that reach somebody or remove something. */
const RISKY_CONNECTOR =
  /send|enviar|reply|forward|post_?message|publish|delete|remove|trash|create_event|update_event/i;

const SHELL_TOOLS = /^(bash|powershell|shell|execute|run command|terminal)$/i;

/** Anything in a command that makes a message leave. */
const SENDS = [
  /api\/send/i,
  /send_?(message|file|audio|mail|text|media)/i,
  /smtplib|\.send(mail)?\s*\(|send-mailmessage/i,
  // Sending helpers and switches, in either language: enviar_bridge(...), --enviar, "enviar": {...}.
  /\benviar\w*\s*\(|--enviar\b|["']enviar["']\s*:/i,
  /\bimport\b[^\n;]*\benviar/i,
  /\bnode\b[^\n;|]*(enviar|send)/i,
  // Running a program whose name says it sends.
  /\b(python|py|python3)(\.exe)?["']?\s[^\n;|]*(send|enviar)\w*\.py(?![^\n;|]*--(help|validate|list)\b)/i,
  /start-scheduledtask|schtasks(\.exe)?\s+\/run/i,
];

/** Removing, publishing, running what was just downloaded, or opening a credential. */
const DESTROYS = [
  /(^|[\s;|&{(])(rm|rmdir|del|rd|erase|ri|remove-item|clear-content|format-volume|stop-computer|restart-computer)(\s|$)/i,
  /-delete\b|os\.(remove|unlink|rmdir)|shutil\.rmtree|\.unlink\(|-method\s+["']?delete|method\s*=\s*["']delete/i,
  /\bgit\s+(push|clean|reset\s+--hard)|\bjust\s+push|\b(npm|bun|pnpm)\s+publish|\bdeploy\b/i,
  /\b(drop\s+table|delete\s+from|truncate\s+table)\b/i,
  /\biex\b|invoke-expression/i,
  /\.credentials\.json|auth\.json|drael[\\/]credential/i,
];

export const isRiskyCommand = (command: string): boolean =>
  [...SENDS, ...DESTROYS].some((pattern) => pattern.test(command));

export const isHarmless = ({ tool, detail }: ToolRequest): boolean => {
  const name = tool.trim();
  // With no command to look at there is nothing to judge, so the boss is asked.
  if (SHELL_TOOLS.test(name)) return detail.trim() !== '' && !isRiskyCommand(detail);
  if (name.startsWith('mcp__')) return !RISKY_CONNECTOR.test(name.split('__').slice(2).join('__'));
  return SAFE_TOOLS.test(name);
};
