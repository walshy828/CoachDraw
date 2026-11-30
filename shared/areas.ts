import { dist, pathLength, rdp } from './geometry';
import type { Area, DrillDoc, Pt } from './types';

/** Zones are simplified to this tolerance (ft): smooth enough to read, few enough points to store. */
const SIMPLIFY_FT = 0.8;
/** A drag passing this close (ft) to a player picks them up for a link. */
export const LINK_PICK_FT = 5;
export const MAX_LINK = 6;

export const ZONE_COLORS = ['#2b7fff', '#1f9d55', '#e5322d', '#ff8a00', '#8e44ad', '#111111'];

/** Turn a hand-drawn loop into a zone outline, or null if it is too small to be a zone. */
export function zoneFromStroke(raw: Pt[]): Pt[] | null {
  if (raw.length < 3 || pathLength(raw) < 12) return null;
  const pts = rdp(raw, SIMPLIFY_FT);
  // the outline closes itself; drop a last point that just returns to the start
  if (pts.length > 3 && dist(pts[0], pts[pts.length - 1]) < 3) pts.pop();
  if (pts.length < 3) return null;
  return Math.abs(polygonArea(pts)) < 20 ? null : pts;
}

export function polygonArea(pts: Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

export function centroid(pts: Pt[]): Pt {
  const n = pts.length || 1;
  return { x: pts.reduce((s, p) => s + p.x, 0) / n, y: pts.reduce((s, p) => s + p.y, 0) / n };
}

/** Players a drag passed through, in the order it reached them (each once). */
export function tokensAlong(stroke: Pt[], candidates: { id: string; at: Pt }[], radius = LINK_PICK_FT): string[] {
  const out: string[] = [];
  for (const p of stroke) {
    let best: string | null = null;
    let bestD = radius;
    for (const c of candidates) {
      if (out.includes(c.id)) continue;
      const d = dist(p, c.at);
      if (d < bestD) {
        bestD = d;
        best = c.id;
      }
    }
    if (best) out.push(best);
    if (out.length >= MAX_LINK) break;
  }
  return out;
}

/** The outline of an area at this moment: links use the players' current spots. */
export function areaOutline(a: Area, pos: Record<string, Pt>): Pt[] {
  if (a.kind === 'zone') return a.points ?? [];
  return (a.tokenIds ?? []).map((id) => pos[id]).filter((p): p is Pt => !!p);
}

/** Areas to show on a step: its own, plus "carry" areas from earlier steps. */
export function areasForStep(doc: DrillDoc, stepId: string | null): Area[] {
  const order = new Map(doc.steps.map((s, i) => [s.id, i]));
  const at = stepId ? (order.get(stepId) ?? -1) : -1;
  return (doc.areas ?? []).filter((a) => {
    const i = order.get(a.stepId);
    if (i === undefined) return false;
    return i === at || (!!a.carry && i < at);
  });
}
