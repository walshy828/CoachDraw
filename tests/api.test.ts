import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let app: import('express').Express;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coachdraw-test-'));

beforeAll(async () => {
  process.env.DATA_DIR = dir;
  process.env.SESSION_SECRET = 'test-secret';
  process.env.AUTH_RATE_LIMIT = '1000';
  const mod = await import('../server/index');
  app = mod.createApp();
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const doc = {
  tokens: [{ id: 't1', kind: 'player', label: 'C', team: 'off', x: 10, y: 10 }],
  paths: [],
  steps: [{ id: 's1', title: 'Step 1', caption: '' }],
  colors: { off: '#f2b705', def: '#d62839' },
};

async function signUp(email: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({ email, password: 'password123', name: 'Coach' });
  expect(res.status).toBe(201);
  return agent;
}

describe('api', () => {
  it('requires auth', async () => {
    expect((await request(app).get('/api/drills')).status).toBe(401);
  });

  it('registers with sample drills, persists edits, and isolates users', async () => {
    const a = await signUp('a@example.com');
    const b = await signUp('b@example.com');

    const list = await a.get('/api/drills');
    expect(list.body.length).toBe(7);

    const created = await a.post('/api/drills').send({ name: 'My drill', doc });
    expect(created.status).toBe(201);
    const id = created.body.id;

    const upd = await a.put(`/api/drills/${id}`).send({ name: 'Renamed', notes: 'n', rinkView: 'half-right', doc });
    expect(upd.body.name).toBe('Renamed');
    expect(upd.body.rinkView).toBe('half-right');

    expect((await b.get(`/api/drills/${id}`)).status).toBe(404);
    expect((await b.put(`/api/drills/${id}`).send({ name: 'x', doc })).status).toBe(404);
    expect((await b.delete(`/api/drills/${id}`)).status).toBe(404);
    expect((await b.get('/api/drills')).body.every((d: { id: number }) => d.id !== id)).toBe(true);
  });

  it('rejects bad logins and short passwords', async () => {
    await signUp('c@example.com');
    expect((await request(app).post('/api/auth/login').send({ email: 'c@example.com', password: 'nope' })).status).toBe(401);
    expect((await request(app).post('/api/auth/register').send({ email: 'd@example.com', password: 'short' })).status).toBe(400);
    expect((await request(app).post('/api/auth/register').send({ email: 'c@example.com', password: 'password123' })).status).toBe(409);
  });

  it('shares read-only via token and can stop sharing', async () => {
    const a = await signUp('e@example.com');
    const d = (await a.post('/api/drills').send({ name: 'Shared', doc })).body;
    const { shareToken } = (await a.post(`/api/drills/${d.id}/share`)).body;
    const pub = await request(app).get(`/api/shared/${shareToken}`);
    expect(pub.status).toBe(200);
    expect(pub.body.name).toBe('Shared');
    expect(pub.body.shareToken).toBeNull();
    await a.delete(`/api/drills/${d.id}/share`);
    expect((await request(app).get(`/api/shared/${shareToken}`)).status).toBe(404);
  });

  it('duplicates and deletes', async () => {
    const a = await signUp('f@example.com');
    const d = (await a.post('/api/drills').send({ name: 'Orig', doc })).body;
    const copy = await a.post(`/api/drills/${d.id}/duplicate`);
    expect(copy.body.name).toBe('Orig (copy)');
    expect((await a.delete(`/api/drills/${copy.body.id}`)).status).toBe(200);
  });

  it('rejects malformed documents', async () => {
    const a = await signUp('g@example.com');
    expect((await a.post('/api/drills').send({ name: 'bad', doc: { tokens: 1 } })).status).toBe(400);
  });

  it('stores talk-throughs with audio for the owner and serves them on shared links', async () => {
    const a = await signUp('rec@example.com');
    const b = await signUp('rec2@example.com');
    const d = (await a.post('/api/drills').send({ name: 'Rec', doc })).body;
    const audio = Buffer.from('fake-opus-bytes');
    const body = {
      title: 'Breakout walk-through',
      duration: 12.5,
      mime: 'audio/webm;codecs=opus',
      audio: audio.toString('base64'),
      events: [{ at: 1, k: 't', t: 0, rate: 1 }, { at: 50, k: 'clear' }, { at: 2, k: 'evil' }],
    };
    const made = await a.post(`/api/drills/${d.id}/recordings`).send(body);
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ title: 'Breakout walk-through', duration: 12.5, hasAudio: true });
    expect(made.body.events).toEqual([{ at: 1, k: 't', t: 0, rate: 1 }, { at: 12.5, k: 'clear' }]);

    // other coaches can't see or add to it
    expect((await b.get(`/api/drills/${d.id}/recordings`)).status).toBe(404);
    expect((await b.post(`/api/drills/${d.id}/recordings`).send(body)).status).toBe(404);

    const list = (await a.get(`/api/drills/${d.id}/recordings`)).body;
    expect(list).toHaveLength(1);
    const snd = await a.get(`/api/drills/${d.id}/recordings/${made.body.id}/audio`).buffer(true);
    expect(snd.headers['content-type']).toContain('audio/webm');
    expect(Buffer.from(snd.body).equals(audio)).toBe(true);

    // not public until shared, then readable through the share token
    const { shareToken } = (await a.post(`/api/drills/${d.id}/share`)).body;
    expect((await request(app).get(`/api/shared/${shareToken}/recordings`)).body).toHaveLength(1);
    expect((await request(app).get(`/api/shared/${shareToken}/recordings/${made.body.id}/audio`)).status).toBe(200);
    expect((await request(app).get('/api/shared/nope/recordings')).status).toBe(404);

    // bad input
    expect((await a.post(`/api/drills/${d.id}/recordings`).send({ ...body, mime: 'text/html' })).status).toBe(400);
    expect((await a.post(`/api/drills/${d.id}/recordings`).send({ ...body, duration: 99999 })).status).toBe(400);

    expect((await a.delete(`/api/drills/${d.id}/recordings/${made.body.id}`)).status).toBe(200);
    expect((await a.get(`/api/drills/${d.id}/recordings`)).body).toEqual([]);
  });

  it('keeps reads (forks) in a saved drill and drops malformed ones', async () => {
    const a = await signUp('reads@example.com');
    const forked = {
      ...doc,
      steps: [...doc.steps, { id: 's2', title: 'A', caption: '' }, { id: 's3', title: 'B', caption: '' }],
      reads: [
        { id: 'r1', after: 's1', question: 'D pinches?', options: [{ id: 'o1', label: 'Pinches', stepIds: ['s2'] }, { id: 'o2', label: 'Stays', stepIds: ['s3'] }] },
        { id: 'bad', options: 'nope' },
      ],
    };
    const d = (await a.post('/api/drills').send({ name: 'Forked', doc: forked })).body;
    expect(d.doc.reads).toEqual([forked.reads[0]]);
  });

  it('keeps zones and player links, dropping malformed ones', async () => {
    const a = await signUp('areas@example.com');
    const zone = { id: 'z1', stepId: 's1', kind: 'zone', color: '#2b7fff', label: 'Slot', points: [{ x: 160, y: 35 }, { x: 175, y: 35 }, { x: 175, y: 50 }] };
    const link = { id: 'l1', stepId: 's1', kind: 'link', color: '#f2b705', tokenIds: ['t1', 't2'], carry: true };
    const d = (
      await a.post('/api/drills').send({
        name: 'Zones',
        doc: { ...doc, areas: [zone, link, { id: 'x', stepId: 's1', kind: 'zone', color: 'url(evil)', points: [] }, { id: 'y', kind: 'link' }] },
      })
    ).body;
    expect(d.doc.areas).toEqual([zone, link]);
  });

  it('builds practices from your own drills and shares them with the team', async () => {
    const a = await signUp('prac@example.com');
    const b = await signUp('prac2@example.com');
    const d1 = (await a.post('/api/drills').send({ name: 'Warm-up', doc })).body;
    const d2 = (await a.post('/api/drills').send({ name: 'Breakout', doc })).body;
    const foreign = (await b.post('/api/drills').send({ name: 'Not yours', doc })).body;
    await a.post(`/api/drills/${d2.id}/recordings`).send({ title: 'Talk', duration: 2, events: [] });

    const made = await a.post('/api/practices').send({
      title: 'Tuesday',
      date: '2026-12-01',
      startTime: '18:00',
      items: [
        { drillId: d1.id, minutes: 10, note: 'Get the legs going' },
        { drillId: foreign.id, minutes: 10, note: 'sneaky' },
        { drillId: d2.id, minutes: 999, note: '' },
      ],
    });
    expect(made.status).toBe(201);
    // other coaches' drills are dropped; minutes are clamped
    expect(made.body.items).toEqual([
      { drillId: d1.id, minutes: 10, note: 'Get the legs going' },
      { drillId: d2.id, minutes: 180, note: '' },
    ]);
    expect((await b.get(`/api/practices/${made.body.id}`)).status).toBe(404);
    expect((await a.get('/api/practices')).body).toHaveLength(1);

    const { shareToken } = (await a.post(`/api/practices/${made.body.id}/share`)).body;
    const team = await request(app).get(`/api/shared-practice/${shareToken}`);
    expect(team.status).toBe(200);
    expect(team.body.title).toBe('Tuesday');
    expect(team.body.drills.map((x: { name: string }) => x.name)).toEqual(['Warm-up', 'Breakout']);
    expect(team.body.drills.every((x: { shareToken: unknown }) => x.shareToken === null)).toBe(true);
    // talk-throughs of drills in the practice come along; other drills don't
    expect((await request(app).get(`/api/shared-practice/${shareToken}/drills/${d2.id}/recordings`)).body).toHaveLength(1);
    expect((await request(app).get(`/api/shared-practice/${shareToken}/drills/${foreign.id}/recordings`)).status).toBe(404);

    // a deleted drill quietly drops out of the team view
    await a.delete(`/api/drills/${d1.id}`);
    expect((await request(app).get(`/api/shared-practice/${shareToken}`)).body.items).toHaveLength(1);

    await a.delete(`/api/practices/${made.body.id}/share`);
    expect((await request(app).get(`/api/shared-practice/${shareToken}`)).status).toBe(404);
  });
});
