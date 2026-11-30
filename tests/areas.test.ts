import { describe, expect, it } from 'vitest';
import { areaOutline, areasForStep, tokensAlong, zoneFromStroke } from '../shared/areas';
import type { Area, DrillDoc, Pt } from '../shared/types';

const loop = (cx: number, cy: number, r: number, n = 60): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => ({ x: cx + r * Math.cos((2 * Math.PI * i) / n), y: cy + r * Math.sin((2 * Math.PI * i) / n) }));

describe('zones', () => {
  it('turns a drawn loop into a small closed outline', () => {
    const z = zoneFromStroke(loop(160, 42.5, 12))!;
    expect(z.length).toBeGreaterThan(5);
    expect(z.length).toBeLessThan(40);
  });

  it('ignores scribbles and taps', () => {
    expect(zoneFromStroke([{ x: 1, y: 1 }, { x: 2, y: 2 }])).toBeNull();
    expect(zoneFromStroke([{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 0, y: 0.1 }])).toBeNull();
  });
});

describe('links', () => {
  const at = [
    { id: 'c', at: { x: 150, y: 42.5 } },
    { id: 'lw', at: { x: 170, y: 20 } },
    { id: 'rw', at: { x: 170, y: 65 } },
  ];
  it('picks the players a drag passes through, in order, once each', () => {
    const stroke: Pt[] = [
      { x: 169, y: 21 },
      { x: 160, y: 30 },
      { x: 151, y: 42 },
      { x: 150, y: 43 },
      { x: 169, y: 64 },
    ];
    expect(tokensAlong(stroke, at)).toEqual(['lw', 'c', 'rw']);
  });

  it('follows the players as they move', () => {
    const a: Area = { id: 'a', stepId: 's1', kind: 'link', tokenIds: ['c', 'lw'], color: '#000' };
    expect(areaOutline(a, { c: { x: 1, y: 2 }, lw: { x: 3, y: 4 } })).toEqual([{ x: 1, y: 2 }, { x: 3, y: 4 }]);
  });
});

describe('areasForStep', () => {
  const doc: DrillDoc = {
    colors: { off: '#f00', def: '#00f' },
    tokens: [],
    paths: [],
    steps: [
      { id: 's1', title: '', caption: '' },
      { id: 's2', title: '', caption: '' },
    ],
    areas: [
      { id: 'z1', stepId: 's1', kind: 'zone', points: [], color: '#000' },
      { id: 'z2', stepId: 's1', kind: 'zone', points: [], color: '#000', carry: true },
      { id: 'z3', stepId: 's2', kind: 'zone', points: [], color: '#000' },
    ],
  };
  it('shows a step its own areas plus the ones carried from earlier steps', () => {
    expect(areasForStep(doc, 's1').map((a) => a.id)).toEqual(['z1', 'z2']);
    expect(areasForStep(doc, 's2').map((a) => a.id)).toEqual(['z2', 'z3']);
  });
});
