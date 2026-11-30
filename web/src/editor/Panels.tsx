import { useMemo } from 'react';
import { buildTimeline, PACES, paceForAge, wouldCycle } from '../../../shared/playback';
import { playerJobs } from '../../../shared/roles';
import { routeSteps, routeTo, trunk } from '../../../shared/reads';
import { CATEGORIES, type DrawPath, type DrillDoc, type Pace, type PathKind, type Team } from '../../../shared/types';
import { AGE_GROUPS, categoryColor, PALETTE, TEAM_KITS } from '../../../shared/palette';
import { isSkaterOrGoalie, isUniquePosition, useEditor, useViewDoc } from './store';

export const pathLabel = (doc: DrillDoc, p: DrawPath) => {
  const t = doc.tokens.find((x) => x.id === p.tokenId);
  const who = t ? (t.kind === 'puck' ? 'Puck' : t.label || 'Player') : 'Line';
  return `${who} ${p.kind}`;
};

const POSITION_OPTIONS = ['C', 'LW', 'RW', 'LD', 'RD', 'G', 'X'];

/** The player's job in the step being edited, as players see it when they follow them in the viewer. */
function JobSection({ tokenId }: { tokenId: string }) {
  const { activeStepId, setRole } = useEditor();
  const doc = useViewDoc();
  const tl = useMemo(() => buildTimeline(doc), [doc]);
  const idx = Math.max(0, doc.steps.findIndex((s) => s.id === activeStepId));
  const job = playerJobs(doc, tl, tokenId)[idx];
  const step = doc.steps[idx];
  if (!job || !step) return null;
  const own = step.roles?.[tokenId] ?? '';
  return (
    <label>
      Job in step {idx + 1}
      <textarea
        rows={3}
        maxLength={300}
        value={own}
        placeholder={job.auto}
        onChange={(e) => setRole(step.id, tokenId, e.target.value)}
      />
      <small className="muted">
        {own ? 'Players see your words. Clear the box to go back to the automatic job.' : 'Written from your lines. Type to say it in your own words.'}
      </small>
    </label>
  );
}

function TimingSection({ path }: { path: DrawPath }) {
  const { doc, edit } = useEditor();
  const set = (patch: Partial<DrawPath>) =>
    edit((d) => ({ ...d, paths: d.paths.map((p) => (p.id === path.id ? { ...p, ...patch } : p)) }));
  const candidates = doc.paths.filter(
    (p) => p.id !== path.id && p.stepId === path.stepId && p.tokenId && p.points.length >= 2 && !wouldCycle(doc, path.id, p.id),
  );
  const trig = path.after && candidates.some((c) => c.id === path.after!.pathId) ? path.after : undefined;
  return (
    <div className="field-group timing">
      <h4>Timing</h4>
      <label>
        This line starts…
        <select
          value={trig ? 'trigger' : 'step'}
          onChange={(e) => {
            if (e.target.value === 'step') return set({ after: undefined });
            const first = candidates[0];
            if (first) set({ after: { pathId: first.id, at: 0.5 } });
          }}
        >
          <option value="step">As soon as the step starts (or the player's previous line ends)</option>
          <option value="trigger" disabled={!candidates.length}>When another line reaches a point…</option>
        </select>
      </label>
      {trig && (
        <>
          <label>
            When this line…
            <select value={trig.pathId} onChange={(e) => set({ after: { pathId: e.target.value, at: trig.at } })}>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>{pathLabel(doc, c)}</option>
              ))}
            </select>
          </label>
          <label>
            …is {Math.round(trig.at * 100)}% along
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(trig.at * 100)}
              onChange={(e) => set({ after: { pathId: trig.pathId, at: Number(e.target.value) / 100 } })}
            />
          </label>
          <p className="hint">The player holds in place until then. You can also drag the ◇ marker on the ice.</p>
        </>
      )}
      <label>
        {trig ? 'Then wait an extra (seconds)' : 'Hold in place first (seconds)'}
        <input
          type="number"
          min={0}
          max={30}
          step={0.25}
          value={path.delay ?? 0}
          onChange={(e) => set({ delay: Math.max(0, Number(e.target.value) || 0) || undefined })}
        />
      </label>
      <label>
        Speed
        <select value={path.speed ?? 1} onChange={(e) => set({ speed: Number(e.target.value) === 1 ? undefined : Number(e.target.value) })}>
          <option value={0.5}>Slow (0.5×)</option>
          <option value={0.75}>Easy (0.75×)</option>
          <option value={1}>Normal</option>
          <option value={1.5}>Fast (1.5×)</option>
          <option value={2}>Very fast (2×)</option>
        </select>
      </label>
    </div>
  );
}

