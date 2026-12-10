import dotenv from 'dotenv';
dotenv.config();

import fs from 'fs';
import path from 'path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { createApp } from './server/app.ts';
import { getServerConfig } from './server/config/env.ts';
import { store } from './server/db/store.ts';
import { logger } from './server/services/logger.ts';

async function startServer() {
  const cfg = getServerConfig();
  await store.init();
  const app = createApp();

  if (cfg.nodeEnv !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const server = app.listen(cfg.port, '0.0.0.0', () => {
    logger.info('server', `FINDLY AI server listening on port ${cfg.port} (${cfg.nodeEnv})`, {
      port: cfg.port,
      nodeEnv: cfg.nodeEnv,
      storageMode: store.getStorageMode(),
    });
  });

  // Graceful shutdown for Cloud Run SIGTERM/SIGINT
  const shutdown = (signal: string) => {
    logger.info('server', `Received ${signal}, shutting down gracefully...`, { signal });
    server.close(() => {
      logger.info('server', 'HTTP server closed.');
      process.exit(0);
    });
    setTimeout(() => {
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  logger.error('server', 'Failed to start server', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
