import { describe, expect, it } from 'vitest';
import { buildTimeline } from '../shared/playback';
import { playerJobs, spotName } from '../shared/roles';
import { sampleDrills } from '../server/seed';
import type { DrillDoc } from '../shared/types';

describe('spotName', () => {
  it('names the same spot at either end of the rink', () => {
    expect(spotName({ x: 170, y: 42.5 })).toBe('the slot');
    expect(spotName({ x: 30, y: 42.5 })).toBe('the slot');
    expect(spotName({ x: 194, y: 42.5 })).toBe('behind the net');
    expect(spotName({ x: 130, y: 12 })).toBe('the point');
    expect(spotName({ x: 185, y: 5 })).toBe('the corner');
    expect(spotName({ x: 100, y: 42.5 })).toBe('the middle at the red line');
  });
});

describe('playerJobs', () => {
  const doc: DrillDoc = {
    colors: { off: '#f00', def: '#00f' },
    steps: [
      { id: 's1', title: 'Wall to middle', caption: '' },
      { id: 's2', title: 'Shot', caption: '', roles: { b: 'Stop at the net and look for a tip' } },
    ],
    tokens: [
      { id: 'a', kind: 'player', label: 'LW', team: 'off', x: 150, y: 10 },
      { id: 'b', kind: 'player', label: 'C', team: 'off', x: 150, y: 42.5 },
      { id: 'd', kind: 'player', label: 'C', team: 'def', x: 160, y: 60 },
      { id: 'p', kind: 'puck', label: '', team: 'off', x: 150, y: 10 },
    ],
    paths: [
      { id: 'l1', tokenId: 'a', kind: 'carry', stepId: 's1', color: '#f00', points: [{ x: 150, y: 10 }, { x: 132, y: 12 }] },
      { id: 'l2', tokenId: 'b', kind: 'skate', stepId: 's1', color: '#f00', points: [{ x: 150, y: 42.5 }, { x: 170, y: 42.5 }], after: { pathId: 'l1', at: 0.5 } },
      { id: 'l3', tokenId: 'p', kind: 'pass', stepId: 's2', color: '#f00', points: [{ x: 132, y: 12 }, { x: 170, y: 42.5 }] },
      { id: 'l4', tokenId: 'b', kind: 'skate', stepId: 's2', color: '#f00', points: [{ x: 170, y: 42.5 }, { x: 182, y: 42.5 }], after: { pathId: 'l3', at: 1 } },
    ],
  };
  const tl = buildTimeline(doc);

  it('describes moves, passes and waits in plain words, naming teammates', () => {
    const lw = playerJobs(doc, tl, 'a');
    expect(lw[0].text).toBe('Carry the puck to the point');
    expect(lw[1].text).toBe('Pass to offense C');
    const c = playerJobs(doc, tl, 'b');
    expect(c[0].text).toBe("When LW's carry is 50% done, skate to the slot");
  });

  it("uses the coach's own words when written, and says to hold when nothing happens", () => {
    const c = playerJobs(doc, tl, 'b');
    expect(c[1].text).toBe('Stop at the net and look for a tip');
    expect(c[1].auto).toBe('Take the pass from LW, then skate to the net front');
    const d = playerJobs(doc, tl, 'd');
    expect(d.map((j) => j.text)).toEqual(['Hold your spot and stay ready', 'Hold your spot and stay ready']);
    expect(d[0].active).toBe(false);
  });

  it('writes a job for every player in every sample drill', () => {
    for (const s of sampleDrills()) {
      const stl = buildTimeline(s.doc);
      for (const t of s.doc.tokens.filter((x) => x.kind === 'player' || x.kind === 'goalie')) {
        const jobs = playerJobs(s.doc, stl, t.id);
        expect(jobs).toHaveLength(s.doc.steps.length);
        for (const j of jobs) expect(j.text.length).toBeGreaterThan(5);
      }
    }
  });
});
