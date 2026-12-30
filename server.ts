import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { promisify } from 'util';
import zlib from 'zlib';
import dotenv from 'dotenv';
import { handleCoachRequest, handleTtsRequest } from './server/aiHandlers.ts';

const brotliCompressAsync = promisify(zlib.brotliCompress);
const gzipAsync = promisify(zlib.gzip);

const COMPRESSIBLE_CONTENT_TYPES: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

const HASHED_ASSET_RE = /-[A-Za-z0-9_-]{6,}\.[a-z0-9]{2,8}$/i;

function isHashedStaticAsset(filePath: string): boolean {
  return (
    filePath.includes(`${path.sep}assets${path.sep}`) &&
    HASHED_ASSET_RE.test(path.basename(filePath))
  );
}

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/coach', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const result = await handleCoachRequest(req.body);
    res.status(result.status).json(result.json);
  });

  app.post('/api/tts', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const result = await handleTtsRequest(req.body);
    res.status(result.status).json(result.json);
  });

  app.all(['/api', '/api/*'], (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ error: 'API route not found.' });
  });

  // Prevent non-Vercel dev/production servers from returning index.html for Vercel Analytics script requests
  app.use('/_vercel', (_req, res) => {
    res.status(404).end();
  });

  // Return structured JSON errors for malformed, oversized, or unexpected /api* middleware errors
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path === '/api' || req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
      const errObj =
        err && typeof err === 'object'
          ? (err as { status?: number; statusCode?: number; type?: string })
          : {};
      const status = errObj.status ?? errObj.statusCode;
      if (status === 413 || errObj.type === 'entity.too.large') {
        res.status(413).json({ error: 'Request payload too large.' });
        return;
      }
      if (status === 400 || errObj.type === 'entity.parse.failed') {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }
      console.error('WELLBE+ API middleware error:', err);
      const safeStatus = typeof status === 'number' && status >= 400 && status < 600 ? status : 500;
      res.status(safeStatus).json({ error: 'Unable to process API request right now.' });
      return;
    }
    next(err);
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: disableHmr ? false : { server: httpServer },
        hmr: !disableHmr,
        watch: disableHmr ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const distPrefix = `${distPath}${path.sep}`;
    const compressedCache = new Map<string, { body: Buffer; mtimeMs: number }>();
    const COMPRESSED_CACHE_MAX = 96;

    const sendCompressedFile = async (
      req: express.Request,
      res: express.Response,
      filePath: string
    ): Promise<boolean> => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return false;
      if (req.headers.range) return false;
      const ext = path.extname(filePath).toLowerCase();
      const contentType = COMPRESSIBLE_CONTENT_TYPES[ext];
      if (!contentType) return false;

      const negotiated = req.acceptsEncodings(['br', 'gzip']);
      const encoding = negotiated === 'br' || negotiated === 'gzip' ? negotiated : null;
      if (!encoding) return false;

      let stat: fs.Stats;
      try {
        stat = await fs.promises.stat(filePath);
      } catch {
        return false;
      }
      if (!stat.isFile() || stat.size < 1024) return false;

      const cacheKey = `${encoding}::${filePath}`;
      let entry = compressedCache.get(cacheKey);
      if (!entry || entry.mtimeMs !== stat.mtimeMs) {
        const raw = await fs.promises.readFile(filePath);
        const body =
          encoding === 'br'
            ? await brotliCompressAsync(raw, {
                params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 },
              })
            : await gzipAsync(raw, { level: 6 });
        if (compressedCache.size >= COMPRESSED_CACHE_MAX) {
          const oldest = compressedCache.keys().next().value;
          if (oldest !== undefined) compressedCache.delete(oldest);
        }
        entry = { body, mtimeMs: stat.mtimeMs };
        compressedCache.set(cacheKey, entry);
      }

      const isHashed = isHashedStaticAsset(filePath);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Encoding', encoding);
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader(
        'Cache-Control',
        isHashed ? 'public, max-age=31536000, immutable' : 'no-cache'
      );
      res.setHeader('Content-Length', String(entry.body.length));
      if (req.method === 'HEAD') {
        res.status(200).end();
      } else {
        res.status(200).send(entry.body);
      }
      return true;
    };

    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      let decodedPath = req.path;
      try {
        decodedPath = decodeURIComponent(req.path);
      } catch {
        next();
        return;
      }
      const relPath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
      const resolvedPath = path.resolve(distPath, relPath);
      if (!resolvedPath.startsWith(distPrefix)) {
        next();
        return;
      }
      void sendCompressedFile(req, res, resolvedPath)
        .then((handled) => {
          if (!handled) next();
        })
        .catch(() => next());
    });

    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (isHashedStaticAsset(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      if (/\.[a-z0-9]{1,8}$/i.test(req.path) && !req.path.endsWith('.html')) {
        res.status(404).end();
        return;
      }
      const indexFile = path.join(distPath, 'index.html');
      void sendCompressedFile(req, res, indexFile)
        .then((handled) => {
          if (!handled) {
            res.setHeader('Cache-Control', 'no-cache');
            res.sendFile(indexFile);
          }
        })
        .catch(() => {
          res.setHeader('Cache-Control', 'no-cache');
          res.sendFile(indexFile);
        });
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`WELLBE+ server listening on http://localhost:${PORT}`);
  });
}

startServer();
