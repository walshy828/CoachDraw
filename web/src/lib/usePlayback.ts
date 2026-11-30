import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildTimeline, frameAt, inFlight, pathProgress, stepIndexAt, type Frame, type Timeline } from '../../../shared/playback';
import type { DrillDoc } from '../../../shared/types';

export type PlayMode = 'all' | 'step';

export interface Playback {
  timeline: Timeline;
  /** True once the coach has pressed play/seek; false means "show the editing view". */
  active: boolean;
  playing: boolean;
  t: number;
  speed: number;
  mode: PlayMode;
  loop: boolean;
  stepIndex: number;
  frame: Frame;
  /** While playing/scrubbed: how far each line of the current step has been travelled (null when editing). */
  progress: Record<string, number> | null;
  setSpeed: (s: number) => void;
  setMode: (m: PlayMode) => void;
  setLoop: (v: boolean) => void;
  toggle: () => void;
  pause: () => void;
  stop: () => void;
  seek: (t: number) => void;
  goStep: (i: number) => void;
  /** Play just this step from its start. */
  playStep: (i: number) => void;
  next: () => void;
  prev: () => void;
  /** Drill-seconds per second right now (speed, slowed while a pass is in flight; 0 when paused). */
  rateNow: () => number;
}

/** Playback rate while a pass or shot is travelling, when slow-motion passes are on. */
export const SLOW_PASS_RATE = 0.4;

/**
 * `holdAfter`: step indexes after which playback pauses on its own (steps a read follows), so players can be
 * asked what they see before the play goes on.
 */
export function usePlayback(doc: DrillDoc, editingStepIndex = 0, holdAfter: number[] = [], slowPasses = false): Playback {
  const timeline = useMemo(() => buildTimeline(doc), [doc]);
  const holds = holdAfter.map((i) => timeline.starts[i + 1]).filter((h) => h !== undefined);
  const [active, setActive] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [mode, setMode] = useState<PlayMode>('all');
  const [loop, setLoop] = useState(false);
  const ref = useRef({ t: 0, speed: 1, mode: 'all' as PlayMode, loop: false, tl: timeline, holds, slow: slowPasses, rate: 0 });
  ref.current.loop = loop;
  ref.current.speed = speed;
  ref.current.mode = mode;
  ref.current.tl = timeline;
  ref.current.holds = holds;
  ref.current.slow = slowPasses;

  const apply = useCallback((v: number) => {
    ref.current.t = v;
    setT(v);
  }, []);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      // the first frame's timestamp can be a little before the effect ran: never step the clock backwards
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
      last = now;
      const { tl, mode: m, speed: sp } = ref.current;
      const i = stepIndexAt(tl, ref.current.t);
      const limit = m === 'step' ? tl.starts[i] + tl.durations[i] : tl.total;
      // slow motion while the puck travels, so young eyes can follow the pass
      const rate = sp * (ref.current.slow && inFlight(tl, ref.current.t) ? SLOW_PASS_RATE : 1);
      ref.current.rate = rate;
      const nt = ref.current.t + dt * rate;
      const hold = ref.current.holds.find((h) => ref.current.t < h - 1e-6 && nt >= h && h < limit);
      if (hold !== undefined) {
        apply(hold);
        setPlaying(false);
        return;
      }
      if (nt >= limit) {
        if (ref.current.loop) {
          // restart the whole drill, or just this step, and keep going
          apply(m === 'step' ? tl.starts[i] : 0);
          raf = requestAnimationFrame(tick);
          return;
        }
        apply(limit);
        setPlaying(false);
        return;
      }
      apply(nt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, apply]);

  const stepIndex = active ? stepIndexAt(timeline, t) : Math.min(editingStepIndex, Math.max(0, doc.steps.length - 1));
  const frame = active
    ? frameAt(doc, timeline, t)
    : (timeline.startFrames[stepIndex] ?? timeline.endFrame);

  const progress = useMemo(() => (active ? pathProgress(timeline, t) : null), [active, timeline, t]);

  const toggle = useCallback(() => {
    const tl = ref.current.tl;
    if (playing) return setPlaying(false);
    let start = ref.current.t;
    if (!active) {
      start = ref.current.mode === 'step' ? (tl.starts[editingStepIndex] ?? 0) : 0;
    } else {
      const i = stepIndexAt(tl, start);
      const end = ref.current.mode === 'step' ? tl.starts[i] + tl.durations[i] : tl.total;
      if (start >= end - 0.001) start = ref.current.mode === 'step' ? tl.starts[i] : 0;
    }
    apply(start);
    setActive(true);
    setPlaying(true);
  }, [playing, active, editingStepIndex, apply]);

  const seek = useCallback(
    (v: number) => {
      setActive(true);
      setPlaying(false);
      apply(Math.max(0, Math.min(ref.current.tl.total, v)));
    },
    [apply],
  );

  const goStep = useCallback(
    (i: number) => {
      const tl = ref.current.tl;
      const idx = Math.max(0, Math.min(tl.starts.length - 1, i));
      seek(tl.starts[idx] ?? 0);
    },
    [seek],
  );

  const playStep = useCallback(
    (i: number) => {
      const tl = ref.current.tl;
      ref.current.mode = 'step';
      setMode('step');
      apply(tl.starts[i] ?? 0);
      setActive(true);
      setPlaying(true);
    },
    [apply],
  );

  return {
    timeline,
    playStep,
    active,
    playing,
    t,
    speed,
    mode,
    loop,
    stepIndex,
    frame,
    progress,
    setSpeed,
    setMode,
    setLoop,
    toggle,
    pause: () => setPlaying(false),
    stop: () => {
      setPlaying(false);
      setActive(false);
      apply(0);
    },
    seek,
    goStep,
    next: () => goStep(stepIndex + 1),
    rateNow: () => (playing ? ref.current.rate || speed : 0),
    prev: () => {
      const tl = ref.current.tl;
      // first press rewinds to the start of the current step, second press goes back one
      const within = active && t - (tl.starts[stepIndex] ?? 0) > 0.3;
      goStep(within ? stepIndex : stepIndex - 1);
    },
  };
}
