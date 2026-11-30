import { useCallback, useEffect, useRef, useState } from 'react';
import { ClockTrack, MAX_RECORDING_SECONDS, replayState, type RecEvent, type Recording, type ReplayStroke } from '../../../shared/recording';
import type { NewRecording, TalkSource } from '../lib/api';
import type { Playback } from '../lib/usePlayback';
import { Icon } from '../ui/Icon';
import type { InkEvent } from './ink';

export const fmtTime = (s: number) => {
  const v = Math.max(0, Math.floor(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
};

/** A board event before the recorder stamps its time. */
type Untimed = RecEvent extends infer E ? (E extends RecEvent ? Omit<E, 'at'> : never) : never;

const MIMES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];

function blobToBase64(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

export interface Take {
  duration: number;
  events: RecEvent[];
  audio: Blob | null;
  mime: string | null;
}

/**
 * Records a talk-through: the coach's voice (when a microphone is allowed) plus every board action, timed from
 * the moment Record was pressed. The board keeps working normally while it records.
 */
export function useRecorder(pb: Playback, focus: string | null, route: Record<string, string>) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [micOk, setMicOk] = useState(true);
  const s = useRef<{
    t0: number;
    events: RecEvent[];
    clock: ClockTrack;
    rec: MediaRecorder | null;
    chunks: Blob[];
    stream: MediaStream | null;
  } | null>(null);

  const now = () => (s.current ? (performance.now() - s.current.t0) / 1000 : 0);
  const push = useCallback((e: Untimed) => {
    if (s.current) s.current.events.push({ ...e, at: now() } as RecEvent);
  }, []);

  const start = async () => {
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      stream = null;
    }
    setMicOk(!!stream);
    let rec: MediaRecorder | null = null;
    const chunks: Blob[] = [];
    if (stream && typeof MediaRecorder !== 'undefined') {
      const mimeType = MIMES.find((m) => MediaRecorder.isTypeSupported?.(m));
      rec = new MediaRecorder(stream, mimeType ? { mimeType, audioBitsPerSecond: 48000 } : undefined);
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.start(1000);
    }
    const events: RecEvent[] = [];
    s.current = { t0: performance.now(), events, clock: new ClockTrack((e) => events.push(e)), rec, chunks, stream };
    s.current.clock.sample(0, pb.t, pb.playing ? pb.speed : 0);
    setElapsed(0);
    setRecording(true);
  };

  const stop = (): Promise<Take | null> => {
    const cur = s.current;
    s.current = null;
    setRecording(false);
    if (!cur) return Promise.resolve(null);
    const duration = Math.min(MAX_RECORDING_SECONDS, (performance.now() - cur.t0) / 1000);
    const done = (audio: Blob | null): Take => {
      cur.stream?.getTracks().forEach((t) => t.stop());
      return { duration, events: cur.events.filter((e) => e.at <= duration), audio, mime: audio ? audio.type || cur.rec?.mimeType || 'audio/webm' : null };
    };
    if (!cur.rec || cur.rec.state === 'inactive') return Promise.resolve(done(null));
    return new Promise((resolve) => {
      cur.rec!.onstop = () => resolve(done(cur.chunks.length ? new Blob(cur.chunks, { type: cur.rec!.mimeType }) : null));
      cur.rec!.stop();
    });
  };

  // the drill clock: written only when it changes course (play, pause, scrub, speed, end of step)
  useEffect(() => {
    s.current?.clock.sample(now(), pb.t, pb.playing ? pb.speed : 0);
  }, [pb.t, pb.playing, pb.speed]);

  useEffect(() => {
    if (recording) push({ k: 'focus', id: focus });
  }, [focus, recording, push]);

  useEffect(() => {
    if (recording) push({ k: 'route', route });
  }, [route, recording, push]);

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => {
      const e = now();
      setElapsed(e);
      if (e >= MAX_RECORDING_SECONDS) setElapsed(MAX_RECORDING_SECONDS);
    }, 250);
    return () => clearInterval(id);
  }, [recording]);

  // release the microphone if the viewer closes mid-recording
  useEffect(() => () => s.current?.stream?.getTracks().forEach((t) => t.stop()), []);

  return { recording, elapsed, micOk, start, stop, onInk: (e: InkEvent) => push(e) };
}

