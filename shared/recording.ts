import type { Pt } from './types';

/**
 * A coach's recorded talk-through: their voice plus everything they did on the board, as timed events.
 * `at` is seconds from the start of the recording. Replaying = reading the state at the audio's current time.
 */
export type RecEvent =
  /** Drill clock: at `at` the drill was at time `t`, moving at `rate` drill-seconds per second (0 = paused). */
  | { at: number; k: 't'; t: number; rate: number }
  | { at: number; k: 'focus'; id: string | null }
  /** Which option was showing at each read (see shared/reads.ts). */
  | { at: number; k: 'route'; route: Record<string, string> }
  | { at: number; k: 'down'; id: number; color: string; width: number; laser: boolean; p: Pt }
  | { at: number; k: 'pt'; id: number; p: Pt[] }
  | { at: number; k: 'up'; id: number }
  | { at: number; k: 'undo' }
  | { at: number; k: 'clear' };

export interface Recording {
  id: number;
  title: string;
  /** Seconds. */
  duration: number;
  events: RecEvent[];
  hasAudio: boolean;
  createdAt: string;
}

export const MAX_RECORDING_SECONDS = 15 * 60;
export const MAX_RECORDINGS_PER_DRILL = 20;
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
export const AUDIO_MIME = /^audio\/(webm|mp4|ogg|mpeg|aac|x-m4a)(;[\w=.,\s-]*)?$/;

/** Replayed laser strokes linger this long after the finger lifts, like the live laser. */
export const LASER_LINGER_S = 1.7;
/** Allowed drift (s) between the predicted and actual drill clock before a new clock event is written. */
const CLOCK_SLOP = 0.05;

export interface ReplayStroke {
  id: number;
  points: Pt[];
  color: string;
  width: number;
  laser: boolean;
  fading: boolean;
}

export interface ReplayState {
  t: number;
  focus: string | null;
  route: Record<string, string>;
  strokes: ReplayStroke[];
}

/** Drill clock implied by a clock event at a later moment. */
const clockAt = (e: { at: number; t: number; rate: number }, at: number) => e.t + Math.max(0, at - e.at) * e.rate;

/**
 * Writes the drill clock only when it stops following the last prediction (play, pause, seek, speed change,
 * end of a step), so a minute of plain playback is one event, not thousands.
 */
export class ClockTrack {
  private last: { at: number; t: number; rate: number } | null = null;
  constructor(private emit: (e: RecEvent) => void) {}
  sample(at: number, t: number, rate: number) {
    const l = this.last;
    if (l && l.rate === rate && Math.abs(clockAt(l, at) - t) <= CLOCK_SLOP) return;
    this.last = { at, t, rate };
    this.emit({ at, k: 't', t, rate });
  }
}

/** Everything on the board at `at` seconds into the recording. Events must be in time order. */
export function replayState(events: RecEvent[], at: number, total = Infinity): ReplayState {
  let clock: { at: number; t: number; rate: number } | null = null;
  let focus: string | null = null;
  let route: Record<string, string> = {};
  const strokes = new Map<number, ReplayStroke & { upAt?: number }>();
  for (const e of events) {
    if (e.at > at) break;
    switch (e.k) {
      case 't':
        clock = e;
        break;
      case 'focus':
        focus = e.id;
        break;
      case 'route':
        route = e.route;
        break;
      case 'down':
        strokes.set(e.id, { id: e.id, points: [e.p], color: e.color, width: e.width, laser: e.laser, fading: false });
        break;
      case 'pt': {
        const s = strokes.get(e.id);
        if (s) s.points = s.points.concat(e.p);
        break;
      }
      case 'up': {
        const s = strokes.get(e.id);
        if (s) s.upAt = e.at;
        break;
      }
      case 'undo': {
        const ink = [...strokes.values()].filter((s) => !s.laser);
        const lastInk = ink[ink.length - 1];
        if (lastInk) strokes.delete(lastInk.id);
        break;
      }
      case 'clear':
        strokes.clear();
        break;
    }
  }
  const visible: ReplayStroke[] = [];
  for (const s of strokes.values()) {
    if (s.laser && s.upAt !== undefined) {
      if (at - s.upAt >= LASER_LINGER_S) continue;
      visible.push({ ...s, fading: true });
    } else visible.push(s);
  }
  const t = clock ? Math.min(total, clockAt(clock, at)) : 0;
  return { t, focus, route, strokes: visible };
}

const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
const pt = (v: unknown): Pt | null => {
  if (!v || typeof v !== 'object') return null;
  const x = num((v as Pt).x, -10, 210);
  const y = num((v as Pt).y, -10, 95);
  return x === null || y === null ? null : { x, y };
};

/** Server-side clean-up: keep only well-formed events, in time order, within the recording's length. */
export function sanitizeEvents(raw: unknown, duration: number): RecEvent[] | null {
  if (!Array.isArray(raw) || raw.length > 200_000) return null;
  const out: RecEvent[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const e = r as Record<string, unknown>;
    const at = num(e.at, 0, duration);
    if (at === null) continue;
    const id = num(e.id, 0, 1e9);
    switch (e.k) {
      case 't': {
        const t = num(e.t, 0, 1e5);
        const rate = num(e.rate, 0, 8);
        if (t !== null && rate !== null) out.push({ at, k: 't', t, rate });
        break;
      }
      case 'focus':
        out.push({ at, k: 'focus', id: typeof e.id === 'string' ? e.id.slice(0, 40) : null });
        break;
      case 'route': {
        const r: Record<string, string> = {};
        if (e.route && typeof e.route === 'object') {
          for (const [key, v] of Object.entries(e.route as Record<string, unknown>).slice(0, 50)) {
            if (typeof v === 'string' && key.length <= 40 && v.length <= 40) r[key] = v;
          }
        }
        out.push({ at, k: 'route', route: r });
        break;
      }
      case 'down': {
        const p = pt(e.p);
        const width = num(e.width, 0.1, 6);
        const color = typeof e.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(e.color) ? e.color : null;
        if (id !== null && p && width !== null && color) out.push({ at, k: 'down', id, color, width, laser: e.laser === true, p });
        break;
      }
      case 'pt': {
        const ps = Array.isArray(e.p) ? e.p.slice(0, 500).map(pt).filter((x): x is Pt => !!x) : [];
        if (id !== null && ps.length) out.push({ at, k: 'pt', id, p: ps });
        break;
      }
      case 'up':
        if (id !== null) out.push({ at, k: 'up', id });
        break;
      case 'undo':
      case 'clear':
        out.push({ at, k: e.k });
        break;
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
