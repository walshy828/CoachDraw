import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { buildTimeline } from '../../../shared/playback';
import { routeDoc } from '../../../shared/reads';
import type { Drill, Practice, PracticeItem } from '../../../shared/types';
import { api, type PracticePayload } from '../lib/api';
import { PracticeSheet } from '../practice/PracticeSheet';
import { addMinutes, clock, slotTimes, totalMinutes } from '../practice/time';
import { DrillView } from '../rink/DrillView';
import { Icon } from '../ui/Icon';

function MiniThumb({ drill }: { drill: Drill }) {
  const doc = useMemo(() => routeDoc(drill.doc), [drill.doc]);
  const frame = useMemo(() => buildTimeline(doc).startFrames[0], [doc]);
  if (!frame) return null;
  return <DrillView doc={doc} view={drill.rinkView} frame={frame} className="mini-thumb" />;
}

/** Build a practice: pick drills, set minutes and focus notes, reorder, then share one link with the team. */
export default function PracticeEditPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [p, setP] = useState<Practice | null>(null);
  const [drills, setDrills] = useState<Drill[]>([]);
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState<'idle' | 'saving' | 'error'>('idle');
  const [q, setQ] = useState('');
  const [copied, setCopied] = useState(false);
  const latest = useRef<Practice | null>(null);
  latest.current = p;

  useEffect(() => {
    Promise.all([api.getPractice(Number(id)), api.listDrills()])
      .then(([pr, ds]) => {
        setP(pr);
        setDrills(ds);
      })
      .catch((e) => setError(e.message));
  }, [id]);

  const change = (patch: Partial<PracticePayload>) => {
    setP((cur) => (cur ? { ...cur, ...patch } : cur));
    setDirty(true);
  };
  const setItems = (fn: (items: PracticeItem[]) => PracticeItem[]) => change({ items: fn(p!.items) });

  const save = useCallback(async () => {
    const cur = latest.current;
    if (!cur) return;
    setSaving('saving');
    try {
      await api.updatePractice(cur.id, { title: cur.title, date: cur.date, startTime: cur.startTime, notes: cur.notes, items: cur.items });
      setDirty(false);
      setSaving('idle');
    } catch {
      setSaving('error');
    }
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const t = setTimeout(save, 800);
    return () => clearTimeout(t);
  }, [p, dirty, save]);

  const byId = useMemo(() => new Map(drills.map((d) => [d.id, d])), [drills]);
  const matches = drills.filter((d) => !q || `${d.name} ${d.category} ${d.tags.join(' ')}`.toLowerCase().includes(q.toLowerCase()));

  if (error) {
    return (
      <div className="center-page">
        <p className="error">{error}</p>
        <Link to="/?tab=practices">Back to practices</Link>
      </div>
    );
  }
  if (!p) return <div className="center-page">Loading…</div>;

  const total = totalMinutes(p.items);
  const times = slotTimes(p.startTime, p.items);
  const teamUrl = p.shareToken ? `${location.origin}/p/${p.shareToken}` : '';

  const share = async () => {
    if (dirty) await save();
    const { shareToken } = await api.sharePractice(p.id);
    setP({ ...p, shareToken });
    const url = `${location.origin}/p/${shareToken}`;
    try {
      if (navigator.share) await navigator.share({ title: p.title, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch {
      /* share sheet dismissed */
    }
  };

  return (
    <div className="library practice-edit">
      <header className="topbar">
        <button
          className="icon-btn"
          aria-label="Back to practices"
          onClick={async () => {
            if (dirty) await save();
            nav('/?tab=practices');
          }}
        >
          <Icon name="back" />
        </button>
        <input className="title-input" value={p.title} onChange={(e) => change({ title: e.target.value })} aria-label="Practice name" />
        <span className={`save-dot ${saving}`}>{saving === 'error' ? 'Not saved' : dirty || saving === 'saving' ? 'Saving…' : 'Saved'}</span>
        <div className="spacer" />
        <button className="btn" onClick={() => window.print()} disabled={!p.items.length}>
          Print plan
        </button>
        <button
          className="btn"
          disabled={!p.items.length}
          onClick={async () => {
            if (dirty) await save();
            nav(`/practice/${p.id}/view`);
          }}
        >
          Team view
        </button>
        <button className="btn primary" onClick={share} disabled={!p.items.length}>
          <Icon name="share" size={18} /> {copied ? 'Link copied' : 'Share with team'}
        </button>
      </header>

      <div className="lib-body practice-grid">
        <section className="practice-plan">
          <div className="row wrap practice-when">
            <label>
              Date
              <input type="date" value={p.date} onChange={(e) => change({ date: e.target.value })} />
            </label>
            <label>
              Ice time
              <input type="time" value={p.startTime} onChange={(e) => change({ startTime: e.target.value })} />
            </label>
            <div className="practice-total">
              <b>{total} min</b>
              {p.startTime && total > 0 && (
                <span className="muted">
                  {clock(p.startTime)} – {clock(addMinutes(p.startTime, total))}
                </span>
              )}
            </div>
          </div>

          {p.items.length === 0 && <p className="empty">Add drills from your library to build the practice.</p>}
          <ol className="slots">
            {p.items.map((it, i) => {
              const d = byId.get(it.drillId);
              return (
                <li key={`${it.drillId}-${i}`} className="slot card">
                  <div className="slot-time">
                    <b>{i + 1}</b>
                    {times && <small>{clock(times[i])}</small>}
                  </div>
                  {d && (
                    <button className="slot-thumb" onClick={() => nav(`/drill/${d.id}`)} title="Edit this drill">
                      <MiniThumb drill={d} />
                    </button>
                  )}
                  <div className="slot-main">
                    <b>{d?.name ?? 'Deleted drill'}</b>
                    <input
                      value={it.note}
                      placeholder="Focus for today (players see this)"
                      maxLength={500}
                      onChange={(e) => setItems((all) => all.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))}
                    />
                  </div>
                  <label className="slot-min">
                    <input
                      type="number"
                      min={0}
                      max={180}
                      value={it.minutes}
                      onChange={(e) => setItems((all) => all.map((x, j) => (j === i ? { ...x, minutes: Math.max(0, Math.min(180, Number(e.target.value) || 0)) } : x)))}
                      aria-label="Minutes"
                    />
                    <small>min</small>
                  </label>
                  <div className="step-actions">
                    <button title="Move up" disabled={i === 0} onClick={() => setItems((all) => swap(all, i, i - 1))}>↑</button>
                    <button title="Move down" disabled={i === p.items.length - 1} onClick={() => setItems((all) => swap(all, i, i + 1))}>↓</button>
                    <button title="Remove from practice" onClick={() => setItems((all) => all.filter((_, j) => j !== i))}>✕</button>
                  </div>
                </li>
              );
            })}
          </ol>

          <label>
            Notes for the team
            <textarea rows={3} value={p.notes} placeholder="e.g. Bring both jerseys. Focus tonight: quick puck support." onChange={(e) => change({ notes: e.target.value })} />
          </label>
          {teamUrl && (
            <p className="team-link">
              Team link: <a href={teamUrl}>{teamUrl}</a>{' '}
              <button
                className="link"
                onClick={async () => {
                  await api.unsharePractice(p.id);
                  setP({ ...p, shareToken: null });
                }}
              >
                Stop sharing
              </button>
            </p>
          )}
        </section>

        <aside className="practice-pick card">
          <h3>Add drills</h3>
          <input type="search" placeholder="Search your drills…" value={q} onChange={(e) => setQ(e.target.value)} />
          <ul className="pick-list">
            {matches.map((d) => {
              const count = p.items.filter((x) => x.drillId === d.id).length;
              return (
                <li key={d.id}>
                  <MiniThumb drill={d} />
                  <span>
                    <b>{d.name}</b>
                    <small className="muted">
                      {d.category}
                      {d.durationMin ? ` · ${d.durationMin} min` : ''}
                    </small>
                  </span>
                  <button
                    className="btn"
                    onClick={() => setItems((all) => [...all, { drillId: d.id, minutes: d.durationMin || 10, note: '' }])}
                    aria-label={`Add ${d.name}`}
                  >
                    + Add{count ? ` (${count})` : ''}
                  </button>
                </li>
              );
            })}
            {!matches.length && <li className="muted">No drills match.</li>}
          </ul>
        </aside>
      </div>

      <PracticeSheet practice={p} drills={drills} className="print-only" />
    </div>
  );
}

function swap<T>(a: T[], i: number, j: number): T[] {
  const out = a.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}
