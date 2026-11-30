import { forwardRef } from 'react';
import { buildTimeline } from '../../../shared/playback';
import type { DrillDoc, DrillMeta } from '../../../shared/types';
import { DrillView } from '../rink/DrillView';
import { routeDoc } from '../../../shared/reads';

/** Static, print-friendly view of a drill: diagram with numbered steps, step list and notes. */
export const DrillSheet = forwardRef<SVGSVGElement, { meta: DrillMeta; doc: DrillDoc; className?: string }>(
  function DrillSheet({ meta, doc: full, className }, ref) {
    // the diagram follows the first option at each read; the reads are listed under the steps
    const doc = routeDoc(full);
    const frame = buildTimeline(doc).startFrames[0];
    const title = (id: string) => full.steps.find((s) => s.id === id)?.title || 'Step';
    return (
      <article className={`print-sheet ${className ?? ''}`}>
        <h1>{meta.name}</h1>
        <p className="sheet-meta">
          {[meta.category, meta.ageGroup, meta.durationMin ? `${meta.durationMin} min` : '', meta.tags.join(', ')]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {meta.description && <p>{meta.description}</p>}
        <DrillView ref={ref} doc={doc} view={meta.rinkView} frame={frame} badges className="sheet-rink" />
        <ol className="sheet-steps">
          {doc.steps.map((s) => (
            <li key={s.id}>
              <b>{s.title}</b>
              {s.caption && <span> — {s.caption}</span>}
            </li>
          ))}
        </ol>
        {full.reads?.map((r) => (
          <div key={r.id} className="sheet-read">
            <b>Read after “{title(r.after)}”: {r.question}</b>
            <ul>
              {r.options.map((o, i) => (
                <li key={o.id}>
                  {o.label || `Option ${i + 1}`}
                  {i === 0 ? ' (shown above)' : ''}: {o.stepIds.map(title).join(' → ')}
                </li>
              ))}
            </ul>
          </div>
        ))}
        {meta.notes && (
          <>
            <h2>Notes</h2>
            <p className="pre">{meta.notes}</p>
          </>
        )}
      </article>
    );
  },
);
