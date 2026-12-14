import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// All agent logic lives in the Python backend (FastAPI + LangGraph). This server only serves the SPA
// and forwards /api/* to it, streaming Server-Sent Events through without buffering.
const BACKEND_URL = (process.env.BACKEND_URL ?? 'http://localhost:8000').replace(/\/$/, '');

async function startServer() {
  const app = express();

  app.use('/api', express.raw({ type: '*/*', limit: '5mb' }), async (req, res) => {
    const target = `${BACKEND_URL}/api${req.url}`;
    const controller = new AbortController();
    // Stop the upstream run stream if the browser goes away mid-SSE.
    res.on('close', () => controller.abort());
    try {
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string' && !['host', 'connection', 'content-length'].includes(k)) headers[k] = v;
      }
      const hasBody = !['GET', 'HEAD'].includes(req.method) && Buffer.isBuffer(req.body) && req.body.length > 0;
      const upstream = await fetch(target, {
        method: req.method,
        headers,
        body: hasBody ? req.body : undefined,
        signal: controller.signal,
      });

      res.status(upstream.status);
      upstream.headers.forEach((value, key) => {
        if (!['content-encoding', 'content-length', 'transfer-encoding', 'connection'].includes(key)) {
          res.setHeader(key, value);
        }
      });
      const isSse = (upstream.headers.get('content-type') ?? '').includes('text/event-stream');
      if (isSse) {
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders();
      }
      if (!upstream.body) return res.end();
      Readable.fromWeb(upstream.body as any).pipe(res);
    } catch (err) {
      if (controller.signal.aborted) return;
      const msg = err instanceof Error ? err.message : String(err);
      res.status(502).json({
        error: `TalentScout backend is not reachable at ${BACKEND_URL}. Start it with "uvicorn app.api.main:app --port 8000" in backend/. (${msg})`,
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`TalentScout UI on http://localhost:${port} (API -> ${BACKEND_URL})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TalentScout server:', err);
  process.exit(1);
});
