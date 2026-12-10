import dotenv from 'dotenv';
dotenv.config();

import type { IncomingMessage, ServerResponse } from 'http';
import { createApp } from '../server/app.ts';
import { store } from '../server/db/store.ts';

const app = createApp();
let initPromise: Promise<unknown> | null = null;

async function ensureReady(): Promise<void> {
  if (!initPromise) {
    initPromise = store.init().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
  if (store.getStorageMode() !== 'memory-fallback') {
    await store.syncFromPersistentStore();
  }
}

export function normalizeVercelRequestUrl(rawUrl: string | undefined): string {
  const parsed = new URL(rawUrl || '/api', 'http://localhost');
  const vpath = parsed.searchParams.get('__vpath');
  if (vpath === null) {
    return `${parsed.pathname}${parsed.search}`;
  }
  parsed.searchParams.delete('__vpath');
  const qs = parsed.searchParams.toString();
  if (vpath === '__health') {
    return `/health${qs ? `?${qs}` : ''}`;
  }
  const clean = vpath.replace(/^\/+/, '');
  return `/api/${clean}${qs ? `?${qs}` : ''}`;
}

export default async function handler(
  req: IncomingMessage & { body?: unknown; _body?: boolean },
  res: ServerResponse
): Promise<void> {
  await ensureReady();
  req.url = normalizeVercelRequestUrl(req.url);
  if (req.body !== undefined && req._body !== true) {
    req._body = true;
  }
  app(req as never, res as never);
}
