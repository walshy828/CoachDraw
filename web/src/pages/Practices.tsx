import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Drill, Practice } from '../../../shared/types';
import { api } from '../lib/api';
import { clock, longDate, totalMinutes } from '../practice/time';
import { CardMenu } from '../ui/CardMenu';
import { Icon } from '../ui/Icon';

const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** The coach's practices, newest first, as cards in the library. */
export function PracticeList({ drills }: { drills: Drill[] | null }) {
  const nav = useNavigate();
  const [list, setList] = useState<Practice[] | null>(null);
  const [error, setError] = useState('');
  const refresh = () => api.listPractices().then(setList).catch((e) => setError(e.message));
  useEffect(() => {
    refresh();
  }, []);

  const create = async () => {
    const p = await api.createPractice({ title: 'Practice', date: today(), startTime: '', notes: '', items: [] });
    nav(`/practice/${p.id}`);
  };
  const name = (id: number) => drills?.find((d) => d.id === id)?.name;

  return (
    <>
      <div className="lib-head">
        <div className="lib-title">
          <h1>Practices</h1>
          <span className="muted">Line up drills, set the minutes, then send the team one link.</span>
        </div>
        <div className="menu new-menu">
          <button className="btn primary new-btn" onClick={create}>
            <Icon name="plus" size={20} /> <span>New practice</span>
          </button>
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {list && list.length === 0 && (
        <div className="empty">
          <p>No practices yet.</p>
          <button className="btn primary" onClick={create}>
            Plan your first practice
          </button>
        </div>
      )}
      <div className="grid">
        {(list ?? []).map((p) => {
          const mins = totalMinutes(p.items);
          return (
            <article key={p.id} className="card practice-card">
              <button className="practice-head" onClick={() => nav(`/practice/${p.id}`)}>
                <b>{p.title}</b>
                <span className="muted">
                  {[longDate(p.date), p.startTime && clock(p.startTime)].filter(Boolean).join(' · ') || 'No date'}
                </span>
              </button>
              <p className="chips-row">
                <span className="tag">
                  {p.items.length} drill{p.items.length === 1 ? '' : 's'}
                </span>
                <span className="tag">{mins} min</span>
                {p.shareToken && <span className="tag shared">Team link on</span>}
              </p>
              <ol className="practice-mini">
                {p.items.slice(0, 5).map((i, k) => (
                  <li key={k}>
                    <span>{name(i.drillId) ?? 'Deleted drill'}</span>
                    <small>{i.minutes}′</small>
                  </li>
                ))}
                {p.items.length > 5 && <li className="muted">+{p.items.length - 5} more</li>}
              </ol>
              <div className="row dc-actions">
                <button className="btn primary" onClick={() => nav(`/practice/${p.id}/view`)} disabled={!p.items.length}>
                  Team view
                </button>
                <button className="btn" onClick={() => nav(`/practice/${p.id}`)}>
                  Edit
                </button>
                <div className="spacer" />
                <CardMenu
                  label={`More actions for ${p.title}`}
                  items={[
                    {
                      label: 'Delete practice',
                      icon: 'trash',
                      danger: true,
                      onClick: async () => {
                        if (confirm(`Delete “${p.title}”? Its drills stay in your library.`)) {
                          await api.deletePractice(p.id);
                          refresh();
                        }
                      },
                    },
                  ]}
                />
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
