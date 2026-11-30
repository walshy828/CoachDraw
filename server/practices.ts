import { Router } from 'express';
import { requireAuth } from './auth';
import { db } from './db';
import { newShareToken, toDrill, type Row } from './drills';
import { listRecordings, sendAudio } from './recordings';
import type { Practice, PracticeItem, SharedPractice } from '../shared/types';

interface PracticeRow {
  id: number;
  owner_id: number;
  title: string;
  date: string;
  start_time: string;
  notes: string;
  items: string;
  share_token: string | null;
  created_at: string;
  updated_at: string;
}

const toPractice = (r: PracticeRow): Practice => ({
  id: r.id,
  title: r.title,
  date: r.date,
  startTime: r.start_time,
  notes: r.notes,
  items: JSON.parse(r.items),
  shareToken: r.share_token,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Clean a practice body. Drill slots must point at the owner's own drills. */
function sanitize(b: Record<string, unknown>, ownerId: number) {
  const owned = new Set((db.prepare('SELECT id FROM drills WHERE owner_id = ?').all(ownerId) as { id: number }[]).map((r) => r.id));
  const items: PracticeItem[] = Array.isArray(b.items)
    ? b.items
        .slice(0, 60)
        .map((x) => {
          const o = (x ?? {}) as Record<string, unknown>;
          const drillId = Number(o.drillId);
          const minutes = Number(o.minutes);
          return {
            drillId,
            minutes: Number.isFinite(minutes) ? Math.min(180, Math.max(0, Math.round(minutes))) : 10,
            note: str(o.note, 500),
          };
        })
        .filter((i) => owned.has(i.drillId))
    : [];
  const date = typeof b.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : '';
  const startTime = typeof b.startTime === 'string' && /^\d{2}:\d{2}$/.test(b.startTime) ? b.startTime : '';
  return { title: str(b.title, 200).trim() || 'Practice', date, startTime, notes: str(b.notes, 20_000), items };
}

export const practicesRouter = Router();
practicesRouter.use(requireAuth);

const owned = (id: unknown, uid: number) =>
  db.prepare('SELECT * FROM practices WHERE id = ? AND owner_id = ?').get(Number(id), uid) as PracticeRow | undefined;

practicesRouter.get('/', (req, res) => {
  const rows = db.prepare('SELECT * FROM practices WHERE owner_id = ? ORDER BY date DESC, updated_at DESC, id DESC').all(req.userId) as PracticeRow[];
  res.json(rows.map(toPractice));
});

practicesRouter.post('/', (req, res) => {
  const p = sanitize(req.body ?? {}, req.userId!);
  const info = db
    .prepare('INSERT INTO practices (owner_id, title, date, start_time, notes, items) VALUES (?, ?, ?, ?, ?, ?)')
    .run(req.userId, p.title, p.date, p.startTime, p.notes, JSON.stringify(p.items));
  res.status(201).json(toPractice(owned(info.lastInsertRowid, req.userId!)!));
});

practicesRouter.get('/:id', (req, res) => {
  const row = owned(req.params.id, req.userId!);
  if (!row) return res.status(404).json({ error: 'Practice not found' });
  res.json(toPractice(row));
});

practicesRouter.put('/:id', (req, res) => {
  const row = owned(req.params.id, req.userId!);
  if (!row) return res.status(404).json({ error: 'Practice not found' });
  const p = sanitize(req.body ?? {}, req.userId!);
  db.prepare(
    `UPDATE practices SET title=?, date=?, start_time=?, notes=?, items=?, updated_at=datetime('now') WHERE id = ? AND owner_id = ?`,
  ).run(p.title, p.date, p.startTime, p.notes, JSON.stringify(p.items), row.id, req.userId);
  res.json(toPractice(owned(row.id, req.userId!)!));
});

practicesRouter.delete('/:id', (req, res) => {
  const row = owned(req.params.id, req.userId!);
  if (!row) return res.status(404).json({ error: 'Practice not found' });
  db.prepare('DELETE FROM practices WHERE id = ?').run(row.id);
  res.json({ ok: true });
});

practicesRouter.post('/:id/share', (req, res) => {
  const row = owned(req.params.id, req.userId!);
  if (!row) return res.status(404).json({ error: 'Practice not found' });
  const token = row.share_token ?? newShareToken();
  db.prepare('UPDATE practices SET share_token = ? WHERE id = ?').run(token, row.id);
  res.json({ shareToken: token });
});

practicesRouter.delete('/:id/share', (req, res) => {
  const row = owned(req.params.id, req.userId!);
  if (!row) return res.status(404).json({ error: 'Practice not found' });
  db.prepare('UPDATE practices SET share_token = NULL WHERE id = ?').run(row.id);
  res.json({ shareToken: null });
});

/** Public, read-only: the team link. Only drills listed in the practice (and still owned by its coach) come along. */
export const sharedPracticeRouter = Router();

const byToken = (token: string) => db.prepare('SELECT * FROM practices WHERE share_token = ?').get(token) as PracticeRow | undefined;
const inPractice = (p: PracticeRow, drillId: number) => (JSON.parse(p.items) as PracticeItem[]).some((i) => i.drillId === drillId);
const practiceDrill = (p: PracticeRow, drillId: unknown) => {
  const id = Number(drillId);
  if (!inPractice(p, id)) return undefined;
  return db.prepare('SELECT * FROM drills WHERE id = ? AND owner_id = ?').get(id, p.owner_id) as Row | undefined;
};

sharedPracticeRouter.get('/:token', (req, res) => {
  const row = byToken(req.params.token);
  if (!row) return res.status(404).json({ error: 'This practice is no longer shared' });
  const p = toPractice(row);
  const ids = [...new Set(p.items.map((i) => i.drillId))];
  const drills = ids
    .map((id) => db.prepare('SELECT * FROM drills WHERE id = ? AND owner_id = ?').get(id, row.owner_id) as Row | undefined)
    .filter((r): r is Row => !!r)
    .map((r) => ({ ...toDrill(r), shareToken: null }));
  const out: SharedPractice = { ...p, shareToken: null, items: p.items.filter((i) => drills.some((d) => d.id === i.drillId)), drills };
  res.json(out);
});

sharedPracticeRouter.get('/:token/drills/:drillId/recordings', (req, res) => {
  const row = byToken(req.params.token);
  const drill = row && practiceDrill(row, req.params.drillId);
  if (!drill) return res.status(404).json({ error: 'Not found' });
  res.json(listRecordings(drill.id));
});

sharedPracticeRouter.get('/:token/drills/:drillId/recordings/:rid/audio', (req, res) => {
  const row = byToken(req.params.token);
  const drill = row && practiceDrill(row, req.params.drillId);
  if (!drill) return res.status(404).json({ error: 'Not found' });
  sendAudio(drill.id, req.params.rid, res);
});
