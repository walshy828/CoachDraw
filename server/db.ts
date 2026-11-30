import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_COLORS, recolorTeams } from '../shared/palette';
import type { DrillDoc } from '../shared/types';

const dataDir = process.env.DATA_DIR ?? path.resolve('data');
fs.mkdirSync(dataDir, { recursive: true });

export const db = new Database(process.env.DB_FILE ?? path.join(dataDir, 'coachdraw.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS drills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'Other',
    age_group TEXT NOT NULL DEFAULT '',
    duration_min INTEGER NOT NULL DEFAULT 10,
    tags TEXT NOT NULL DEFAULT '[]',
    rink_view TEXT NOT NULL DEFAULT 'full',
    doc TEXT NOT NULL,
    share_token TEXT UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS drills_owner ON drills(owner_id);
  CREATE TABLE IF NOT EXISTS recordings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    drill_id INTEGER NOT NULL REFERENCES drills(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    duration REAL NOT NULL,
    events TEXT NOT NULL,
    audio BLOB,
    mime TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS recordings_drill ON recordings(drill_id);
  CREATE TABLE IF NOT EXISTS practices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    date TEXT NOT NULL DEFAULT '',
    start_time TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    items TEXT NOT NULL DEFAULT '[]',
    share_token TEXT UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS practices_owner ON practices(owner_id);
`);

// v1: team colors moved off the rink's red (old default defense was red, the same as the centre and goal lines).
// Drills still on the old default pair move to the new default kit, lines and links included.
if ((db.pragma('user_version', { simple: true }) as number) < 1) {
  const OLD = { off: '#f2b705', def: '#d62839' };
  const rows = db.prepare('SELECT id, doc FROM drills').all() as { id: number; doc: string }[];
  const update = db.prepare('UPDATE drills SET doc = ? WHERE id = ?');
  db.transaction(() => {
    for (const r of rows) {
      try {
        const doc = JSON.parse(r.doc) as DrillDoc;
        const c = doc.colors;
        if (c?.off?.toLowerCase() === OLD.off && c?.def?.toLowerCase() === OLD.def) {
          update.run(JSON.stringify(recolorTeams(doc, DEFAULT_COLORS)), r.id);
        }
      } catch {
        // leave unreadable drills alone
      }
    }
    db.pragma('user_version = 1');
  })();
}

// v2: the default pair became Black / Orange; drills still on the v1 default (gold / teal) follow it.
if ((db.pragma('user_version', { simple: true }) as number) < 2) {
  const V1 = { off: '#f5b700', def: '#0d9488' };
  const rows = db.prepare('SELECT id, doc FROM drills').all() as { id: number; doc: string }[];
  const update = db.prepare('UPDATE drills SET doc = ? WHERE id = ?');
  db.transaction(() => {
    for (const r of rows) {
      try {
        const doc = JSON.parse(r.doc) as DrillDoc;
        const c = doc.colors;
        if (c?.off?.toLowerCase() === V1.off && c?.def?.toLowerCase() === V1.def) {
          update.run(JSON.stringify(recolorTeams(doc, DEFAULT_COLORS)), r.id);
        }
      } catch {
        // leave unreadable drills alone
      }
    }
    db.pragma('user_version = 2');
  })();
}

// v3: Black / Orange clashed with the black puck and orange cones; drills still on it follow the new default.
if ((db.pragma('user_version', { simple: true }) as number) < 3) {
  const V2 = { off: '#27303f', def: '#ff7a00' };
  const rows = db.prepare('SELECT id, doc FROM drills').all() as { id: number; doc: string }[];
  const update = db.prepare('UPDATE drills SET doc = ? WHERE id = ?');
  db.transaction(() => {
    for (const r of rows) {
      try {
        const doc = JSON.parse(r.doc) as DrillDoc;
        const c = doc.colors;
        if (c?.off?.toLowerCase() === V2.off && c?.def?.toLowerCase() === V2.def) {
          update.run(JSON.stringify(recolorTeams(doc, DEFAULT_COLORS)), r.id);
        }
      } catch {
        // leave unreadable drills alone
      }
    }
    db.pragma('user_version = 3');
  })();
}
