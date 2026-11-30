import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PracticeList } from './Practices';
import { buildTimeline } from '../../../shared/playback';
import { CATEGORIES, type Drill, type RinkView } from '../../../shared/types';
import { blankDoc, blankMeta } from '../editor/store';
import { api, type User } from '../lib/api';
import { DrillView } from '../rink/DrillView';
import { routeDoc } from '../../../shared/reads';
import { categoryColor } from '../../../shared/palette';
import { Icon, Logo } from '../ui/Icon';
import { CardMenu } from '../ui/CardMenu';

const RINKS: [RinkView, string, string][] = [
  ['full', 'Full ice', 'Breakouts, regroups, full-ice flow'],
  ['half-right', 'Half ice', 'Attacking the net on the right'],
  ['half-left', 'Half ice (left)', 'Attacking the net on the left'],
];

function Thumb({ drill }: { drill: Drill }) {
  const doc = useMemo(() => routeDoc(drill.doc), [drill.doc]);
  const frame = useMemo(() => buildTimeline(doc).startFrames[0], [doc]);
  if (!frame) return null;
  return <DrillView doc={doc} view={drill.rinkView} frame={frame} className="thumb" />;
}

export default function LibraryPage({ user, onLogout }: { user: User; onLogout: () => void }) {
  const nav = useNavigate();
  const [drills, setDrills] = useState<Drill[] | null>(null);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [error, setError] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'practices' ? 'practices' : 'drills';

  const refresh = () => api.listDrills().then(setDrills).catch((e) => setError(e.message));
  useEffect(() => {
    refresh();
  }, []);

  const create = async (view: RinkView) => {
    const d = await api.createDrill({ ...blankMeta(view), doc: blankDoc() });
    nav(`/drill/${d.id}?new=1`);
  };

  const importFile = async (f: File) => {
    try {
      const j = JSON.parse(await f.text());
      if (!j?.doc?.tokens || !j?.doc?.steps) throw new Error('Not a CoachDraw drill file');
      const d = await api.createDrill({ ...blankMeta(), ...j, doc: j.doc });
      nav(`/drill/${d.id}`);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const filtered = (drills ?? []).filter((d) => {
    const hay = `${d.name} ${d.description} ${d.tags.join(' ')} ${d.category}`.toLowerCase();
    return (!q || hay.includes(q.toLowerCase())) && (!cat || d.category === cat);
  });
  // filter chips: only categories that have drills, in the usual order, with counts
  const counts = new Map<string, number>();
  for (const d of drills ?? []) counts.set(d.category, (counts.get(d.category) ?? 0) + 1);
  const cats = [...new Set([...CATEGORIES, ...counts.keys()])].filter((c) => counts.has(c));

  const remove = async (d: Drill) => {
    if (confirm(`Delete “${d.name}”? This cannot be undone.`)) {
      await api.deleteDrill(d.id);
      refresh();
    }
  };

  return (
    <div className="library">
      <header className="app-bar">
        <div className="app-bar-in">
          <span className="brand">
            <Logo size={34} />
            <span>
              Coach<b>Draw</b>
            </span>
          </span>
          <nav className="seg lib-tabs" role="tablist" aria-label="Library">
            <button role="tab" aria-selected={tab === 'drills'} className={tab === 'drills' ? 'on' : ''} onClick={() => setParams({})}>
              Drills
            </button>
            <button role="tab" aria-selected={tab === 'practices'} className={tab === 'practices' ? 'on' : ''} onClick={() => setParams({ tab: 'practices' })}>
              Practices
            </button>
          </nav>
          <div className="spacer" />
          <CardMenu
            label={`Account: ${user.name}`}
            items={[
              { label: 'Import a drill (JSON)', icon: 'upload', onClick: () => fileRef.current?.click() },
              { label: 'Add the sample drills', icon: 'plus', onClick: () => api.addSamples().then(setDrills) },
              { label: `Sign out ${user.name}`, icon: 'logout', onClick: onLogout },
            ]}
          />
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
        </div>
      </header>
      <div className="lib-body">
        {tab === 'practices' ? <PracticeList drills={drills} /> : (
        <>
        <div className="lib-head">
          <div className="lib-title">
            <h1>Drills</h1>
            {drills && <span className="muted">{drills.length} in your library</span>}
          </div>
          <label className="search">
            <Icon name="search" size={20} />
            <input type="search" placeholder="Search drills, tags…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search drills" />
          </label>
          <div className="menu new-menu">
            <button className="btn primary new-btn" onClick={() => setNewOpen((v) => !v)} aria-expanded={newOpen}>
              <Icon name="plus" size={20} /> <span>New drill</span>
            </button>
            {newOpen && (
              <div className="popover right new-pop" role="menu" aria-label="Choose the ice">
                <b>Choose the ice</b>
                {RINKS.map(([v, label, sub]) => (
                  <button key={v} className="rink-opt" onClick={() => create(v)}>
                    <span className={`rink-glyph ${v}`} aria-hidden="true">
                      <i />
                    </span>
                    <span>
                      <b>{label}</b>
                      <small>{sub}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        {cats.length > 1 && (
          <div className="filter-chips" role="group" aria-label="Filter by category">
            <button className={`chip ${!cat ? 'on' : ''}`} aria-pressed={!cat} onClick={() => setCat('')}>
              All <small>{drills?.length}</small>
            </button>
            {cats.map((c) => (
              <button
                key={c}
                className={`chip cat ${cat === c ? 'on' : ''}`}
                aria-pressed={cat === c}
                style={{ '--cat': categoryColor(c) } as React.CSSProperties}
                onClick={() => setCat(cat === c ? '' : c)}
              >
                <i />
                {c} <small>{counts.get(c)}</small>
              </button>
            ))}
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {drills && drills.length === 0 && (
          <div className="empty card">
            <Logo size={56} />
            <h2>Your drill library is empty</h2>
            <p className="muted">Draw your first drill, or start from the sample drills and change them to suit your team.</p>
            <div className="row">
              <button className="btn primary" onClick={() => setNewOpen(true)}>New drill</button>
              <button className="btn" onClick={() => api.addSamples().then(setDrills)}>Add sample drills</button>
            </div>
          </div>
        )}
        <div className="grid">
          {filtered.map((d) => (
            <article key={d.id} className="drill-card" style={{ '--cat': categoryColor(d.category) } as React.CSSProperties}>
              <button className="dc-thumb" onClick={() => nav(`/drill/${d.id}/view`)} aria-label={`Watch ${d.name}`}>
                <Thumb drill={d} />
                <span className="dc-play" aria-hidden="true">
                  <Icon name="play" size={22} />
                </span>
                <span className="dc-badges">
                  <span className="badge">{d.doc.steps.length} step{d.doc.steps.length === 1 ? '' : 's'}</span>
                  {d.durationMin > 0 && <span className="badge">{d.durationMin} min</span>}
                  {d.shareToken && <span className="badge shared">Shared</span>}
                </span>
              </button>
              <div className="dc-body">
                <p className="dc-meta">
                  <span className="cat-tag">
                    <i />
                    {d.category}
                  </span>
                  {d.ageGroup && <span className="muted">{d.ageGroup}</span>}
                </p>
                <h3>{d.name}</h3>
                {d.description && <p className="desc">{d.description}</p>}
              </div>
              <footer className="dc-actions">
                <button className="btn primary" onClick={() => nav(`/drill/${d.id}/view`)}>
                  <Icon name="play" size={16} /> View
                </button>
                <button className="btn" onClick={() => nav(`/drill/${d.id}`)}>
                  <Icon name="edit" size={18} /> Edit
                </button>
                <div className="spacer" />
                <CardMenu
                  label={`More actions for ${d.name}`}
                  items={[
                    { label: 'Duplicate', icon: 'copy', onClick: async () => { await api.duplicateDrill(d.id); refresh(); } },
                    { label: 'Delete drill', icon: 'trash', danger: true, onClick: () => remove(d) },
                  ]}
                />
              </footer>
            </article>
          ))}
        </div>
        {drills && drills.length > 0 && filtered.length === 0 && <p className="muted empty-search">No drills match your search.</p>}
        </>
        )}
      </div>
    </div>
  );
}
