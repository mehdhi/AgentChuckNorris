import { expect, it } from 'vitest';
import { resolveProvider } from '../../src/sdk/providers.js';
import { cliQuery } from '../../src/sdk/cli.js';
import { runSession } from '../../src/sdk/runner.js';
import { consoleLogger } from '../../src/util/logger.js';
import { newRunState, RunState } from '../../src/state/types.js';
import { DEFAULT_MODEL_MAP } from '../../src/config/defaults.js';

it('auto ignores API key logins and explicit choices never switch accounts', async () => {
  const probe = async (bin: string) => ({
    codex: 'Logged in using an API key',
    claude: '{"loggedIn":true,"authMethod":"claude.ai","subscriptionType":"pro"}',
    'cursor-agent': 'Not logged in',
  })[bin] ?? '';
  expect(await resolveProvider('auto', probe)).toBe('claude');
  await expect(resolveProvider('cursor', probe)).rejects.toThrow(/cursor-agent login/);
  await expect(resolveProvider('codex', probe)).rejects.toThrow(/codex login/);
});

it.each(['codex', 'claude', 'cursor'] as const)('resumes %s through the signed-in CLI and preserves verifier output', async provider => {
  const state = RunState.parse(JSON.parse(JSON.stringify(newRunState({
    provider, targetRepo: '/tmp', runId: 'test', enabledSteps: [], maxRetries: 1,
    modelMap: DEFAULT_MODEL_MAP, problemStatement: 'test', overallGoal: 'test',
  }))));
  expect(state.provider).toBe(provider);
  const verdict = '{"verdict":"pass"}';
  const queryFn = cliQuery(state.provider, async (bin, args, input, options) => {
    expect(bin).toBe(provider === 'cursor' ? 'cursor-agent' : provider);
    expect(args).not.toContain('--model');
    expect(args).not.toContain('--force');
    expect(args.join(' ') + input).toContain('check story');
    expect(args.join(' ') + input).toContain('be concise');
    expect(options.cwd).toBe('/tmp');
    return provider === 'codex' ? verdict : JSON.stringify({ type: 'result', result: verdict, subtype: 'success' });
  });
  const result = await runSession({ label: 'verify', model: 'default', cwd: '/tmp', maxTurns: 5,
    prompt: 'check story', allowedTools: ['Read'] }, { logger: consoleLogger(), queryFn, systemPromptAppend: 'be concise' });
  expect(result.finalText).toBe(verdict);
  expect(result.ok).toBe(true);
});
