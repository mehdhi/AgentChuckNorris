import { mkdtemp, writeFile, rm, symlink } from 'node:fs/promises';
import { dispatch } from '../../src/deck/workers.js';
import { withDeck } from '../../src/deck/session.js';
import { runSession } from '../../src/sdk/runner.js';
import { consoleLogger } from '../../src/util/logger.js';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { createDeck, readDeck, sendMessage } from '../../src/deck/files.js';

const roots: string[] = [];
async function project() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'deck-'));
  roots.push(root);
  return root;
}
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

it('delivers mid-session guidance at the next boundary and skips pending review on swarm', async () => {
  const root = await project();
  const dir = await createDeck(root, 'api', 'Reference');
  await writeFile(path.join(dir, 'todo.md'), '- [ ] audit');
  const options = {
    root, id: 'api', provider: 'codex' as const, logger: consoleLogger(),
    queryFn: async function* ({ prompt }: { prompt: string }) {
      if (!prompt.includes('Check migrations')) await sendMessage(root, 'api', 'operator', 'Check migrations');
      yield { type: 'result', subtype: 'success', result: prompt.includes('Check migrations') ? 'Checked migrations' : 'Initial report' };
    },
  };
  await dispatch(options, 0);
  expect((await readDeck(root, 'api')).messages).toContain('Checked migrations');
  await expect(dispatch(options, 'swarm')).rejects.toThrow(/No matching/);
});

it('refreshes the attached deck between BMAD sessions and delivers handoffs', async () => {
  const root = await project();
  await createDeck(root, 'ui', 'Design system');
  const queryFn = withDeck(root, 'ui', async function* ({ prompt }) {
    yield { type: 'result', subtype: 'success', result: prompt };
  });
  const session = () => runSession({ label: 'plan', cwd: root, prompt: 'Build UI', model: 'default', maxTurns: 2 },
    { queryFn, logger: consoleLogger() });
  expect((await session()).finalText).toContain('Design system');
  await sendMessage(root, 'ui', 'designer', 'Use teal');
  expect((await session()).finalText).toContain('Use teal');
});

it('shares Octogent task positions and messages without replacing existing notes', async () => {
  const root = await project();
  const dir = await createDeck(root, 'api', 'API docs');
  await writeFile(path.join(dir, 'todo.md'), 'Notes\n- [X] routes\n- [ ] permissions\n');
  await sendMessage(root, 'api', 'reviewer', 'Check tests');
  await expect(createDeck(root, 'api', 'overwrite')).rejects.toThrow();
  const deck = await readDeck(root, 'api');
  expect(deck.context).toContain('API docs');
  expect(deck.messages).toContain('Check tests');
  expect(deck.tasks).toEqual([{ index: 0, done: true, text: 'routes' }, { index: 1, done: false, text: 'permissions' }]);
  await expect(readDeck(root, '../api')).rejects.toThrow();
  await symlink(path.join(dir, 'todo.md'), path.join(dir, 'NOTES.md'));
  await expect(readDeck(root, 'api')).rejects.toThrow();
});

it('delegates only open items, posts a review handoff and never self-approves', async () => {
  const root = await project();
  const dir = await createDeck(root, 'api', 'Auth service');
  await writeFile(path.join(dir, 'todo.md'), '- [x] done\n- [ ] add tests');
  const options = {
    root, id: 'api', provider: 'codex' as const, logger: consoleLogger(),
    queryFn: async function* ({ prompt }: { prompt: string }) {
      expect(prompt).toContain('Auth service');
      expect(prompt).toContain('add tests');
      yield { type: 'result', subtype: 'success', result: 'Tests added' };
    },
  };
  await expect(dispatch(options, 0)).rejects.toThrow();
  await dispatch(options, 1);
  const deck = await readDeck(root, 'api');
  expect(deck.messages).toContain('Tests added');
  expect(deck.tasks[1]?.done).toBe(false);
  await expect(dispatch({ ...options, queryFn: async function* () {
    yield { type: 'result', subtype: 'error_during_execution' };
  } }, 1)).rejects.toThrow();
  expect((await readDeck(root, 'api')).messages).toContain('blocked');
});
