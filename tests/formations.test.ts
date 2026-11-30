import { describe, expect, it } from 'vitest';
import { FORMATIONS, placeFormation } from '../shared/formations';
import { UNIQUE_POSITIONS, type RinkView } from '../shared/types';

const VIEWS: RinkView[] = ['full', 'half-left', 'half-right'];

describe('formations', () => {
  for (const f of FORMATIONS) {
    for (const view of VIEWS) {
      it(`${f.name} fits the ${view} rink with one player per position`, () => {
        const { tokens, puck } = placeFormation(f, view);
        for (const t of tokens) {
          expect(t.x).toBeGreaterThan(0);
          expect(t.x).toBeLessThan(200);
          expect(t.y).toBeGreaterThan(0);
          expect(t.y).toBeLessThan(85);
          // half views only show one end, so everything must sit inside it
          if (view === 'half-left') expect(t.x).toBeLessThan(100);
          if (view === 'half-right') expect(t.x).toBeGreaterThan(100);
        }
        for (const team of ['off', 'def'] as const) {
          for (const label of UNIQUE_POSITIONS) {
            expect(tokens.filter((t) => t.team === team && t.label === label).length).toBeLessThanOrEqual(1);
          }
        }
        if (f.puck) {
          expect(puck).toBeDefined();
          // the puck starts on a player's stick so playback gives them possession
          expect(tokens.some((t) => Math.hypot(t.x - puck!.x, t.y - puck!.y) < 1)).toBe(true);
        }
      });
    }
  }
});
