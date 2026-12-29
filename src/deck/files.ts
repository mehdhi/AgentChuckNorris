import { constants as flags } from 'node:fs';
import { lstat, mkdir, open, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';

export const DeckId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/, 'Invalid tentacle id');

async function directory(root: string, parts: string[], create = false) {
  let dir = await realpath(root);
  for (const part of ['.octogent', ...parts]) {
    dir = path.join(dir, part);
    if (create) await mkdir(dir, { recursive: true, mode: 0o700 });
    if (!(await lstat(dir)).isDirectory()) throw new Error('Expected a real directory: ' + dir);
  }
  return dir;
}

export async function listDecks(root: string) {
  const dir = await directory(root, ['tentacles']);
  return (await readdir(dir, { withFileTypes: true }))
    .filter(entry => entry.isDirectory() && DeckId.safeParse(entry.name).success)
    .map(entry => entry.name).sort();
}

export async function createDeck(root: string, id: string, context: string) {
  DeckId.parse(id);
  const dir = path.join(await directory(root, ['tentacles'], true), id);
  await mkdir(dir, { mode: 0o700 });
  await append(dir, 'CONTEXT.md', '# ' + id + '\n\n' + context + '\n');
  await append(dir, 'todo.md', '# Todo\n');
  return dir;
}

async function append(dir: string, name: string, text: string) {
  const handle = await open(path.join(dir, name),
    flags.O_APPEND | flags.O_CREAT | flags.O_WRONLY | flags.O_NOFOLLOW | flags.O_NONBLOCK, 0o600);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink !== 1) throw new Error('Expected an unlinked regular file');
    await handle.writeFile(text);
  } finally {
    await handle.close();
  }
}

function deckDir(root: string, id: string) {
  return directory(root, ['tentacles', DeckId.parse(id)]);
}

export async function addTask(root: string, id: string, task: string) {
  if (!task.trim() || /[\r\n]/.test(task)) throw new Error('Specify one task on a single line');
  await append(await deckDir(root, id), 'todo.md', '\n- [ ] ' + task.trim() + '\n');
}

export async function sendMessage(root: string, id: string, from: string, text: string) {
  await append(await deckDir(root, id), 'MESSAGES.md',
    `\n### ${new Date().toISOString()} · ${from}\n\n${text}\n`);
}

export type WorkerStatus = 'running' | 'review' | 'blocked';
export async function recordWorker(root: string, id: string, task: { index: number; text: string }, status: WorkerStatus, worker: string) {
  await append(await deckDir(root, id), '.workers.jsonl',
    JSON.stringify({ index: task.index, text: task.text, status, worker }) + '\n');
}

export async function readDeck(root: string, id: string) {
  const dir = await deckDir(root, id);
  const files = new Map<string, string>();
  for (const name of (await readdir(dir)).sort()) {
    if (name !== '.workers.jsonl' && (!name.endsWith('.md') || name.startsWith('.'))) continue;
    const file = await open(path.join(dir, name), flags.O_RDONLY | flags.O_NOFOLLOW | flags.O_NONBLOCK);
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > 2_000_000) throw new Error('Unsafe or oversized note: ' + name);
      files.set(name, await file.readFile('utf8'));
    } finally {
      await file.close();
    }
  }
  const todo = files.get('todo.md');
  if (todo === undefined) throw new Error('Missing todo.md for ' + id);
  const messages = files.get('MESSAGES.md') ?? '';
  const records = new Map<number, { text: string; status: WorkerStatus }>();
  for (const line of (files.get('.workers.jsonl') ?? '').split('\n')) {
    if (!line) continue;
    const entry = JSON.parse(line);
    records.set(entry.index, entry);
  }
  files.delete('.workers.jsonl');
  files.delete('todo.md');
  files.delete('MESSAGES.md');
  const context = Array.from(files, ([name, body]) => name + ':\n' + body).join('\n');
  const tasks = Array.from(todo.matchAll(/^[ \t]*- \[([ xX])\][ \t]+(.+)$/gm), (match, index) => ({
    index, done: match[1] !== ' ', text: match[2]!.trim(),
  }));
  return { context, messages, tasks: tasks.map(task => {
    const entry = records.get(task.index);
    return !task.done && entry?.text === task.text ? { ...task, status: entry.status } : { ...task, status: undefined };
  }) };
}

export async function deckPrompt(root: string, id: string) {
  const { context, tasks, messages } = await readDeck(root, id);
  return [
    'Octogent scope: ' + id, context.slice(0, 24000),
    'Open tasks (context only):', ...tasks.filter(t => !t.done).map(t => t.text),
    'Recent handoffs:', messages.slice(-8000),
  ].join('\n');
}

export async function worktreePath(root: string, name: string) {
  return path.join(await directory(root, ['worktrees'], true), DeckId.parse(name));
}
