import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Provider, type Preference } from '../config/schema.js';

export const binaries = { codex: 'codex', claude: 'claude', cursor: 'cursor-agent' };
const login = { codex: 'codex login', claude: 'claude auth login', cursor: 'cursor-agent login' };

export function subscriptionEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(OPENAI_|ANTHROPIC_|CLAUDE_CODE_USE_|CLAUDE_CODE_OAUTH_TOKEN|CURSOR_API_KEY|CODEX_API_KEY|CLAUDECODE)/.test(key)) {
      delete env[key];
    }
  }
  return env;
}

async function probe(bin: string, args: string[]) {
  const { stdout, stderr } = await promisify(execFile)(bin, args, {
    env: subscriptionEnv(), timeout: 10000,
  });
  return bin === 'claude' ? stdout : stdout + '\n' + stderr;
}

async function authenticated(provider: Provider, check: typeof probe) {
  try {
    const bin = binaries[provider];
    if (provider === 'codex') return /logged in using chatgpt/i.test(await check(bin, ['login', 'status']));
    if (provider === 'cursor') {
      const status = await check(bin, ['status']);
      return /logged in/i.test(status) && !/not logged in|api key/i.test(status);
    }
    const auth = JSON.parse(await check(bin, ['auth', 'status', '--json']));
    return auth.loggedIn === true && auth.authMethod === 'claude.ai' && Boolean(auth.subscriptionType);
  } catch {
    return false;
  }
}

export async function providerStatus(check = probe) {
  return Promise.all(Provider.options.map(async provider => ({
    provider, ready: await authenticated(provider, check), login: login[provider],
  })));
}

export async function resolveProvider(choice: Preference, check = probe): Promise<Provider> {
  const choices = choice === 'auto' ? Provider.options : [choice];
  for (const provider of choices) {
    if (await authenticated(provider, check)) return provider;
  }
  throw new Error('No matching account login. Install the CLI and run: ' + choices.map(p => login[p]).join(' or '));
}
