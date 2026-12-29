import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { loadState } from '../state/stateFile.js';
import { listDecks, readDeck } from './files.js';
import { page } from './page.js';

async function snapshot(root: string) {
  const run = await loadState(root);
  const names = await listDecks(root).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return [];
    throw err;
  });
  const decks = await Promise.all(names.map(async id => {
    const { tasks, messages } = await readDeck(root, id);
    return { id, tasks, messages: messages.slice(-8000) };
  }));
  return {
    decks, provider: run?.provider, waiting: run?.waiting?.reason,
    steps: run?.steps.map(s => ({ id: s.id, status: s.status })),
    stories: Object.values(run?.devLoop.stories ?? {}).map(s => ({ id: s.key, status: s.status })),
  };
}

/** Read-only, per-process capability URL. No public bind, external assets or command endpoint. */
export async function startDashboard(root: string) {
  const prefix = '/' + randomUUID() + '/';
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");
    if (req.method !== 'GET' || req.headers.host !== '127.0.0.1:' + req.socket.localPort) {
      res.writeHead(404).end();
    } else if (req.url === prefix) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page);
    } else if (req.url === prefix + 'state') {
      try {
        const body = JSON.stringify(await snapshot(root));
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(body);
      } catch {
        res.writeHead(500).end('Cannot read run or deck files');
      }
    } else res.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Unable to bind local dashboard');
  return { server, url: 'http://127.0.0.1:' + address.port + prefix };
}
