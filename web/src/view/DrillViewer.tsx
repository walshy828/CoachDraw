import { useEffect, useMemo, useRef, useState } from 'react';
import type { Drill } from '../../../shared/types';
import { DrillSheet } from '../editor/DrillSheet';
import { exportPng, safeName } from '../lib/exportImage';
import { useFitRotation } from '../lib/useFitRotation';
import { usePlayback } from '../lib/usePlayback';
import { DrillView, tokenColor, TokenScale } from '../rink/DrillView';
import { playerJobs } from '../../../shared/roles';
import { Icon, Logo } from '../ui/Icon';
import { INK_COLORS, INK_WIDTHS, InkLayer, useInk } from './ink';
import { QuizCard, QuizLayer, useQuiz } from './quiz';
import { fmtTime, RecordBar, ReplayBar, SaveTake, useRecorder, useReplay, type Take } from './talk';
import type { TalkSource } from '../lib/api';
import { MAX_RECORDING_SECONDS, type Recording } from '../../../shared/recording';
import { readsOnRoute, routeDoc, type Route } from '../../../shared/reads';

const SPEEDS = [0.5, 1, 2];
const HIDE_AFTER_MS = 3500;
const HINT_KEY = 'coachdraw.followHint';
const SWIPE_PX = 70;
const SLOW_KEY = 'coachdraw.slowPasses';

interface Props {
  drill: Drill;
  /** Back arrow in the top-left (the owner's library). Omitted on shared links. */
  onExit?: () => void;
  /** Pencil button to jump to the editor (owner only). */
  onEdit?: () => void;
  /** Coach talk-throughs: where to load them from, and (owner only) save/delete them. */
  talk?: TalkSource;
  /** Inside a practice: which drill this is, today's focus, and stepping to the neighbours. */
  practice?: { index: number; total: number; focus?: string; onPrev?: () => void; onNext?: () => void; exitLabel?: string };
}

/**
 * Full-screen presenter for phones and tablets. The ice takes the whole screen; every control floats over it and
 * tucks away while the drill plays. The pen opens a telestrator tray for temporary drawing.
 */
