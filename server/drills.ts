import crypto from 'node:crypto';
import { db } from './db';
import type { Area, Drill, DrillDoc, DrillMeta, Pt, Read, RinkView } from '../shared/types';
import { DEFAULT_COLORS } from '../shared/types';

interface Row {
  id: number;
  owner_id: number;
  name: string;
  description: string;
  notes: string;
  category: string;
  age_group: string;
  duration_min: number;
  tags: string;
  rink_view: string;
  doc: string;
  share_token: string | null;
  created_at: string;
  updated_at: string;
}

export const toDrill = (r: Row): Drill => ({
  id: r.id,
  name: r.name,
  description: r.description,
  notes: r.notes,
  category: r.category,
  ageGroup: r.age_group,
  durationMin: r.duration_min,
  tags: JSON.parse(r.tags),
  rinkView: r.rink_view as RinkView,
  doc: JSON.parse(r.doc),
  shareToken: r.share_token,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const str = (v: unknown, max: number, fallback = '') =>
  typeof v === 'string' ? v.slice(0, max) : fallback;

const VIEWS = ['full', 'half-left', 'half-right'];

export function sanitizeMeta(b: Record<string, unknown>): DrillMeta {
  const tags = Array.isArray(b.tags) ? b.tags.filter((t): t is string => typeof t === 'string').map((t) => t.slice(0, 40)).slice(0, 20) : [];
  const dur = Number(b.durationMin);
  return {
    name: str(b.name, 200, 'Untitled drill').trim() || 'Untitled drill',
    description: str(b.description, 10_000),
    notes: str(b.notes, 20_000),
    category: str(b.category, 60, 'Other'),
    ageGroup: str(b.ageGroup, 60),
    durationMin: Number.isFinite(dur) ? Math.min(600, Math.max(0, Math.round(dur))) : 10,
    tags,
    rinkView: (VIEWS.includes(b.rinkView as string) ? b.rinkView : 'full') as RinkView,
  };
}

const id = (v: unknown) => (typeof v === 'string' && v.length > 0 && v.length <= 40 ? v : null);

/** Reads (forks) are optional; anything malformed is dropped rather than failing the save. */
function sanitizeReads(v: unknown): Read[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: Read[] = [];
  for (const r of v.slice(0, 50)) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    const rid = id(o.id);
    const after = id(o.after);
    if (!rid || !after || !Array.isArray(o.options)) continue;
    const options = o.options
      .slice(0, 6)
      .map((x) => {
        const op = (x ?? {}) as Record<string, unknown>;
        const oid = id(op.id);
        const stepIds = Array.isArray(op.stepIds) ? op.stepIds.map(id).filter((s): s is string => !!s).slice(0, 100) : [];
        return oid && stepIds.length ? { id: oid, label: str(op.label, 80), stepIds } : null;
      })
      .filter((x): x is Read['options'][number] => !!x);
    if (options.length) out.push({ id: rid, after, question: str(o.question, 200), options });
  }
  return out.length ? out : undefined;
}

const coord = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);

/** Zones and player links: malformed ones are dropped. */
function sanitizeAreas(v: unknown): Area[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: Area[] = [];
  for (const raw of v.slice(0, 200)) {
    if (!raw || typeof raw !== 'object') continue;
    const o = raw as Record<string, unknown>;
    const aid = id(o.id);
    const stepId = id(o.stepId);
    const color = typeof o.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(o.color) ? o.color : null;
    if (!aid || !stepId || !color) continue;
    const label = str(o.label, 40) || undefined;
    const carry = o.carry === true || undefined;
    if (o.kind === 'zone' && Array.isArray(o.points)) {
      const points = o.points
        .slice(0, 300)
        .map((p) => {
          const x = coord((p as Pt)?.x, -5, 205);
          const y = coord((p as Pt)?.y, -5, 90);
          return x === null || y === null ? null : { x, y };
        })
        .filter((p): p is Pt => !!p);
      if (points.length >= 3) out.push({ id: aid, stepId, kind: 'zone', points, color, label, carry });
    } else if (o.kind === 'link' && Array.isArray(o.tokenIds)) {
      const tokenIds = o.tokenIds.map(id).filter((t): t is string => !!t).slice(0, 6);
      if (tokenIds.length >= 2) out.push({ id: aid, stepId, kind: 'link', tokenIds, color, label, carry });
    }
  }
  return out.length ? out : undefined;
}

export function sanitizeDoc(d: unknown): DrillDoc | null {
  if (!d || typeof d !== 'object') return null;
  const o = d as Partial<DrillDoc>;
  if (!Array.isArray(o.tokens) || !Array.isArray(o.paths) || !Array.isArray(o.steps)) return null;
  if (o.tokens.length > 200 || o.paths.length > 1000 || o.steps.length > 100) return null;
  return {
    tokens: o.tokens,
    paths: o.paths,
    steps: o.steps,
    colors: { ...DEFAULT_COLORS, ...(o.colors ?? {}) },
    reads: sanitizeReads(o.reads),
    areas: sanitizeAreas(o.areas),
    pace: ['u15', 'u13', 'u11', 'u9'].includes(o.pace as string) ? o.pace : undefined,
  };
}

export function insertDrill(ownerId: number, meta: DrillMeta, doc: DrillDoc): number {
  const info = db
    .prepare(
      `INSERT INTO drills (owner_id, name, description, notes, category, age_group, duration_min, tags, rink_view, doc)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(ownerId, meta.name, meta.description, meta.notes, meta.category, meta.ageGroup, meta.durationMin, JSON.stringify(meta.tags), meta.rinkView, JSON.stringify(doc));
  return Number(info.lastInsertRowid);
}

export const newShareToken = () => crypto.randomBytes(16).toString('base64url');
export type { Row };
