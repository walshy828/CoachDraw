import { describe, expect, it } from 'vitest';
import { categoryColor, DEFAULT_COLORS, PHASE_COLORS, recolorTeams } from '../shared/palette';
import type { DrillDoc } from '../shared/types';

const doc: DrillDoc = {
  colors: { off: '#F2B705', def: '#d62839' },
  tokens: [
    { id: 'a', kind: 'player', label: 'C', team: 'off', x: 0, y: 0 },
    { id: 'b', kind: 'player', label: 'LD', team: 'def', x: 0, y: 0, color: '#d62839' },
    { id: 'c', kind: 'player', label: 'X', team: 'def', x: 0, y: 0, color: '#8d6e63' },
  ],
  paths: [
    { id: 'p1', tokenId: 'a', kind: 'skate', stepId: 's', points: [], color: '#f2b705' },
    { id: 'p2', tokenId: 'b', kind: 'skate', stepId: 's', points: [], color: '#d62839' },
    { id: 'p3', tokenId: 'c', kind: 'skate', stepId: 's', points: [], color: '#8d6e63' },
  ],
  steps: [{ id: 's', title: '', caption: '' }],
  areas: [
    { id: 'z', stepId: 's', kind: 'zone', points: [], color: '#d62839' },
    { id: 'l', stepId: 's', kind: 'link', tokenIds: ['a', 'b'], color: '#d62839' },
  ],
};

describe('palette', () => {
  it('defaults keep both teams off the rink red and blue', () => {
    expect(DEFAULT_COLORS.def.toLowerCase()).not.toBe('#d62839');
    expect(DEFAULT_COLORS.off).not.toBe(DEFAULT_COLORS.def);
  });

  it('recolors team lines and players but keeps hand-picked colors', () => {
    const out = recolorTeams(doc, { off: '#f5b700', def: '#0d9488' });
    expect(out.colors).toEqual({ off: '#f5b700', def: '#0d9488' });
    expect(out.paths.map((p) => p.color)).toEqual(['#f5b700', '#0d9488', '#8d6e63']);
    expect(out.tokens.map((t) => t.color)).toEqual([undefined, undefined, '#8d6e63']);
    // zones are not team colored; links follow their players
    expect(out.areas!.map((a) => a.color)).toEqual(['#d62839', '#0d9488']);
  });

  it('colors categories by phase of the game', () => {
    expect(categoryColor('Breakout')).toBe(PHASE_COLORS.defend);
    expect(categoryColor('Zone Entry')).toBe(PHASE_COLORS.attack);
    expect(categoryColor('Something new')).toBe(PHASE_COLORS.other);
  });
});
