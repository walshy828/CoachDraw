import cookieParser from 'cookie-parser';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { authRouter } from './auth';
import { db } from './db';
import { toDrill, type Row } from './drills';
import { listRecordings, sendAudio } from './recordings';
import { drillsRouter } from './routes/drills';
import { practicesRouter, sharedPracticeRouter } from './practices';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // talk-throughs carry their audio as base64 JSON, so they get a bigger allowance than everything else
  app.post('/api/drills/:id/recordings', express.json({ limit: '36mb' }));
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // request bodies must be JSON; together with SameSite=Lax cookies this blocks cross-site form posts
  app.use('/api', (req, res, next) => {
    const hasBody = Number(req.headers['content-length'] ?? 0) > 0;
    if (hasBody && !req.is('json')) return res.status(415).json({ error: 'JSON required' });
    next();
  });

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter);
  app.use('/api/drills', drillsRouter);
  app.use('/api/practices', practicesRouter);
  app.use('/api/shared-practice', sharedPracticeRouter);

  app.get('/api/shared/:token', (req, res) => {
    const row = db.prepare('SELECT * FROM drills WHERE share_token = ?').get(req.params.token) as Row | undefined;
    if (!row) return res.status(404).json({ error: 'This shared drill is no longer available' });
    const d = toDrill(row);
    res.json({ ...d, id: 0, shareToken: null });
  });

  const sharedRow = (token: string) => db.prepare('SELECT * FROM drills WHERE share_token = ?').get(token) as Row | undefined;
  app.get('/api/shared/:token/recordings', (req, res) => {
    const row = sharedRow(req.params.token);
    if (!row) return res.status(404).json({ error: 'This shared drill is no longer available' });
    res.json(listRecordings(row.id));
  });
  app.get('/api/shared/:token/recordings/:rid/audio', (req, res) => {
    const row = sharedRow(req.params.token);
    if (!row) return res.status(404).json({ error: 'This shared drill is no longer available' });
    sendAudio(row.id, req.params.rid, res);
  });

  const webDir = path.resolve(process.env.WEB_DIR ?? 'dist/web');
  if (fs.existsSync(webDir)) {
    app.use(express.static(webDir, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(webDir, 'index.html')));
  }
  return app;
}

if (process.env.VITEST === undefined) {
  const port = Number(process.env.PORT ?? 3000);
  createApp().listen(port, () => console.log(`CoachDraw listening on :${port}`));
}