/** Plays a talk-through back: the audio (or a plain clock when there is none) drives the board. */
export function useReplay(
  pb: Playback,
  source: TalkSource | undefined,
  setFocus: (id: string | null) => void,
  setRoute: (r: Record<string, string>) => void,
) {
  const [rec, setRec] = useState<Recording | null>(null);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [strokes, setStrokes] = useState<ReplayStroke[]>([]);
  const [loading, setLoading] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);
  const clock = useRef({ base: 0, startedAt: 0 });
  const lastFocus = useRef<string | null | undefined>(undefined);
  const lastRoute = useRef('');
  const pbRef = useRef(pb);
  pbRef.current = pb;

  const read = () => {
    if (audio.current) return audio.current.currentTime;
    return clock.current.base + (playing ? (performance.now() - clock.current.startedAt) / 1000 : 0);
  };

  const show = useCallback(
    (r: Recording, a: number) => {
      const st = replayState(r.events, a, pbRef.current.timeline.total);
      // switch option first; the drill clock is re-applied once the new route's timeline is in place
      const routeKey = JSON.stringify(st.route);
      if (routeKey !== lastRoute.current) {
        lastRoute.current = routeKey;
        setRoute(st.route);
      }
      if (Math.abs(st.t - pbRef.current.t) > 1e-3 || !pbRef.current.active) pbRef.current.seek(st.t);
      if (st.focus !== lastFocus.current) {
        lastFocus.current = st.focus;
        setFocus(st.focus);
      }
      setStrokes(st.strokes);
      setAt(a);
    },
    [setFocus, setRoute],
  );

  // a route change gives the drill a new timeline: put the board back where the recording says
  const atRef = useRef(0);
  atRef.current = at;
  useEffect(() => {
    if (rec) show(rec, atRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pb.timeline]);

  useEffect(() => {
    if (!rec || !playing) return;
    let raf = 0;
    const tick = () => {
      const a = Math.min(rec.duration, read());
      show(rec, a);
      if (a >= rec.duration) {
        audio.current?.pause();
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec, playing, show]);

  const play = async () => {
    if (!rec) return;
    let from = read();
    if (from >= rec.duration - 0.05) {
      from = 0;
      if (audio.current) audio.current.currentTime = 0;
    }
    clock.current = { base: from, startedAt: performance.now() };
    if (audio.current && !(await audio.current.play().then(() => true, () => false))) return;
    setPlaying(true);
  };

  const pause = () => {
    clock.current = { base: read(), startedAt: performance.now() };
    audio.current?.pause();
    setPlaying(false);
  };

  const seek = (a: number) => {
    if (!rec) return;
    const v = Math.max(0, Math.min(rec.duration, a));
    if (audio.current) audio.current.currentTime = v;
    clock.current = { base: v, startedAt: performance.now() };
    show(rec, v);
  };

  const close = () => {
    audio.current?.pause();
    audio.current = null;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
    setRec(null);
    setPlaying(false);
    setStrokes([]);
    lastFocus.current = undefined;
    lastRoute.current = '';
    setFocus(null);
    pbRef.current.pause();
  };

  const open = async (r: Recording) => {
    close();
    pbRef.current.pause();
    setLoading(true);
    try {
      if (r.hasAudio && source) {
        const res = await fetch(source.audioUrl(r.id), { credentials: 'same-origin' });
        if (res.ok) {
          url.current = URL.createObjectURL(await res.blob());
          audio.current = new Audio(url.current);
          audio.current.preload = 'auto';
        }
      }
    } finally {
      setLoading(false);
    }
    clock.current = { base: 0, startedAt: performance.now() };
    setRec(r);
    show(r, 0);
    // start straight away; if the browser wants a fresh tap before sound (iOS after a download), wait paused on Play
    const ok = audio.current ? await audio.current.play().then(() => true, () => false) : true;
    clock.current = { base: 0, startedAt: performance.now() };
    setPlaying(ok);
  };

  useEffect(() => () => {
    audio.current?.pause();
    if (url.current) URL.revokeObjectURL(url.current);
  }, []);

  return { rec, at, playing, strokes, loading, open, close, play, pause, seek };
}

/** Red "REC" pill shown while recording. */
export function RecordBar({ elapsed, micOk, onStop }: { elapsed: number; micOk: boolean; onStop: () => void }) {
  return (
    <div className="v-rec glass" role="status">
      <i className="rec-dot" aria-hidden="true" />
      <b>REC {fmtTime(elapsed)}</b>
      {!micOk && <small>No microphone: recording the board only</small>}
      <button className="btn danger-solid" onClick={onStop}>
        Stop
      </button>
    </div>
  );
}

/** Name and save (or throw away) a finished take. */
export function SaveTake({
  take,
  defaultTitle,
  onSave,
  onDiscard,
}: {
  take: Take;
  defaultTitle: string;
  onSave: (r: NewRecording) => Promise<void>;
  onDiscard: () => void;
}) {
  const [title, setTitle] = useState(defaultTitle);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const audio = take.audio ? await blobToBase64(take.audio) : undefined;
      await onSave({ title, duration: take.duration, events: take.events, audio, mime: take.mime?.split(';')[0] ?? undefined });
    } catch (e) {
      setError((e as Error).message || 'Could not save');
      setBusy(false);
    }
  };
  return (
    <div className="v-modal" role="dialog" aria-label="Save talk-through">
      <div className="v-save glass">
        <h2>Save talk-through</h2>
        <p className="muted">
          {fmtTime(take.duration)} {take.audio ? 'with your voice' : 'without sound'}. Players can watch it from this drill and from shared links.
        </p>
        <label>
          Title
          <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </label>
        {error && <p className="error">{error}</p>}
        <div className="quiz-actions">
          <button className="btn" onClick={onDiscard} disabled={busy}>
            Discard
          </button>
          <button className="btn primary" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Transport for watching a talk-through. */
export function ReplayBar({ r, replay }: { r: Recording; replay: ReturnType<typeof useReplay> }) {
  return (
    <div className="v-replay glass">
      <div className="v-replay-head">
        <Icon name="mic" size={18} />
        <b>{r.title}</b>
        <button className="icon-btn" onClick={replay.close} aria-label="Stop watching">
          <Icon name="close" size={18} />
        </button>
      </div>
      <div className="v-replay-row">
        <button className="round play" onClick={replay.playing ? replay.pause : replay.play} aria-label={replay.playing ? 'Pause' : 'Play'}>
          <Icon name={replay.playing ? 'pause' : 'play'} size={26} />
        </button>
        <input
          type="range"
          min={0}
          max={Math.max(0.01, r.duration)}
          step={0.05}
          value={replay.at}
          onChange={(e) => replay.seek(Number(e.target.value))}
          aria-label="Talk-through position"
        />
        <span className="v-replay-time">
          {fmtTime(replay.at)} / {fmtTime(r.duration)}
        </span>
      </div>
    </div>
  );
}