export { PALETTE };

function Swatches({ value, onPick }: { value?: string; onPick: (c: string) => void }) {
  return (
    <div className="swatches">
      {PALETTE.map((c) => (
        <button
          key={c}
          className={`swatch ${value?.toLowerCase() === c ? 'on' : ''}`}
          style={{ background: c }}
          title={c}
          aria-label={`Color ${c}`}
          onClick={() => onPick(c)}
        />
      ))}
      <input type="color" value={value ?? '#000000'} onChange={(e) => onPick(e.target.value)} aria-label="Custom color" />
    </div>
  );
}

/** One sequence of steps (the trunk or an option), then the read that follows it, if any. */
function StepList({ ids, onSelect, depth }: { ids: string[]; onSelect: (stepId: string) => void; depth: number }) {
  const { doc, route, activeStepId, removeStep, moveStep, addRead, updateRead, updateOption, removeOption } = useEditor();
  const steps = ids.map((id) => doc.steps.find((s) => s.id === id)).filter((s): s is NonNullable<typeof s> => !!s);
  const last = steps[steps.length - 1];
  const read = last && doc.reads?.find((r) => r.after === last.id);
  // number steps by where they fall when this option is played
  const numberOf = (id: string) => routeSteps(doc, routeTo(doc, id, route)).findIndex((s) => s.id === id) + 1;
  return (
    <>
      <ol className="steps">
        {steps.map((s, i) => {
          const n = doc.paths.filter((p) => p.stepId === s.id).length;
          const num = numberOf(s.id);
          return (
            <li key={s.id} className={s.id === activeStepId ? 'on' : ''}>
              <button className="step-btn" onClick={() => onSelect(s.id)}>
                <b>{num}</b>
                <span>{s.title || `Step ${num}`}</span>
                <small>{n} line{n === 1 ? '' : 's'}</small>
              </button>
              <div className="step-actions">
                <button title="Move up" disabled={i === 0} onClick={() => moveStep(s.id, -1)}>↑</button>
                <button title="Move down" disabled={i === steps.length - 1} onClick={() => moveStep(s.id, 1)}>↓</button>
                <button title="Add a read after this step (fork into options)" onClick={() => addRead(s.id)}>⑂</button>
                <button
                  title="Delete step and its lines"
                  disabled={doc.steps.length === 1}
                  onClick={() => {
                    if (n === 0 || confirm(`Delete step ${num} and its ${n} line(s)?`)) removeStep(s.id);
                  }}
                >
                  ✕
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      {read && (
        <div className="read-block" style={{ marginLeft: depth ? 8 : 0 }}>
          <label>
            <span className="lbl">⑂ Read after step {numberOf(read.after)}</span>
            <input value={read.question} placeholder="What's the read? e.g. What does the D do?" onChange={(e) => updateRead(read.id, { question: e.target.value })} />
          </label>
          {read.options.map((o) => (
            <div key={o.id} className="read-option">
              <div className="row">
                <input value={o.label} aria-label="Option name" placeholder="e.g. D pinches" onChange={(e) => updateOption(read.id, o.id, e.target.value)} />
                <button
                  className="icon-btn"
                  title="Delete this option and its steps"
                  onClick={() => {
                    if (confirm(`Delete option "${o.label || 'Option'}" and its ${o.stepIds.length} step(s)?`)) removeOption(read.id, o.id);
                  }}
                >
                  ✕
                </button>
              </div>
              <StepList ids={o.stepIds} onSelect={onSelect} depth={depth + 1} />
            </div>
          ))}
          <button className="btn" onClick={() => addRead(read.after)}>+ Add option</button>
        </div>
      )}
    </>
  );
}

export function StepsPanel({ onSelect }: { onSelect: (stepId: string) => void }) {
  const { doc, activeStepId, addStep, updateStep } = useEditor();
  const active = doc.steps.find((s) => s.id === activeStepId);
  return (
    <div className="panel-body">
      <p className="hint">
        Each step is a chapter. Everything drawn in a step happens at the same time; steps play in order. Use ⑂ to add a
        read: the play forks into options (e.g. the D pinches or stays), each with its own steps.
      </p>
      <StepList ids={trunk(doc).map((s) => s.id)} onSelect={onSelect} depth={0} />
      <button className="btn" onClick={addStep}>+ Add step{doc.reads?.length ? ' to this option' : ''}</button>
      {active && (
        <div className="field-group">
          <label>
            Step title
            <input value={active.title} onChange={(e) => updateStep(active.id, { title: e.target.value })} />
          </label>
          <label>
            What happens (coaching points)
            <textarea rows={4} value={active.caption} onChange={(e) => updateStep(active.id, { caption: e.target.value })} />
          </label>
        </div>
      )}
    </div>
  );
}

export function InspectorPanel() {
  const { doc, selection, edit, removeToken, removePath, setPosition, setTokenTeam, notify, updateArea, removeArea, select } = useEditor();
  const area = selection?.kind === 'area' ? doc.areas?.find((a) => a.id === selection.id) : undefined;
  const token = selection?.kind === 'token' ? doc.tokens.find((t) => t.id === selection.id) : undefined;
  const path = selection?.kind === 'path' ? doc.paths.find((p) => p.id === selection.id) : undefined;
  const setToken = (patch: object) =>
    edit((d) => ({ ...d, tokens: d.tokens.map((t) => (t.id === token!.id ? { ...t, ...patch } : t)) }));
  const setPath = (patch: Partial<DrawPath>) =>
    edit((d) => ({ ...d, paths: d.paths.map((p) => (p.id === path!.id ? { ...p, ...patch } : p)) }));

  if (token) {
    return (
      <div className="panel-body">
        <h3>{token.kind === 'puck' ? 'Puck' : token.kind === 'cone' ? 'Cone' : 'Player'}</h3>
        {(token.kind === 'player' || token.kind === 'goalie') && (
          <>
            <label>
              Position
              <select
                value={POSITION_OPTIONS.includes(token.label) ? token.label : 'X'}
                onChange={(e) => setPosition(token.id, e.target.value)}
              >
                {POSITION_OPTIONS.map((l) => (
                  <option key={l} value={l}>{l === 'X' ? 'Generic player' : l}</option>
                ))}
              </select>
            </label>
            {!isUniquePosition(token.label) && (
              <label>
                Label
                <input
                  maxLength={4}
                  value={token.label}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (isUniquePosition(v.toUpperCase())) return notify('Use the Position menu to assign C, LW, RW, LD, RD or G.');
                    setToken({ label: v });
                  }}
                />
              </label>
            )}
            <label>
              Team
              <select value={token.team} onChange={(e) => setTokenTeam(token.id, e.target.value as Team)}>
                <option value="off">Offense</option>
                <option value="def">Defense</option>
              </select>
            </label>
            <div>
              <span className="lbl">Color</span>
              <Swatches value={token.color ?? doc.colors[token.team]} onPick={(c) => setToken({ color: c })} />
            </div>
            <JobSection tokenId={token.id} />
          </>
        )}
        <button className="btn danger" onClick={() => removeToken(token.id)}>Delete (also removes its lines)</button>
      </div>
    );
  }
  if (area) {
    const names = (area.tokenIds ?? []).map((id) => doc.tokens.find((t) => t.id === id)?.label || 'player').join(' – ');
    return (
      <div className="panel-body">
        <h3>{area.kind === 'zone' ? 'Zone' : 'Players link'}</h3>
        {area.kind === 'link' && <p className="hint">Joins {names}. The shape follows them as they skate.</p>}
        <label>
          Label
          <input
            value={area.label ?? ''}
            maxLength={40}
            placeholder={area.kind === 'zone' ? 'e.g. Slot, Get open here, Trap' : 'e.g. Support triangle, Box'}
            onChange={(e) => updateArea(area.id, { label: e.target.value || undefined })}
          />
        </label>
        <div>
          <span className="lbl">Color</span>
          <Swatches value={area.color} onPick={(c) => updateArea(area.id, { color: c })} />
        </div>
        <label className="check">
          <input type="checkbox" checked={!!area.carry} onChange={(e) => updateArea(area.id, { carry: e.target.checked || undefined })} />
          Keep showing in later steps
        </label>
        <button
          className="btn danger"
          onClick={() => {
            removeArea(area.id);
            select(null);
          }}
        >
          Delete {area.kind === 'zone' ? 'zone' : 'link'}
        </button>
      </div>
    );
  }
  if (path) {
    return (
      <div className="panel-body">
        <h3>Line</h3>
        <label>
          Type
          <select value={path.kind} onChange={(e) => setPath({ kind: e.target.value as PathKind })}>
            <option value="skate">Skate</option>
            <option value="carry">Skate with puck</option>
            <option value="back">Skate backwards</option>
            <option value="pass">Pass</option>
            <option value="shot">Shot</option>
          </select>
        </label>
        <label>
          Step
          <select value={path.stepId} onChange={(e) => setPath({ stepId: e.target.value, after: undefined })}>
            {doc.steps.map((s, i) => (
              <option key={s.id} value={s.id}>{i + 1}. {s.title}</option>
            ))}
          </select>
        </label>
        <div>
          <span className="lbl">Color</span>
          <Swatches value={path.color} onPick={(c) => setPath({ color: c })} />
        </div>
        {!path.tokenId && <p className="hint">This line is not attached to a player, so it will not animate.</p>}
        {path.tokenId && <TimingSection path={path} />}
        <button className="btn danger" onClick={() => removePath(path.id)}>Delete line</button>
      </div>
    );
  }
  return (
    <div className="panel-body">
      <TeamColors />
      <p className="hint">Select a player or line on the ice to edit it. Delete removes the selection; ⌘/Ctrl+Z undoes.</p>
    </div>
  );
}

/** One-tap team color kits, plus fine-tuning each team. Changing a team recolors its players and lines. */
export function TeamColors() {
  const { doc, setTeamColors } = useEditor();
  const cur = doc.colors;
  return (
    <div className="field-group">
      <span className="lbl">Team colors</span>
      <div className="kits">
        {TEAM_KITS.map((k) => {
          const on = k.off.toLowerCase() === cur.off.toLowerCase() && k.def.toLowerCase() === cur.def.toLowerCase();
          return (
            <button key={k.id} className={`kit ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setTeamColors({ off: k.off, def: k.def })}>
              <span className="kit-dots">
                <i style={{ background: k.off }} />
                <i style={{ background: k.def }} />
              </span>
              <small>{k.name}</small>
            </button>
          );
        })}
      </div>
      <div>
        <span className="lbl">Offense</span>
        <Swatches value={cur.off} onPick={(c) => setTeamColors({ ...cur, off: c })} />
      </div>
      <div>
        <span className="lbl">Defense</span>
        <Swatches value={cur.def} onPick={(c) => setTeamColors({ ...cur, def: c })} />
      </div>
    </div>
  );
}

export function DetailsPanel({ autoFocus = false }: { autoFocus?: boolean }) {
  const { meta, setMeta, doc, edit } = useEditor();
  const pace = doc.pace ?? 'adult';
  const suggested = paceForAge(meta.ageGroup);
  const setPace = (p: Pace) => edit((d) => ({ ...d, pace: p === 'adult' ? undefined : p }));
  const cats = [...new Set([...CATEGORIES, meta.category].filter(Boolean))];
  const mins = meta.durationMin || 0;
  return (
    <div className="panel-body">
      <label>
        Drill name
        <input
          value={meta.name}
          autoFocus={autoFocus}
          onFocus={(e) => autoFocus && e.currentTarget.select()}
          onChange={(e) => setMeta({ name: e.target.value })}
        />
      </label>
      <div className="field-group">
        <span className="lbl">Category</span>
        <div className="cat-grid" role="radiogroup" aria-label="Category">
          {cats.map((c) => (
            <button
              key={c}
              role="radio"
              aria-checked={meta.category === c}
              className={`cat-chip ${meta.category === c ? 'on' : ''}`}
              style={{ '--cat': categoryColor(c) } as React.CSSProperties}
              onClick={() => setMeta({ category: c })}
            >
              <i />
              {c}
            </button>
          ))}
        </div>
      </div>
      <div className="field-group">
        <span className="lbl">Age group</span>
        <div className="chip-row" role="group" aria-label="Age group">
          {AGE_GROUPS.map((a) => (
            <button key={a} className={`chip ${meta.ageGroup === a ? 'on' : ''}`} aria-pressed={meta.ageGroup === a} onClick={() => setMeta({ ageGroup: meta.ageGroup === a ? '' : a })}>
              {a}
            </button>
          ))}
        </div>
        <input value={meta.ageGroup} onChange={(e) => setMeta({ ageGroup: e.target.value })} placeholder="Or type one, e.g. U14 – U16" aria-label="Age group" />
      </div>
      <div className="field-group">
        <span className="lbl">Minutes</span>
        <div className="stepper">
          <button aria-label="Fewer minutes" onClick={() => setMeta({ durationMin: Math.max(0, mins - 1) })}>−</button>
          <input type="number" min={0} max={600} value={mins} aria-label="Minutes" onChange={(e) => setMeta({ durationMin: Number(e.target.value) || 0 })} />
          <button aria-label="More minutes" onClick={() => setMeta({ durationMin: Math.min(600, mins + 1) })}>+</button>
        </div>
      </div>
      <label>
        Description
        <textarea rows={3} value={meta.description} placeholder="What the drill is for, in a sentence or two" onChange={(e) => setMeta({ description: e.target.value })} />
      </label>
      <label>
        Notes / what to follow
        <textarea rows={5} value={meta.notes} placeholder="Key points, progressions, what to watch for" onChange={(e) => setMeta({ notes: e.target.value })} />
      </label>
      <TeamColors />
      <label>
        Playback pace
        <select value={pace} onChange={(e) => setPace(e.target.value as Pace)}>
          {PACES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <small className="muted">
          How fast players skate and the puck moves when the drill plays, so it looks like your team on the ice.
          {suggested !== pace && meta.ageGroup && (
            <>
              {' '}
              <button type="button" className="link" onClick={() => setPace(suggested)}>
                Match {meta.ageGroup} ({PACES.find((p) => p.id === suggested)!.label})
              </button>
            </>
          )}
        </small>
      </label>
      <label>
        Tags (comma separated)
        <input
          value={meta.tags.join(', ')}
          onChange={(e) => setMeta({ tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) })}
        />
      </label>
    </div>
  );
}
