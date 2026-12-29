import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { createDeck, sendMessage } from '../../src/deck/files.js';
import { startDashboard } from '../../src/deck/dashboard.js';

it('serves the local dashboard with a private URL and current handoffs', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'deck-ui-'));
  await createDeck(root, 'api', 'Reference');
  const app = await startDashboard(root);
  try {
    expect((await fetch(new URL('/', app.url))).status).toBe(404);
    expect(await (await fetch(app.url)).text()).toContain('ChuckNorris');
    await sendMessage(root, 'api', 'operator', 'New guidance');
    const response = await fetch(app.url + 'state');
    expect(await response.text()).toContain('New guidance');
    expect((await fetch(app.url, { method: 'POST' })).status).toBe(404);
  } finally {
    app.server.close();
    await rm(root, { recursive: true, force: true });
  }
});
