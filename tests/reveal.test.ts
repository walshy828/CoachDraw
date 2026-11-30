import { describe, expect, it } from 'vitest';
import { pathLength, slicePath } from '../shared/geometry';
import { buildTimeline, pathProgress } from '../shared/playback';
import type { DrillDoc } from '../shared/types';

describe('slicePath', () => {
  const pts = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
  ];

  it('cuts a polyline at a distance along it', () => {
    const half = slicePath(pts, 15);
    expect(half).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }]);
    expect(pathLength(half)).toBeCloseTo(15);
  });

  it('returns just the start for zero and the whole line past the end', () => {
    expect(slicePath(pts, 0)).toEqual([{ x: 0, y: 0 }]);
    expect(slicePath(pts, 99)).toEqual(pts);
  });
});

describe('pathProgress', () => {
  const doc: DrillDoc = {
    colors: { off: '#f00', def: '#00f' },
    steps: [
      { id: 's1', title: '1', caption: '' },
      { id: 's2', title: '2', caption: '' },
    ],
    tokens: [{ id: 'a', kind: 'player', label: 'C', team: 'off', x: 10, y: 10 }],
    paths: [
      { id: 'l1', tokenId: 'a', kind: 'skate', stepId: 's1', color: '#f00', points: [{ x: 10, y: 10 }, { x: 62, y: 10 }] },
      { id: 'l2', tokenId: 'a', kind: 'skate', stepId: 's2', color: '#f00', points: [{ x: 62, y: 10 }, { x: 62, y: 62 }], delay: 1 },
    ],
  };
  const tl = buildTimeline(doc);

  it('tracks how far each line of the playing step has been skated', () => {
    expect(pathProgress(tl, 0).l1).toBe(0);
    expect(pathProgress(tl, tl.durations[0] / 2).l1).toBeCloseTo(0.5);
    // only the playing step's lines are listed
    expect(pathProgress(tl, 0.1).l2).toBeUndefined();
  });

  it('keeps a held line at zero until its delay is over, and everything complete at the end', () => {
    expect(pathProgress(tl, tl.starts[1] + 0.5).l2).toBe(0);
    expect(pathProgress(tl, tl.total).l2).toBe(1);
  });
});
