import type { Drill, Practice } from '../../../shared/types';
import { DrillSheet } from '../editor/DrillSheet';
import { addMinutes, clock, longDate, slotTimes, totalMinutes } from './time';

/** Printable practice plan: the schedule on page one, then each drill's diagram and steps on its own page. */
export function PracticeSheet({ practice: p, drills, className }: { practice: Practice; drills: Drill[]; className?: string }) {
  const byId = new Map(drills.map((d) => [d.id, d]));
  const times = slotTimes(p.startTime, p.items);
  const total = totalMinutes(p.items);
  return (
    <div className={`practice-print ${className ?? ''}`}>
      <article className="print-sheet">
        <h1>{p.title}</h1>
        <p className="sheet-meta">
          {[longDate(p.date), p.startTime && `${clock(p.startTime)} – ${clock(addMinutes(p.startTime, total))}`, `${total} min`].filter(Boolean).join(' · ')}
        </p>
        <table className="plan-table">
          <thead>
            <tr>
              <th>#</th>
              {times && <th>Time</th>}
              <th>Drill</th>
              <th>Min</th>
              <th>Focus</th>
            </tr>
          </thead>
          <tbody>
            {p.items.map((it, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                {times && <td>{clock(times[i])}</td>}
                <td>{byId.get(it.drillId)?.name ?? 'Deleted drill'}</td>
                <td>{it.minutes}</td>
                <td>{it.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {p.notes && <p className="pre">{p.notes}</p>}
      </article>
      {p.items.map((it, i) => {
        const d = byId.get(it.drillId);
        return d ? (
          <div key={i} className="page-break">
            <DrillSheet meta={{ ...d, name: `${i + 1}. ${d.name}${it.note ? ` — ${it.note}` : ''}` }} doc={d.doc} />
          </div>
        ) : null;
      })}
    </div>
  );
}
