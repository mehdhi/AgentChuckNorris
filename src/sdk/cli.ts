import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { Provider } from '../config/schema.js';
import type { QueryFn, QueryOptions } from './types.js';
import { binaries, subscriptionEnv } from './providers.js';

function execute(bin: string, args: string[], input: string, options: QueryOptions): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(bin, args, {
      cwd: options.cwd, env: subscriptionEnv(), signal: options.abortController?.signal,
      // Only Claude exposes a turn cap. Bound elapsed time on every CLI by role.
      timeout: Math.min(3600000, options.maxTurns * 60000),
      maxBuffer: 32 * 1024 * 1024, encoding: 'utf8',
    }, (error, stdout) => {
      // execFile errors include argv and transcripts. Never forward them to notifications.
      if (error) reject(new Error(`${bin} failed (${error.code ?? error.signal}); check login, model and quota.`));
      else resolve(stdout.trim());
    });
    child.stdin?.on('error', error => {
      if ((error as NodeJS.ErrnoException).code !== 'EPIPE') reject(error);
    });
    child.stdin?.end(input);
  });
}

export function cliQuery(provider: Provider, run = execute): QueryFn {
  return async function* ({ prompt, options }) {
    const readOnly = Boolean(options.allowedTools);
    const model = options.model === 'default' ? [] : ['--model', options.model];
    const task = [
      options.systemPrompt.append,
      readOnly && 'Inspect only. Do not modify files.',
      prompt.includes('bmad-') && 'For BMAD workflows, locate and follow the matching SKILL.md or workflow instructions in .claude/skills, .agents/skills, .cursor, or _bmad. Report missing workflows.',
      prompt,
    ].filter(Boolean).join('\n\n');
    const session_id = randomUUID();
    yield { type: 'system', subtype: 'init', session_id, slash_commands: [] };
    const bin = binaries[provider];
    if (provider === 'codex') {
      const result = await run(bin, ['exec', '--ephemeral', '--skip-git-repo-check', '--sandbox',
        readOnly ? 'read-only' : 'workspace-write', ...model, '-'], task, options);
      if (!result.trim()) throw new Error('Codex returned no response');
      yield { type: 'result', subtype: 'success', result, session_id };
      return;
    }
    const args = provider === 'claude'
      ? ['-p', '--output-format', 'json', '--no-session-persistence', '--max-turns', String(options.maxTurns),
         '--permission-mode', readOnly ? 'dontAsk' : 'acceptEdits', ...model,
         ...(options.allowedTools ? ['--tools', options.allowedTools.join(',')] : [])]
      : ['-p', '--output-format', 'json', ...model, ...(readOnly ? [] : ['--force']), '--', task];
    const raw = await run(bin, args, provider === 'claude' ? task : '', options);
    const response = JSON.parse(raw);
    const ok = !response.is_error && response.type === 'result' &&
      (!response.subtype || response.subtype === 'success') && typeof response.result === 'string' && response.result.trim();
    yield {
      type: 'result', subtype: ok ? 'success' : 'error_during_execution',
      session_id: response.session_id ?? session_id, result: ok ? response.result : '',
      total_cost_usd: response.total_cost_usd ?? 0, num_turns: response.num_turns ?? 0,
    };
  };
}
