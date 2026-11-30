import type { Request, Response } from 'express';
import { db } from './db';
import {
  AUDIO_MIME,
  MAX_AUDIO_BYTES,
  MAX_RECORDING_SECONDS,
  MAX_RECORDINGS_PER_DRILL,
  sanitizeEvents,
  type Recording,
} from '../shared/recording';

interface RecRow {
  id: number;
  drill_id: number;
  title: string;
  duration: number;
  events: string;
  has_audio: number;
  created_at: string;
}

const LIST_SQL = `SELECT id, drill_id, title, duration, events, audio IS NOT NULL AS has_audio, created_at
  FROM recordings WHERE drill_id = ? ORDER BY id DESC`;

const toRecording = (r: RecRow): Recording => ({
  id: r.id,
  title: r.title,
  duration: r.duration,
  events: JSON.parse(r.events),
  hasAudio: !!r.has_audio,
  createdAt: r.created_at,
});

export const listRecordings = (drillId: number) => (db.prepare(LIST_SQL).all(drillId) as RecRow[]).map(toRecording);

/** Send one recording's audio, or 404. */
export function sendAudio(drillId: number, recId: unknown, res: Response) {
  const row = db.prepare('SELECT audio, mime FROM recordings WHERE id = ? AND drill_id = ?').get(Number(recId), drillId) as
    | { audio: Buffer | null; mime: string | null }
    | undefined;
  if (!row?.audio) return res.status(404).json({ error: 'No audio for this recording' });
  res.setHeader('Content-Type', row.mime ?? 'application/octet-stream');
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.send(row.audio);
}

/** Create a recording for a drill the caller owns. Body: { title, duration, events, audio?: base64, mime? }. */
export function createRecording(drillId: number, req: Request, res: Response) {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const duration = Number(b.duration);
  if (!Number.isFinite(duration) || duration <= 0 || duration > MAX_RECORDING_SECONDS) {
    return res.status(400).json({ error: `Recordings can be up to ${MAX_RECORDING_SECONDS / 60} minutes` });
  }
  const events = sanitizeEvents(b.events, duration);
  if (!events) return res.status(400).json({ error: 'Invalid recording' });
  const count = (db.prepare('SELECT COUNT(*) AS n FROM recordings WHERE drill_id = ?').get(drillId) as { n: number }).n;
  if (count >= MAX_RECORDINGS_PER_DRILL) {
    return res.status(400).json({ error: `A drill can have up to ${MAX_RECORDINGS_PER_DRILL} talk-throughs. Delete one first.` });
  }
  let audio: Buffer | null = null;
  let mime: string | null = null;
  if (typeof b.audio === 'string' && b.audio.length) {
    if (typeof b.mime !== 'string' || !AUDIO_MIME.test(b.mime)) return res.status(400).json({ error: 'Unsupported audio format' });
    audio = Buffer.from(b.audio, 'base64');
    if (audio.length === 0 || audio.length > MAX_AUDIO_BYTES) return res.status(400).json({ error: 'Audio is too large' });
    mime = b.mime;
  }
  const title = (typeof b.title === 'string' ? b.title.trim().slice(0, 120) : '') || 'Talk-through';
  const info = db
    .prepare('INSERT INTO recordings (drill_id, title, duration, events, audio, mime) VALUES (?, ?, ?, ?, ?, ?)')
    .run(drillId, title, duration, JSON.stringify(events), audio, mime);
  const row = db.prepare(`${LIST_SQL.replace('WHERE drill_id = ? ORDER BY id DESC', 'WHERE id = ?')}`).get(Number(info.lastInsertRowid)) as RecRow;
  res.status(201).json(toRecording(row));
}

export function deleteRecording(drillId: number, recId: unknown, res: Response) {
  const info = db.prepare('DELETE FROM recordings WHERE id = ? AND drill_id = ?').run(Number(recId), drillId);
  if (!info.changes) return res.status(404).json({ error: 'Recording not found' });
  res.json({ ok: true });
}