export function DrillViewer({ drill, onExit, onEdit, talk, practice }: Props) {
  // with reads the drill plays along one route: the chosen option at each fork
  const [route, setRoute] = useState<Route>({});
  const doc = useMemo(() => routeDoc(drill.doc, route), [drill.doc, route]);
  const forks = useMemo(() => readsOnRoute(drill.doc, route), [drill.doc, route]);
  // slow motion on passes: on by default for the youngest paces, then whatever this device last chose
  const [slowPasses, setSlowPasses] = useState(() => {
    const saved = localStorage.getItem(SLOW_KEY);
    return saved ? saved === '1' : drill.doc.pace === 'u9' || drill.doc.pace === 'u11';
  });
  const pb = usePlayback(doc, 0, forks.map((f) => f.afterIndex), slowPasses);
  const [turn, setTurn] = useState<boolean | null>(null);
  const fit = useFitRotation(drill.rinkView, turn);
  const [chrome, setChrome] = useState(true);
  const [drawing, setDrawing] = useState(false);
  const [palette, setPalette] = useState(false);
  const [notes, setNotes] = useState(false);
  const [bump, setBump] = useState(0);
  const [focus, setFocus] = useState<string | null>(null);
  const [allJobs, setAllJobs] = useState(false);
  const [hint, setHint] = useState(() => localStorage.getItem(HINT_KEY) !== '1');
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);
  const swiped = useRef(false);
  const sheet = useRef<SVGSVGElement | null>(null);
  const quiz = useQuiz(doc, pb, fit.rotated);
  const quizOn = !!quiz.q;
  const quizExit = useRef(quiz.exit);
  quizExit.current = quiz.exit;
  const canQuiz = doc.steps.length > 0 && doc.tokens.some((t) => t.kind === 'player' || t.kind === 'goalie');
  const recorder = useRecorder(pb, focus, route);
  const ink = useInk(fit.rotated, recorder.onInk);
  const replay = useReplay(pb, talk, setFocus, setRoute);
  const replayOn = !!replay.rec;
  const [takes, setTakes] = useState<Recording[]>([]);
  const [take, setTake] = useState<Take | null>(null);
  const canRecord = !!talk?.save;

  useEffect(() => {
    talk?.list().then(setTakes).catch(() => setTakes([]));
  }, [talk]);

  const startRecording = async () => {
    setNotes(false);
    await recorder.start();
    poke();
  };
  const stopRecording = async () => {
    setDrawing(false);
    setPalette(false);
    const t = await recorder.stop();
    if (t && t.duration >= 1) setTake(t);
  };
  // hard stop at the length limit
  useEffect(() => {
    if (recorder.recording && recorder.elapsed >= MAX_RECORDING_SECONDS) void stopRecording();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder.recording, recorder.elapsed]);

  // paused right where a read happens: ask what the player sees before the play goes on
  const atFork =
    pb.active && !pb.playing && !quizOn && !replayOn && !drawing
      ? forks.find((f) => Math.abs(pb.t - (pb.timeline.starts[f.afterIndex + 1] ?? -1)) < 0.02)
      : undefined;
  const chooseOption = (readId: string, optionId: string, play: boolean) => {
    setRoute((r) => ({ ...r, [readId]: optionId }));
    if (play) pb.toggle();
  };

  const watch = (r: Recording) => {
    setNotes(false);
    setDrawing(false);
    quiz.exit();
    void replay.open(r);
  };

  const step = doc.steps[pb.stepIndex];
  const hasNotes = !!(drill.description || drill.notes || doc.steps.length);
  const meta = [drill.category, drill.ageGroup, drill.durationMin ? `${drill.durationMin} min` : ''].filter(Boolean).join(' · ');
  const bars = chrome && !drawing;

  const poke = () => {
    setChrome(true);
    setBump((b) => b + 1);
  };

  // controls tuck away a few seconds after the drill starts playing
  useEffect(() => {
    if (!chrome || !pb.playing || drawing || notes || quizOn) return;
    const t = setTimeout(() => setChrome(false), HIDE_AFTER_MS);
    return () => clearTimeout(t);
  }, [chrome, pb.playing, drawing, notes, bump, quizOn]);

  // keep the screen on while the coach is standing at the boards
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const grab = () => {
      if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => {});
    };
    grab();
    document.addEventListener('visibilitychange', grab);
    return () => {
      document.removeEventListener('visibilitychange', grab);
      lock?.release().catch(() => {});
    };
  }, []);

  const toggleRef = useRef(pb.toggle);
  toggleRef.current = pb.toggle;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return;
      if (e.key === ' ' && el.tagName !== 'BUTTON') {
        e.preventDefault();
        toggleRef.current();
      } else if (e.key === 'ArrowRight') navRef2.current.goNext();
      else if (e.key === 'ArrowLeft') navRef2.current.goPrev();
      else if (e.key === 'Escape') {
        setDrawing(false);
        setNotes(false);
        setFocus(null);
        quizExit.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const startDrawing = () => {
    pb.pause(); // freeze the frame so the coach can mark it up
    setPalette(false);
    setDrawing(true);
  };
  const stopDrawing = () => {
    setDrawing(false);
    setPalette(false);
    poke();
  };

  const ticks = useMemo(
    () => (pb.timeline.total > 0 ? pb.timeline.starts.slice(1).map((s) => (s / pb.timeline.total) * 100) : []),
    [pb.timeline],
  );
  const pct = pb.timeline.total > 0 ? (pb.t / pb.timeline.total) * 100 : 0;
  const nextSpeed = () => pb.setSpeed(SPEEDS[(SPEEDS.indexOf(pb.speed) + 1) % SPEEDS.length]);

  // in "pause after each step" mode the arrows play the next/previous step straight away
  const stepMode = pb.mode === 'step';
  const goNext = () => (stepMode ? pb.playStep(Math.min(doc.steps.length - 1, pb.stepIndex + 1)) : pb.next());
  const goPrev = () => {
    if (!stepMode) return pb.prev();
    const within = pb.active && pb.t - (pb.timeline.starts[pb.stepIndex] ?? 0) > 0.3;
    pb.playStep(Math.max(0, within ? pb.stepIndex : pb.stepIndex - 1));
  };
  const navRef2 = useRef({ goNext, goPrev });
  navRef2.current = { goNext, goPrev };

  const focused = doc.tokens.find((t) => t.id === focus);
  const focusName = focused ? `${focused.team === 'off' ? 'Offense' : 'Defense'} ${focused.label}`.trim() : '';
  const jobs = useMemo(() => (focus ? playerJobs(doc, pb.timeline, focus) : []), [doc, pb.timeline, focus]);
  const job = jobs[pb.stepIndex];
  const clearHint = () => {
    setHint(false);
    localStorage.setItem(HINT_KEY, '1');
  };

  /** Tap a skater to follow them; tap them again to release. */
  const onStageTap = (e: React.MouseEvent) => {
    if (drawing || replayOn) return;
    if (quiz.q) {
      // in a quiz the ice is for answering; before it starts, tapping a player picks who you are
      if (quiz.q.phase === 'pick') {
        const el = (e.target as Element).closest?.('[data-kind="token"]') as SVGElement | null;
        const tok = el && doc.tokens.find((t) => t.id === el.dataset.id);
        if (tok && (tok.kind === 'player' || tok.kind === 'goalie')) quiz.pick(tok.id);
      }
      return;
    }
    if (swiped.current) {
      swiped.current = false;
      return;
    }
    const el = (e.target as Element).closest?.('[data-kind="token"]') as SVGElement | null;
    const tok = el && doc.tokens.find((t) => t.id === el.dataset.id);
    if (tok && (tok.kind === 'player' || tok.kind === 'goalie')) {
      setFocus((f) => (f === tok.id ? null : tok.id));
      setAllJobs(false);
      clearHint();
      return;
    }
    if (notes) return setNotes(false);
    chrome ? setChrome(false) : poke();
  };

  const pointerHandlers = drawing
    ? {
        onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => ink.handlers.onPointerDown(e, () => setPalette(false)),
        onPointerMove: ink.handlers.onPointerMove,
        onPointerUp: ink.handlers.onPointerUp,
        onPointerCancel: ink.handlers.onPointerCancel,
      }
    : quiz.handlers;

  const startQuiz = () => {
    setDrawing(false);
    setNotes(false);
    setAllJobs(false);
    quiz.start(focus);
    setFocus(null);
    poke();
  };

  return (
    <div className={`viewer ${bars ? 'bars' : ''} ${drawing ? 'drawing' : ''} ${recorder.recording ? 'recording' : ''}`}>
      <div
        className="viewer-stage"
        ref={fit.ref}
        onClick={onStageTap}
        onPointerDown={(e) => {
          swiped.current = false;
          swipe.current = drawing || quizOn || replayOn ? null : { x: e.clientX, y: e.clientY, id: e.pointerId };
        }}
        onPointerUp={(e) => {
          const g = swipe.current;
          swipe.current = null;
          if (!g || g.id !== e.pointerId) return;
          const dx = e.clientX - g.x;
          if (Math.abs(dx) < SWIPE_PX || Math.abs(e.clientY - g.y) > Math.abs(dx) * 0.6) return;
          // swipe left = next step, swipe right = back, like turning pages of a playbook
          swiped.current = true;
          dx < 0 ? goNext() : goPrev();
          poke();
        }}
      >
        <TokenScale.Provider value={fit.tokenScale}>
        <DrillView
          doc={doc}
          view={drill.rinkView}
          frame={pb.frame}
          activeStepId={step?.id}
          pathMode="upto-active"
          progress={pb.progress}
          focusId={quizOn ? null : focus}
          selected={quiz.q?.tokenId ? { kind: 'token', id: quiz.q.tokenId } : null}
          hideActive={quiz.q?.phase === 'guess' || quiz.q?.phase === 'pick' || !!atFork}
          badges
          rotated={fit.rotated}
          className={`rink-svg ${drawing ? 'inking' : ''} ${quiz.q?.phase === 'guess' ? 'quizzing' : ''}`}
          overlay={
            <>
              <InkLayer strokes={replayOn ? replay.strokes : ink.strokes} />
              {quiz.q && <QuizLayer q={quiz.q} doc={doc} tl={pb.timeline} />}
            </>
          }
          {...pointerHandlers}
        />
        </TokenScale.Provider>
      </div>

      <div className="viewer-progress" aria-hidden="true">
        <i style={{ width: `${pct}%` }} />
      </div>

      {/* top: back, title, and the two things you reach for mid-drill */}
      <header className="v-top">
        <div className="bar-pill glass left">
          {onExit && (
            <button className="icon-btn" onClick={onExit} aria-label={practice?.exitLabel ?? 'Back to your drills'}>
              <Icon name="back" />
            </button>
          )}
          {!onExit && <span className="brand" aria-hidden="true"><Logo size={30} /></span>}
          <h1 className="shared-title">{drill.name}</h1>
          {practice && (
            <span className="v-practice-nav nav-top">
              <button className="icon-btn" onClick={practice.onPrev} disabled={!practice.onPrev} aria-label="Previous drill">
                <Icon name="prev" size={18} />
              </button>
              <small>
                {practice.index + 1}/{practice.total}
              </small>
              <button className="icon-btn" onClick={practice.onNext} disabled={!practice.onNext} aria-label="Next drill">
                <Icon name="next" size={18} />
              </button>
            </span>
          )}
        </div>
        <div className="bar-pill glass right">
          {ink.hasInk && (
            <button className="icon-btn" onClick={ink.clear} aria-label="Clear drawing">
              <Icon name="erase" />
            </button>
          )}
          {canRecord && !recorder.recording && !quizOn && !replayOn && (
            <button className="icon-btn rec-btn" onClick={startRecording} aria-label="Record a talk-through" title="Record a talk-through (your voice + the board)">
              <Icon name="rec" />
            </button>
          )}
          {canQuiz && !recorder.recording && !replayOn && (
            <button className={`icon-btn ${quizOn ? 'on' : ''}`} onClick={quizOn ? quiz.exit : startQuiz} aria-label={quizOn ? 'Leave quiz' : 'Quiz: where do I go?'} title="Quiz: where do I go?">
              <Icon name="quiz" />
            </button>
          )}
          {!replayOn && (
            <button className="icon-btn" onClick={startDrawing} aria-label="Draw on the ice">
              <Icon name="pen" />
            </button>
          )}
          {hasNotes && (
            <button className={`icon-btn ${notes ? 'on' : ''}`} onClick={() => setNotes((v) => !v)} aria-label="Steps and notes" aria-expanded={notes}>
              <Icon name="steps" />
            </button>
          )}
          {onEdit && (
            <button className="icon-btn" onClick={onEdit} aria-label="Edit drill">
              <Icon name="edit" />
            </button>
          )}
        </div>
      </header>

      {/* "what do I do?": the followed player's job, which stays up while the drill plays */}
      {focused && job && !drawing && !quizOn && !atFork && (
        <section className={`v-role glass ${bars ? '' : 'up'}`} aria-label={`${focusName}'s job`} aria-live="polite">
          <header>
            <i style={{ background: tokenColor(doc, focused) }} />
            <b>{focusName}</b>
            <span>
              Step {pb.stepIndex + 1} of {doc.steps.length}
            </span>
            <button className="chip-btn" onClick={() => setAllJobs((v) => !v)} aria-expanded={allJobs}>
              {allJobs ? 'Hide steps' : 'All steps'}
            </button>
            <button className="icon-btn" onClick={() => setFocus(null)} aria-label="Stop following">
              <Icon name="close" size={18} />
            </button>
          </header>
          {allJobs ? (
            <ol>
              {jobs.map((j, i) => (
                <li key={j.stepId} className={`${i === pb.stepIndex ? 'on' : ''} ${j.active ? '' : 'idle'}`}>
                  <button onClick={() => pb.goStep(i)}>
                    <b>{i + 1}</b>
                    <span>{j.text}</span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className={job.active ? '' : 'idle'}>{job.text}</p>
          )}
        </section>
      )}

      {recorder.recording && (
        <div className="v-rec-wrap">
          <RecordBar elapsed={recorder.elapsed} micOk={recorder.micOk} onStop={stopRecording} />
        </div>
      )}

      {replay.rec && (
        <div className="v-quiz-wrap">
          <ReplayBar r={replay.rec} replay={replay} />
        </div>
      )}

      {take && talk?.save && (
        <SaveTake
          take={take}
          defaultTitle={`Talk-through ${takes.length + 1}`}
          onDiscard={() => setTake(null)}
          onSave={async (r) => {
            const saved = await talk.save!(r);
            setTakes((all) => [saved, ...all]);
            setTake(null);
          }}
        />
      )}

      {quizOn && !drawing && (
        <div className="v-quiz-wrap">
          <QuizCard quiz={quiz} doc={doc} tl={pb.timeline} playing={pb.playing} />
        </div>
      )}

      {/* bottom: coaching point + transport */}
      {atFork && (
        <div className="v-quiz-wrap">
          <section className="v-quiz v-read glass" aria-label="Read" aria-live="polite">
            <header>
              <Icon name="fork" size={18} />
              <b>Read · after step {atFork.afterIndex + 1}</b>
            </header>
            <p className="quiz-q">{atFork.read.question || "What's the read?"}</p>
            <div className="read-choices">
              {atFork.read.options.map((o, i) => (
                <button key={o.id} className="btn" onClick={() => chooseOption(atFork.read.id, o.id, true)}>
                  {o.label || `Option ${i + 1}`}
                </button>
              ))}
            </div>
            <div className="quiz-actions">
              <button
                className="btn"
                onClick={() => {
                  pb.goStep(atFork.afterIndex);
                  pb.toggle();
                }}
              >
                Watch again
              </button>
            </div>
          </section>
        </div>
      )}

      <footer className="v-bottom" hidden={quizOn || replayOn || !!atFork}>
        {practice && (
          <div className="v-practice-nav nav-bottom glass">
            <button className="icon-btn" onClick={practice.onPrev} disabled={!practice.onPrev} aria-label="Previous drill">
              <Icon name="prev" size={18} />
            </button>
            <small>
              Drill {practice.index + 1} of {practice.total}
            </small>
            <button className="icon-btn" onClick={practice.onNext} disabled={!practice.onNext} aria-label="Next drill">
              <Icon name="next" size={18} />
            </button>
          </div>
        )}
        {takes[0] && !recorder.recording && !drawing && (
          <button className="v-watch glass" onClick={() => watch(takes[0])} disabled={replay.loading}>
            <Icon name="mic" size={18} />
            <span>
              <b>{replay.loading ? 'Loading…' : "Coach's talk-through"}</b> {takes[0].title} · {fmtTime(takes[0].duration)}
            </span>
          </button>
        )}
        {practice?.focus && chrome && !drawing && <div className="v-follow glass hint focus">Focus: {practice.focus}</div>}
        {!focused && hint && chrome && !drawing && !practice?.focus && <div className="v-follow glass hint">Tap a player to see their job</div>}
        {step && (step.title || step.caption) && (
          <button className="v-caption glass" onClick={() => setNotes(true)} aria-label="Open steps">
            <b>
              {pb.stepIndex + 1}/{doc.steps.length}
              {step.title ? ` · ${step.title}` : ''}
            </b>
            {step.caption && <span>{step.caption}</span>}
          </button>
        )}
        <div className="v-transport glass">
          <button className="round" aria-label="Previous step" onClick={() => (goPrev(), poke())}>
            <Icon name="prev" />
          </button>
          <button className="round play" aria-label={pb.playing ? 'Pause' : 'Play'} onClick={() => (pb.toggle(), poke())}>
            <Icon name={pb.playing ? 'pause' : 'play'} size={28} />
          </button>
          <button className="round" aria-label="Next step" onClick={() => (goNext(), poke())} disabled={pb.stepIndex >= doc.steps.length - 1}>
            <Icon name="next" />
          </button>
          <div className="v-scrub">
            {ticks.map((t) => (
              <i key={t} style={{ left: `${t}%` }} />
            ))}
            <input
              type="range"
              min={0}
              max={Math.max(0.01, pb.timeline.total)}
              step={0.01}
              value={pb.t}
              onChange={(e) => (pb.seek(Number(e.target.value)), poke())}
              aria-label="Timeline"
            />
          </div>
          <button className="chip-btn" onClick={() => (nextSpeed(), poke())} aria-label={`Playback speed ${pb.speed}×`}>
            {pb.speed}×
          </button>
          <button
            className={`chip-btn mode ${stepMode ? 'on' : ''}`}
            onClick={() => (pb.setMode(stepMode ? 'all' : 'step'), poke())}
            aria-pressed={stepMode}
            aria-label={stepMode ? 'Pausing after each step' : 'Playing all steps'}
            title="Pause after each step so you can explain it"
          >
            {stepMode ? 'Step' : 'All'}
          </button>
          <button className={`chip-btn ${pb.loop ? 'on' : ''}`} onClick={() => (pb.setLoop(!pb.loop), poke())} aria-pressed={pb.loop} aria-label="Loop" title="Loop">
            ↻
          </button>
        </div>
      </footer>

      {/* drawing tray: only exists while the pen is engaged */}
      {drawing && (
        <div className="v-tray-wrap">
          {palette && (
            <div className="v-palette glass" role="group" aria-label="Pen options">
              <div className="seg">
                <button className={!ink.laser ? 'on' : ''} onClick={() => ink.setLaser(false)}>
                  <Icon name="pen" size={20} /> Pen
                </button>
                <button className={ink.laser ? 'on' : ''} onClick={() => ink.setLaser(true)}>
                  <Icon name="laser" size={20} /> Laser
                </button>
              </div>
              <div className="swatches">
                {INK_COLORS.map((c) => (
                  <button
                    key={c}
                    className={`swatch ${ink.color === c ? 'on' : ''}`}
                    style={{ background: c }}
                    onClick={() => ink.setColor(c)}
                    aria-label={`Ink ${c}`}
                  />
                ))}
              </div>
              <div className="v-widths">
                {INK_WIDTHS.map((w, i) => (
                  <button key={w} className={`chip-btn ${ink.width === w ? 'on' : ''}`} onClick={() => ink.setWidth(w)} aria-label={['Thin', 'Medium', 'Thick'][i]}>
                    <span style={{ width: 8 + i * 6, height: 8 + i * 6, background: ink.color, borderRadius: '50%' }} />
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="v-tray glass">
            <button className="round" aria-label={pb.playing ? 'Pause' : 'Play'} onClick={pb.toggle}>
              <Icon name={pb.playing ? 'pause' : 'play'} size={24} />
            </button>
            <button className={`round ink-color ${palette ? 'open' : ''}`} aria-label="Pen options" aria-expanded={palette} onClick={() => setPalette((v) => !v)}>
              <span style={{ background: ink.color }} />
            </button>
            <button className="round" aria-label="Undo stroke" onClick={ink.undo} disabled={!ink.hasInk}>
              <Icon name="undo" />
            </button>
            <button className="round" aria-label="Clear drawing" onClick={ink.clear} disabled={!ink.strokes.length}>
              <Icon name="erase" />
            </button>
            <button className="btn primary done" onClick={stopDrawing}>
              <Icon name="check" size={20} /> Done
            </button>
          </div>
        </div>
      )}

      {notes && (
        <aside className="v-notes" aria-label="Steps and notes">
          <div className="sheet-grip" aria-hidden="true" />
          <header className="sheet-head">
            <b className="sheet-title">{meta || 'Steps & notes'}</b>
            <button className="icon-btn" onClick={() => setNotes(false)} aria-label="Close">
              <Icon name="close" />
            </button>
          </header>
          <div className="sheet-body panel-body">
            {practice?.focus && (
              <p className="v-focus">
                <b>Today's focus:</b> {practice.focus}
              </p>
            )}
            {drill.description && <p>{drill.description}</p>}
            {takes.length > 0 && (
              <div className="talk-list">
                <span className="lbl">Coach talk-throughs</span>
                {takes.map((r) => (
                  <div key={r.id} className="talk-row">
                    <button className="btn" onClick={() => watch(r)}>
                      <Icon name="play" size={16} /> {r.title} <small className="muted">{fmtTime(r.duration)}{r.hasAudio ? '' : ' · no sound'}</small>
                    </button>
                    {talk?.remove && (
                      <button
                        className="icon-btn"
                        aria-label={`Delete ${r.title}`}
                        onClick={async () => {
                          if (!window.confirm(`Delete "${r.title}"? This can't be undone.`)) return;
                          await talk.remove!(r.id);
                          setTakes((all) => all.filter((x) => x.id !== r.id));
                        }}
                      >
                        <Icon name="erase" size={18} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {canRecord && takes.length === 0 && (
              <p className="muted">Tip: press the red record button to talk players through this drill while you play and draw on it. They can watch it later from here or a shared link.</p>
            )}
            {forks.map((f) => (
              <div key={f.read.id} className="read-pick">
                <span className="lbl">
                  ⑂ After step {f.afterIndex + 1}: {f.read.question || "What's the read?"}
                </span>
                <div className="seg">
                  {f.read.options.map((o, i) => (
                    <button
                      key={o.id}
                      className={o.id === f.chosen ? 'on' : ''}
                      onClick={() => {
                        chooseOption(f.read.id, o.id, false);
                        pb.stop();
                      }}
                    >
                      {o.label || `Option ${i + 1}`}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <ol className="steps">
              {doc.steps.map((s, i) => (
                <li key={s.id} className={i === pb.stepIndex ? 'on' : ''}>
                  <button
                    className="step-btn"
                    onClick={() => {
                      pb.goStep(i);
                      setNotes(false);
                    }}
                  >
                    <b>{i + 1}</b>
                    <span>
                      {s.title || `Step ${i + 1}`}
                      {s.caption && <small style={{ display: 'block' }}>{s.caption}</small>}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            {drill.notes && <pre className="notes">{drill.notes}</pre>}
            <label className="check">
              <input
                type="checkbox"
                checked={slowPasses}
                onChange={(e) => {
                  setSlowPasses(e.target.checked);
                  localStorage.setItem(SLOW_KEY, e.target.checked ? '1' : '0');
                }}
              />
              Slow motion on passes and shots
            </label>
            {drill.doc.pace && drill.doc.pace !== 'adult' && (
              <p className="muted">Plays at {drill.doc.pace.toUpperCase()} pace.</p>
            )}
            <div className="row wrap">
              <button className="btn" onClick={() => setTurn(!fit.rotated)}>
                <Icon name="rotate" size={18} /> Turn ice
              </button>
              <button className="btn" onClick={() => sheet.current && exportPng(sheet.current, safeName(drill.name))}>
                <Icon name="share" size={18} /> PNG
              </button>
              <button className="btn" onClick={() => window.print()}>Print / PDF</button>
            </div>
          </div>
        </aside>
      )}

      <DrillSheet ref={sheet} meta={drill} doc={drill.doc} className="print-only" />
    </div>
  );
}
