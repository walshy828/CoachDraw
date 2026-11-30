import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Drill, Practice } from '../../../shared/types';
import { api, ownerTalk, practiceTalk } from '../lib/api';
import { PracticeView } from '../practice/PracticeView';

/** The coach's own "Team view" of a practice (what players get from the link). */
export function PracticeTeamViewPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [data, setData] = useState<{ p: Practice; drills: Drill[] } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    Promise.all([api.getPractice(Number(id)), api.listDrills()])
      .then(([p, drills]) => setData({ p, drills }))
      .catch((e) => setError(e.message));
  }, [id]);
  if (error) return <div className="center-page"><p className="error">{error}</p><Link to="/?tab=practices">Back</Link></div>;
  if (!data) return <div className="center-page">Loading…</div>;
  return (
    <PracticeView
      practice={data.p}
      drills={data.drills}
      talkFor={ownerTalk}
      onExit={() => nav('/?tab=practices')}
      onEdit={() => nav(`/practice/${id}`)}
    />
  );
}

/** Public team link: /p/:token. No account needed. */
export function SharedPracticePage() {
  const { token } = useParams();
  const [data, setData] = useState<Awaited<ReturnType<typeof api.sharedPractice>> | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.sharedPractice(token!).then(setData).catch((e) => setError(e.message));
  }, [token]);
  const talkFor = useMemo(() => (drillId: number) => practiceTalk(token!, drillId), [token]);
  if (error) return <div className="center-page"><p className="error">{error}</p></div>;
  if (!data) return <div className="center-page">Loading…</div>;
  return <PracticeView practice={data} drills={data.drills} talkFor={talkFor} />;
}
