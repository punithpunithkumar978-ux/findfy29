import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { getServerConfig } from './config/env.ts';
import { isGeminiConfigured } from './services/geminiService.ts';
import { createApiRouter } from './routes/api.ts';
import { logger } from './services/logger.ts';

export function createApp(): express.Express {
  const app = express();
  const cfg = getServerConfig();

  app.set('trust proxy', 1);

  // Strict CORS — never wildcard on authenticated endpoints
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (
          cfg.corsAllowedOrigins.includes(origin) ||
          (origin.startsWith('https://') &&
            (origin.endsWith('.run.app') || origin.endsWith('.vercel.app')))
        ) {
          callback(null, true);
          return;
        }
        callback(new Error('Not allowed by CORS policy'));
      },
      credentials: false,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.use(express.json({ limit: '10mb' }));

  // Security headers (preserve iframe embedding in AI Studio; permit self camera/mic/geo for WebRTC & Nearby)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self)');
    next();
  });

  if (cfg.nodeEnv !== 'test') {
    const apiLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 400,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many requests, please retry shortly.' },
    });
    const authLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 60,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many authentication attempts, please wait.' },
    });
    app.use('/api/auth', authLimiter);
    app.use('/api', apiLimiter);
  }

  // Cloud Run top-level health check
  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'findly-ai',
      geminiConfigured: isGeminiConfigured(),
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api', createApiRouter());

  // Safe error handler — never leak stack traces in production
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err.message === 'Not allowed by CORS policy') {
      logger.warn('http', 'Blocked disallowed CORS origin');
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    if (err.type === 'entity.too.large' || err.status === 413) {
      res.status(413).json({ error: 'Request payload exceeds the maximum allowed size.' });
      return;
    }
    if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
      res.status(400).json({ error: 'Malformed JSON payload.' });
      return;
    }
    logger.error('http', 'Unhandled server error', { error: err.message });
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
