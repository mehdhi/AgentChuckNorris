import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { cavemanAppend } from '../config/caveman.js';
import { Preference, type GlobalConfig } from '../config/schema.js';
import { cliQuery } from '../sdk/cli.js';
import { binaries, resolveProvider, subscriptionEnv } from '../sdk/providers.js';
import { consoleLogger } from '../util/logger.js';
import { addTask, createDeck, deckPrompt, listDecks, readDeck, sendMessage } from './files.js';
import { assignments, dispatch } from './workers.js';
import { startDashboard } from './dashboard.js';

interface Options {
  target?: string | undefined;
  provider?: string | undefined;
  model?: string | undefined;
  worktree?: boolean | undefined;
  'dry-run'?: boolean | undefined;
}

export async function dashboard(target?: string, upstream = false) {
  if (!upstream) {
    const { url } = await startDashboard(path.resolve(target ?? '.'));
    console.log('Private dashboard (Ctrl-C to stop):', url);
    return;
  }
  const child = spawn('octogent', [], {
    cwd: path.resolve(target ?? '.'), env: subscriptionEnv(), stdio: 'inherit',
  });
  try {
    const [code] = await once(child, 'close');
    process.exitCode = code ?? 1;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error('Check target and install the Octogent CLI from https://github.com/hesamsheikh/octogent. Native deck commands do not require it.');
    }
    throw error;
  }
}

export async function deckCommand(args: string[], flags: Options, global: GlobalConfig) {
  const [action = 'list', id = '', ...rest] = args;
  const root = path.resolve(flags.target ?? '.');
  const text = rest.join(' ').trim();
  if (flags['dry-run'] && !['solve', 'swarm'].includes(action)) throw new Error('--dry-run is for solve or swarm');
  switch (action) {
    case 'list':
      for (const name of await listDecks(root)) {
        const { tasks } = await readDeck(root, name);
        console.log(name, tasks.filter(t => t.done).length + '/' + tasks.length);
      }
      return;
    case 'create':
      console.log(await createDeck(root, id, text));
      return;
    case 'add':
      return addTask(root, id, text);
    case 'send':
      if (!text) throw new Error('Specify a message');
      return sendMessage(root, id, 'operator', text);
    case 'show':
      console.log(JSON.stringify(await readDeck(root, id), null, 2));
      return;
    case 'terminal': {
      if (!process.stdin.isTTY) throw new Error('Use an interactive terminal for deck terminal');
      const provider = await resolveProvider(Preference.parse(flags.provider ?? global.provider ?? 'auto'));
      const context = await deckPrompt(root, id);
      const model = flags.model && flags.model !== 'default' ? ['--model', flags.model] : [];
      const prompt = context + '\n\n' + (text || 'Summarize the scope and await my instructions. Do not start work.');
      const terminal = spawn(binaries[provider], [...model, prompt], {
        cwd: root, stdio: 'inherit', env: subscriptionEnv(),
      });
      const finished = once(terminal, 'close');
      await sendMessage(root, id, provider, 'Interactive terminal opened');
      const [code] = await finished;
      await sendMessage(root, id, provider, 'Interactive terminal closed (' + (code ?? 'interrupted') + ')');
      process.exitCode = code ?? 1;
      return;
    }
    case 'solve':
    case 'swarm': {
      if (action === 'solve' ? !/^\d+$/.test(text) : text !== '') throw new Error('Specify a zero-based index only for solve');
      const selection = action === 'solve' ? Number(text) : 'swarm';
      if (flags['dry-run']) {
        console.log(await assignments(root, id, selection));
        return;
      }
      const provider = await resolveProvider(Preference.parse(flags.provider ?? global.provider ?? 'auto'));
      const abortController = new AbortController();
      const cancel = () => abortController.abort();
      const append = cavemanAppend(global.caveman ?? 'off');
      console.log('Worker provider:', provider, provider === 'cursor' ? '(--force)' : '');
      process.once('SIGINT', cancel);
      try {
        await dispatch({
          root, id, provider, model: flags.model ?? 'default', isolated: Boolean(flags.worktree),
          logger: consoleLogger(), queryFn: cliQuery(provider), abortController,
          ...(append ? { systemPromptAppend: append } : {}),
        }, selection);
      } finally {
        process.off('SIGINT', cancel);
      }
      return;
    }
    default:
      throw new Error('Unknown deck command. See chucknorris help.');
  }
}
