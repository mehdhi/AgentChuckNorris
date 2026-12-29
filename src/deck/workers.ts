import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { MAX_TURNS } from '../config/defaults.js';
import type { Provider } from '../config/schema.js';
import { runSession, type RunnerDeps } from '../sdk/runner.js';
import { deckPrompt, readDeck, recordWorker, sendMessage, worktreePath } from './files.js';

interface Coordinator extends RunnerDeps {
  root: string;
  id: string;
  provider: Provider;
  model?: string;
  isolated?: boolean;
}

export async function assignments(root: string, id: string, selection: number | 'swarm') {
  const { tasks } = await readDeck(root, id);
  const queue = tasks.filter(t => !t.done && (selection === 'swarm'
    ? t.status !== 'running' && t.status !== 'review' : t.index === selection));
  if (!queue.length) throw new Error('No matching open task');
  if (queue.length > 8) throw new Error('Swarm limit is 8 open tasks. Split this tentacle or solve individually.');
  return queue;
}

/** One coordinator per invocation. Swarms use separate worktrees at a common commit. */
export async function dispatch(options: Coordinator, selection: number | 'swarm') {
  const { root, id, provider, abortController } = options;
  const queue = await assignments(root, id, selection);
  const git = promisify(execFile);
  const base = selection === 'swarm' || options.isolated
    ? (await git('git', ['rev-parse', '--verify', 'HEAD'], { cwd: root })).stdout.trim() : null;
  const results = await Promise.allSettled(queue.map(async task => {
    const name = 'worker-' + task.index + '-' + randomUUID().slice(0, 8);
    let cwd = root;
    const sender = provider + '/' + name;
    try {
      abortController?.signal.throwIfAborted();
      if (base) {
        cwd = await worktreePath(root, name);
        await git('git', ['worktree', 'add', '-b', 'octogent/' + name, cwd, base], { cwd: root });
      }
      const assignment = `Task ${task.index}: ${task.text}\nWorkspace: ${cwd}`;
      options.logger.info(assignment);
      await recordWorker(root, id, task, 'running', sender);
      await sendMessage(root, id, sender, 'Started ' + assignment);
      let report = '';
      for (let round = 0; round < 2; round++) {
        const offset = (await readDeck(root, id)).messages.length;
        const context = await deckPrompt(root, id);
        const result = await runSession({
          label: name, cwd, maxTurns: MAX_TURNS.coding, model: options.model ?? 'default',
          prompt: context + '\n\nYour only assignment: ' + assignment +
            (round ? '\nIncorporate the new operator guidance. Previous report:\n' + report : '') +
            '\nWork only here. Do not edit the deck, check off todos, push or merge. Report changes, tests and blockers for review.',
        }, options);
        if (!result.ok || !result.finalText.trim()) throw new Error('Worker did not return a usable report');
        report = result.finalText;
        const incoming = (await readDeck(root, id)).messages.slice(offset);
        if (!/^### .* · operator$/m.test(incoming)) break;
      }
      await sendMessage(root, id, sender, 'Review requested — ' + assignment + '\n\n' + report);
      await recordWorker(root, id, task, 'review', sender);
    } catch (error) {
      await recordWorker(root, id, task, 'blocked', sender);
      await sendMessage(root, id, sender, `Task ${task.index} blocked. Inspect ${cwd} before retrying.`);
      throw error;
    }
  }));
  const failures = results.filter(r => r.status === 'rejected');
  if (failures.length) throw new Error(`${failures.length} worker(s) blocked: ${failures[0]!.reason}`);
}
