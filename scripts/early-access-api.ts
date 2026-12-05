/**
 * Thin HTTP API for early-access waitlist submissions (GROWTH-001).
 *
 * Stores JSONL at data/early-access-signups.jsonl (gitignored).
 *
 *   npx tsx scripts/early-access-api.ts
 *   # listens on EARLY_ACCESS_API_PORT or 8787
 *
 * Point the web app at it:
 *   EXPO_PUBLIC_EARLY_ACCESS_SUBMIT_URL=http://localhost:8787/api/early-access
 *
 * POST /api/early-access  { email, primaryHobby, recurringChecklist, attribution? }
 * GET  /api/early-access  lists records (local/dev only)
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { resolve } from 'node:path';

import { parseEarlyAccessSignupBody } from '../src/domain/early-access';
import { createJsonlEarlyAccessSignupAdapter } from './lib/early-access-jsonl';

const PORT = Number(process.env.EARLY_ACCESS_API_PORT ?? 8787);
const FILE_PATH = resolve(
  process.env.EARLY_ACCESS_SIGNUPS_PATH ?? 'data/early-access-signups.jsonl',
);

const store = createJsonlEarlyAccessSignupAdapter({ filePath: FILE_PATH });

function sendJson(res: ServerResponse, status: number, body: unknown) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
  });
  res.end(payload);
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

  if (req.method === 'OPTIONS') {
    sendJson(res, 204, {});
    return;
  }

  if (url.pathname !== '/api/early-access') {
    sendJson(res, 404, { error: 'Not found.' });
    return;
  }

  try {
    if (req.method === 'GET') {
      const records = await store.list();
      sendJson(res, 200, { records });
      return;
    }

    if (req.method === 'POST') {
      const raw = await readBody(req);
      let parsed: unknown = {};
      if (raw.trim()) {
        parsed = JSON.parse(raw) as unknown;
      }
      const input = parseEarlyAccessSignupBody(parsed);
      const record = await store.submit(input);
      sendJson(res, 201, record);
      return;
    }

    sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Signup failed.';
    const status =
      message.toLowerCase().includes('required') || message.toLowerCase().includes('invalid')
        ? 400
        : 500;
    sendJson(res, status, { error: message });
  }
});

server.listen(PORT, () => {
  console.log(`Early-access API listening on http://localhost:${PORT}/api/early-access`);
  console.log(`Writing signups to ${FILE_PATH}`);
});
