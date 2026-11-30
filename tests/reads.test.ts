import { describe, expect, it } from 'vitest';
import { buildTimeline } from '../shared/playback';
import { addRead, normalizeReads, readsOnRoute, removeOption, routeDoc, routeSteps, routeTo, trunk } from '../shared/reads';
import type { DrillDoc } from '../shared/types';

let n = 0;
const uid = (p: string) => `${p}${++n}`;

const base = (): DrillDoc => ({
  colors: { off: '#f00', def: '#00f' },
  tokens: [{ id: 'a', kind: 'player', label: 'C', team: 'off', x: 100, y: 42.5 }],
  steps: ['s1', 's2', 's3'].map((id) => ({ id, title: id, caption: '' })),
  paths: [
    { id: 'p1', tokenId: 'a', kind: 'skate', stepId: 's1', color: '#f00', points: [{ x: 100, y: 42.5 }, { x: 120, y: 42.5 }] },
    { id: 'p3', tokenId: 'a', kind: 'skate', stepId: 's3', color: '#f00', points: [{ x: 120, y: 42.5 }, { x: 140, y: 42.5 }] },
  ],
});
const ids = (doc: DrillDoc, route = {}) => routeSteps(doc, route).map((s) => s.id);

describe('reads', () => {
  it('a play without reads is unchanged', () => {
    const d = base();
    expect(routeDoc(d)).toBe(d);
  });

  it('forking mid-play turns the rest into option A and starts option B', () => {
    const { doc, stepId } = addRead(base(), 's1', uid);
    const read = doc.reads![0];
    expect(read.after).toBe('s1');
    expect(read.options[0].stepIds).toEqual(['s2', 's3']);
    expect(read.options[1].stepIds).toEqual([stepId]);
    expect(trunk(doc).map((s) => s.id)).toEqual(['s1']);
    expect(ids(doc)).toEqual(['s1', 's2', 's3']);
    expect(ids(doc, { [read.id]: read.options[1].id })).toEqual(['s1', stepId]);
    // each route only carries its own lines, so playback follows one option
    const b = routeDoc(doc, { [read.id]: read.options[1].id });
    expect(b.paths.map((p) => p.id)).toEqual(['p1']);
    expect(buildTimeline(b).durations).toHaveLength(2);
  });

  it('forking at the end starts two new options, and again adds a third', () => {
    const one = addRead(base(), 's3', uid);
    expect(one.doc.reads![0].options.map((o) => o.stepIds.length)).toEqual([1, 1]);
    expect(one.stepId).toBe(one.doc.reads![0].options[0].stepIds[0]);
    const two = addRead(one.doc, 's3', uid);
    expect(two.doc.reads).toHaveLength(1);
    expect(two.doc.reads![0].options.map((o) => o.label)).toEqual(['Option A', 'Option B', 'Option C']);
  });

  it('routes to a step inside nested options', () => {
    const first = addRead(base(), 's1', uid).doc; // s1 | (s2 s3) or (b)
    const nested = addRead(first, 's2', uid); // inside option A: s2 | (s3) or (c)
    const outer = nested.doc.reads![0];
    const inner = nested.doc.reads![1];
    expect(inner.after).toBe('s2');
    const route = routeTo(nested.doc, nested.stepId);
    expect(route).toEqual({ [outer.id]: outer.options[0].id, [inner.id]: inner.options[1].id });
    expect(ids(nested.doc, route)).toEqual(['s1', 's2', nested.stepId]);
    expect(readsOnRoute(nested.doc, route).map((r) => r.afterIndex)).toEqual([0, 1]);
  });

  it('removing an option folds a lone remaining option back into the play', () => {
    const { doc } = addRead(base(), 's1', uid);
    const read = doc.reads![0];
    const back = removeOption(doc, read.id, read.options[1].id);
    expect(back.reads).toBeUndefined();
    expect(back.steps.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
    const other = removeOption(doc, read.id, read.options[0].id);
    expect(other.steps).toHaveLength(2);
    expect(other.paths.map((p) => p.id)).toEqual(['p1']);
  });

  it('keeps each read on the last step of its sequence', () => {
    const { doc } = addRead(base(), 's3', uid);
    const moved = normalizeReads({ ...doc, steps: [...doc.steps, { id: 'late', title: '', caption: '' }] });
    expect(moved.reads![0].after).toBe('late');
  });
});
