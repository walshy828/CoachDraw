import { dist } from './geometry';
import { frameAt, type Timeline } from './playback';
import type { DrawPath, DrillDoc, PathKind, Pt, Token } from './types';

/**
 * "What do I do?" — a plain-language job for one player in each step, written from the lines the coach drew
 * (skate here, take the pass from C, shoot). A coach-written job for the step (Step.roles) replaces the generated one.
 */

const L = 200;
const MID = 42.5;
const GOAL_X = [11, 189];
const ZONE_DOTS: Pt[] = [
  { x: 31, y: 20.5 },
  { x: 31, y: 64.5 },
  { x: 169, y: 20.5 },
  { x: 169, y: 64.5 },
];

/** Name a spot on the ice the way a coach would say it. Works for either end. */
export function spotName(p: Pt): string {
  // fold onto the right end so one set of rules covers both
  const x = p.x < L / 2 ? L - p.x : p.x;
  const off = Math.abs(p.y - MID);
  const inZone = x >= 125;
  if (x > GOAL_X[1] && off < 15) return 'behind the net';
  if (dist({ x, y: p.y }, { x: GOAL_X[1], y: MID }) < 10) return 'the net front';
  if (x > 175 && off > 20) return 'the corner';
  if (off > 34.5) return inZone ? (x > 140 && x < 175 ? 'the half-wall' : 'the wall') : 'the boards';
  if (ZONE_DOTS.some((d) => dist({ x, y: p.y }, d) < 6)) return 'the faceoff dot';
  if (inZone && x < 137) return off < 12 ? 'the middle of the blue line' : 'the point';
  if (inZone && off < 14) return x > 155 ? 'the slot' : 'the high slot';
  if (inZone) return 'the top of the circle';
  if (Math.abs(x - 125) < 4) return 'the blue line';
  if (Math.abs(x - 100) < 4) return off < 12 ? 'the middle at the red line' : 'the red line';
  return off < 12 ? 'the middle of the neutral zone' : 'the neutral zone';
}

const NOUN: Record<PathKind, string> = { skate: 'skate', carry: 'carry', back: 'skate', pass: 'pass', shot: 'shot' };

export interface StepJob {
  stepId: string;
  /** Generated from the drawing. */
  auto: string;
  /** What the player should read: the coach's own words if written, else `auto`. */
  text: string;
  /** The player does something in this step (moves, passes, receives or shoots). */
  active: boolean;
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function playerJobs(doc: DrillDoc, tl: Timeline, tokenId: string): StepJob[] {
  const me = doc.tokens.find((t) => t.id === tokenId);
  if (!me) return [];
  const puck = doc.tokens.find((t) => t.kind === 'puck');

  const who = (t: Token | undefined): string => {
    if (!t) return 'a teammate';
    if (t.kind === 'goalie') return t.team === me.team ? 'your goalie' : 'the goalie';
    const twin = doc.tokens.some((o) => o.id !== t.id && o.label === t.label && o.team !== t.team);
    return twin ? `${t.team === 'off' ? 'offense' : 'defense'} ${t.label}` : t.label || 'a teammate';
  };
  const tok = (id: string | null | undefined) => doc.tokens.find((t) => t.id === id);

  return doc.steps.map((step, i) => {
    const times = tl.times[i] ?? {};
    const t0 = tl.starts[i] ?? 0;
    const holderAt = (u: number) => (u <= 0.001 ? tl.startFrames[i]?.holder : frameAt(doc, tl, t0 + u - 0.001).holder) ?? null;
    const events: { at: number; text: string }[] = [];

    // who ends up with a pass: whoever is on it when it arrives, else (a lead pass skated onto) whoever has it at step end
    const stepEndHolder = (i + 1 < tl.startFrames.length ? tl.startFrames[i + 1] : tl.endFrame).holder;
    const receiverOf = (pass: DrawPath) => {
      const r = times[pass.id];
      if (!r) return null;
      const at = frameAt(doc, tl, t0 + r.end + 0.001).holder;
      if (at) return at;
      const lastPass = Object.entries(times)
        .filter(([id]) => doc.paths.find((q) => q.id === id)?.tokenId === puck?.id)
        .sort((a, b) => b[1].start - a[1].start)[0];
      return lastPass?.[0] === pass.id ? stepEndHolder : null;
    };

    const waitFor = (p: DrawPath): string => {
      let out = '';
      const src = p.after ? doc.paths.find((q) => q.id === p.after!.pathId && times[q.id]) : undefined;
      // "take the pass, then skate" already says it: no need for "when the pass is done"
      const afterMyCatch = src && src.kind === 'pass' && p.after!.at >= 0.95 && receiverOf(src) === me.id;
      if (src && !afterMyCatch) {
        const whose = src.kind === 'pass' || src.kind === 'shot' ? `the ${NOUN[src.kind]}` : `${who(tok(src.tokenId))}'s ${NOUN[src.kind]}`;
        const at = p.after!.at;
        out = `${at >= 0.95 ? `when ${whose} is done` : at <= 0.05 ? `as ${whose} starts` : `when ${whose} is ${Math.round(at * 100)}% done`}, `;
      }
      if ((p.delay ?? 0) > 0) out += `wait ${+(p.delay ?? 0).toFixed(1)}s, then `;
      return out;
    };

    for (const p of doc.paths) {
      const r = times[p.id];
      if (!r) continue;
      const end = p.points[p.points.length - 1];
      if (p.tokenId === me.id) {
        const verb = p.kind === 'carry' ? 'carry the puck to' : p.kind === 'back' ? 'skate backward to' : 'skate to';
        events.push({ at: r.start, text: `${waitFor(p)}${verb} ${spotName(end)}` });
      } else if (puck && p.tokenId === puck.id) {
        const passer = holderAt(r.start);
        if (passer === me.id) {
          if (p.kind === 'shot') events.push({ at: r.start, text: `${waitFor(p)}shoot on net` });
          else {
            const receiver = receiverOf(p);
            const to = receiver && receiver !== me.id ? who(tok(receiver)) : spotName(end);
            events.push({ at: r.start, text: `${waitFor(p)}pass to ${to}` });
          }
        } else if (p.kind === 'pass') {
          if (receiverOf(p) === me.id) events.push({ at: r.end, text: passer ? `take the pass from ${who(tok(passer))}` : 'pick up the puck' });
        }
      }
    }

    events.sort((a, b) => a.at - b.at);
    let auto: string;
    if (events.length) {
      auto = upper(events.map((e, j) => (j ? lower(e.text) : e.text)).join(', then '));
    } else if (me.kind === 'goalie') {
      auto = 'Stay in your crease and square up to the puck';
    } else {
      auto = tl.startFrames[i]?.holder === me.id ? 'Protect the puck and hold your spot' : 'Hold your spot and stay ready';
    }
    const custom = step.roles?.[me.id]?.trim();
    return { stepId: step.id, auto, text: custom || auto, active: events.length > 0 };
  });
}
