import { useCallback, useRef, useState } from 'react';
import { GRADE_TEXT, gradeGuess, quizAnswer, quizStart, type QuizGrade } from '../../../shared/quiz';
import { playerJobs } from '../../../shared/roles';
import type { DrillDoc, Pt } from '../../../shared/types';
import type { Playback } from '../lib/usePlayback';
import { tokenColor } from '../rink/DrillView';
import { RINK_L, RINK_W, unrotatePt, useRotated } from '../rink/Rink';
import { Icon } from '../ui/Icon';

type Phase = 'pick' | 'guess' | 'reveal' | 'done';

export interface QuizState {
  tokenId: string | null;
  i: number;
  phase: Phase;
  guess: Pt | null;
  results: { grade: QuizGrade; feet: number }[];
}

const GRADE_COLOR: Record<QuizGrade, string> = { spot: '#1f9d55', close: '#e0a100', miss: '#d62839' };

/**
 * "Where do I go?" — for each step the player drags their own dot to where they think they finish,
 * then the step plays and shows how close they were.
 */
export function useQuiz(doc: DrillDoc, pb: Playback, rotated: boolean) {
  const [q, setQ] = useState<QuizState | null>(null);
  const dragging = useRef<number | null>(null);
  const tl = pb.timeline;

  const begin = useCallback(
    (tokenId: string, i = 0) => {
      pb.goStep(i);
      setQ((cur) => ({ tokenId, i, phase: 'guess', guess: quizStart(tl, i, tokenId), results: i === 0 ? [] : (cur?.results ?? []) }));
    },
    [pb, tl],
  );

  const start = (tokenId: string | null) => {
    if (tokenId) return begin(tokenId);
    pb.goStep(0);
    setQ({ tokenId: null, i: 0, phase: 'pick', guess: null, results: [] });
  };

  const check = () => {
    if (!q?.tokenId || !q.guess) return;
    const answer = quizAnswer(tl, q.i, q.tokenId);
    if (!answer) return;
    const results = q.results.slice();
    results[q.i] = gradeGuess(q.guess, answer);
    setQ({ ...q, phase: 'reveal', results });
    pb.playStep(q.i);
  };

  const next = () => {
    if (!q?.tokenId) return;
    if (q.i + 1 < doc.steps.length) begin(q.tokenId, q.i + 1);
    else {
      pb.pause();
      setQ({ ...q, phase: 'done' });
    }
  };

  const toRink = (svg: SVGSVGElement, e: { clientX: number; clientY: number }): Pt => {
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const root = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    const r = rotated ? unrotatePt(root) : root;
    return { x: Math.max(1, Math.min(RINK_L - 1, r.x)), y: Math.max(1, Math.min(RINK_W - 1, r.y)) };
  };

  /** While guessing, touching anywhere on the ice puts the dot there and dragging moves it. */
  const handlers =
    q?.phase === 'guess'
      ? {
          onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => {
            if (!e.isPrimary) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            dragging.current = e.pointerId;
            const p = toRink(e.currentTarget, e);
            setQ((cur) => (cur ? { ...cur, guess: p } : cur));
          },
          onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => {
            if (dragging.current !== e.pointerId) return;
            const p = toRink(e.currentTarget, e);
            setQ((cur) => (cur ? { ...cur, guess: p } : cur));
          },
          onPointerUp: () => (dragging.current = null),
          onPointerCancel: () => (dragging.current = null),
        }
      : {};

  return {
    q,
    start,
    pick: (tokenId: string) => begin(tokenId),
    check,
    next,
    replay: () => q && pb.playStep(q.i),
    stay: () => q?.tokenId && setQ({ ...q, guess: quizStart(tl, q.i, q.tokenId) }),
    retry: () => q?.tokenId && begin(q.tokenId, 0),
    exit: () => {
      pb.pause();
      setQ(null);
    },
    handlers,
  };
}

