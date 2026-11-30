import { useMemo, useState } from 'react';
import { buildTimeline } from '../../../shared/playback';
import { routeDoc } from '../../../shared/reads';
import type { Drill, Practice } from '../../../shared/types';
import type { TalkSource } from '../lib/api';
import { DrillView } from '../rink/DrillView';
import { Icon } from '../ui/Icon';
import { DrillViewer } from '../view/DrillViewer';
import { PracticeSheet } from './PracticeSheet';
import { addMinutes, clock, longDate, slotTimes, totalMinutes } from './time';

function Thumb({ drill }: { drill: Drill }) {
  const doc = useMemo(() => routeDoc(drill.doc), [drill.doc]);
  const frame = useMemo(() => buildTimeline(doc).startFrames[0], [doc]);
  if (!frame) return null;
  return <DrillView doc={doc} view={drill.rinkView} frame={frame} className="mini-thumb" />;
}

interface Props {
  practice: Practice;
  drills: Drill[];
  talkFor: (drillId: number) => TalkSource | undefined;
  /** Owner only: back to the library / into the practice editor. */
  onExit?: () => void;
  onEdit?: () => void;
}

/**
 * What players see from the team link: tonight's agenda, then each drill full-screen with previous/next.
 * Phone-first; the same page is the coach's "Team view".
 */
export function PracticeView({ practice: p, drills, talkFor, onExit, onEdit }: Props) {
  const [open, setOpen] = useState<number | null>(null);
  const byId = useMemo(() => new Map(drills.map((d) => [d.id, d])), [drills]);
  const items = p.items.filter((i) => byId.has(i.drillId));
  const times = slotTimes(p.startTime, items);
  const total = totalMinutes(items);
  const talks = useMemo(() => new Map<number, TalkSource | undefined>(), []);
  const talk = (id: number) => {
    if (!talks.has(id)) talks.set(id, talkFor(id));
    return talks.get(id);
  };

  if (open !== null && items[open]) {
    const it = items[open];
    return (
      <DrillViewer
        key={`${open}-${it.drillId}`}
        drill={byId.get(it.drillId)!}
        talk={talk(it.drillId)}
        onExit={() => setOpen(null)}
        practice={{
          index: open,
          total: items.length,
          focus: it.note || undefined,
          exitLabel: 'Back to the practice',
          onPrev: open > 0 ? () => setOpen(open - 1) : undefined,
          onNext: open < items.length - 1 ? () => setOpen(open + 1) : undefined,
        }}
      />
    );
  }

  return (
    <div className="practice-view">
      <header className="pv-head">
        {onExit && (
          <button className="icon-btn" onClick={onExit} aria-label="Back">
            <Icon name="back" />
          </button>
        )}
        <div className="pv-title">
          <h1>{p.title}</h1>
          <p className="muted">
            {[longDate(p.date), p.startTime && `${clock(p.startTime)} – ${clock(addMinutes(p.startTime, total))}`, `${total} min`, `${items.length} drills`]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        {onEdit && (
          <button className="btn" onClick={onEdit}>
            <Icon name="edit" size={18} /> Edit
          </button>
        )}
      </header>
      {p.notes && <p className="pv-notes">{p.notes}</p>}
      <ol className="pv-list">
        {items.map((it, i) => {
          const d = byId.get(it.drillId)!;
          return (
            <li key={i}>
              <button className="pv-item card" onClick={() => setOpen(i)}>
                <span className="pv-num">
                  <b>{i + 1}</b>
                  {times && <small>{clock(times[i])}</small>}
                </span>
                <Thumb drill={d} />
                <span className="pv-text">
                  <b>{d.name}</b>
                  <small className="muted">
                    {it.minutes} min · {d.category}
                    {d.doc.reads?.length ? ' · has reads' : ''}
                  </small>
                  {it.note && <span className="pv-focus">Focus: {it.note}</span>}
                </span>
                <Icon name="play" size={22} />
              </button>
            </li>
          );
        })}
      </ol>
      {items.length > 0 && (
        <div className="pv-foot">
          <button className="btn primary wide" onClick={() => setOpen(0)}>
            <Icon name="play" size={18} /> Start with drill 1
          </button>
          <button className="btn" onClick={() => window.print()}>
            Print plan
          </button>
        </div>
      )}
      <PracticeSheet practice={p} drills={drills} className="print-only" />
    </div>
  );
}