/** Guess dot, the right spot, and the gap between them, drawn on the ice. */
export function QuizLayer({ q, doc, tl }: { q: QuizState; doc: DrillDoc; tl: Playback['timeline'] }) {
  const rotated = useRotated();
  const me = doc.tokens.find((t) => t.id === q.tokenId);
  if (!me || !q.guess || q.phase === 'pick' || q.phase === 'done') return null;
  const color = tokenColor(doc, me);
  const from = quizStart(tl, q.i, me.id);
  const answer = quizAnswer(tl, q.i, me.id);
  const result = q.results[q.i];
  const upright = rotated ? 'rotate(-90)' : undefined;
  return (
    <g style={{ pointerEvents: 'none' }}>
      {q.phase === 'guess' && from && (
        <line x1={from.x} y1={from.y} x2={q.guess.x} y2={q.guess.y} stroke={color} strokeWidth={0.5} strokeDasharray="1 1" />
      )}
      {q.phase === 'reveal' && answer && result && (
        <>
          <line x1={q.guess.x} y1={q.guess.y} x2={answer.x} y2={answer.y} stroke={GRADE_COLOR[result.grade]} strokeWidth={0.45} strokeDasharray="0.8 0.8" />
          <g transform={`translate(${answer.x} ${answer.y})`}>
            <circle r={4.6} fill="none" stroke={GRADE_COLOR[result.grade]} strokeWidth={0.7} />
          </g>
        </>
      )}
      <g transform={`translate(${q.guess.x} ${q.guess.y})`} className={q.phase === 'guess' ? 'quiz-dot' : undefined}>
        <circle r={3.4} fill={color} fillOpacity={q.phase === 'guess' ? 0.55 : 0.25} stroke={color} strokeWidth={0.5} strokeDasharray="1 0.6" />
        <text transform={upright} textAnchor="middle" dominantBaseline="central" fontSize={2} fontWeight={800} fill="#1c2b3d">
          ?
        </text>
      </g>
    </g>
  );
}

interface CardProps {
  quiz: ReturnType<typeof useQuiz>;
  doc: DrillDoc;
  tl: Playback['timeline'];
  playing: boolean;
}

/** The quiz's bottom card: one question at a time, then the answer, then the score. */
export function QuizCard({ quiz, doc, tl, playing }: CardProps) {
  const { q } = quiz;
  if (!q) return null;
  const me = doc.tokens.find((t) => t.id === q.tokenId);
  const name = me ? `${me.label || 'your player'}` : '';
  const step = doc.steps[q.i];
  const total = doc.steps.length;

  let body: React.ReactNode;
  if (q.phase === 'pick' || !me) {
    body = (
      <>
        <p className="quiz-q">Which player are you?</p>
        <p className="muted">Tap your player on the ice.</p>
      </>
    );
  } else if (q.phase === 'guess') {
    body = (
      <>
        <p className="quiz-meta">
          Step {q.i + 1} of {total}
          {step?.title ? ` · ${step.title}` : ''}
        </p>
        <p className="quiz-q">Where does {name} go?</p>
        <p className="muted">Drag the ? dot to where {name} finishes this step.</p>
        <div className="quiz-actions">
          <button className="btn" onClick={quiz.stay}>Stays here</button>
          <button className="btn primary" onClick={quiz.check}>
            <Icon name="check" size={18} /> Check
          </button>
        </div>
      </>
    );
  } else if (q.phase === 'reveal') {
    const r = q.results[q.i];
    const job = playerJobs(doc, tl, me.id)[q.i];
    body = (
      <>
        <p className="quiz-meta">
          Step {q.i + 1} of {total}
        </p>
        <p className={`quiz-grade ${r.grade}`}>
          {GRADE_TEXT[r.grade]}
          {r.grade !== 'spot' && <small> {Math.round(r.feet)} ft away</small>}
        </p>
        {job && <p className="quiz-job">{job.text}</p>}
        <div className="quiz-actions">
          <button className="btn" onClick={quiz.replay} disabled={playing}>
            Replay
          </button>
          <button className="btn primary" onClick={quiz.next}>
            {q.i + 1 < total ? 'Next step' : 'See score'}
          </button>
        </div>
      </>
    );
  } else {
    const spot = q.results.filter((r) => r?.grade === 'spot').length;
    const close = q.results.filter((r) => r?.grade === 'close').length;
    body = (
      <>
        <p className="quiz-q">
          {spot} of {total} spot on{close ? `, ${close} close` : ''}
        </p>
        <ol className="quiz-score">
          {q.results.map((r, i) => (
            <li key={i} className={r?.grade} title={r ? GRADE_TEXT[r.grade] : ''}>
              {i + 1}
            </li>
          ))}
        </ol>
        <p className="muted">{spot === total ? `You know ${name}'s job. Nice work!` : 'Try again until every step is green.'}</p>
        <div className="quiz-actions">
          <button className="btn" onClick={quiz.exit}>Done</button>
          <button className="btn primary" onClick={quiz.retry}>Try again</button>
        </div>
      </>
    );
  }

  return (
    <section className="v-quiz glass" aria-label="Quiz" aria-live="polite">
      <header>
        <Icon name="quiz" size={18} />
        <b>Quiz{me ? ` · ${me.team === 'off' ? 'Offense' : 'Defense'} ${me.label}` : ''}</b>
        <button className="icon-btn" onClick={quiz.exit} aria-label="Leave quiz">
          <Icon name="close" size={18} />
        </button>
      </header>
      {body}
    </section>
  );
}
