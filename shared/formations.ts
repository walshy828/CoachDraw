import type { RinkView, Team, TokenKind } from './types';

/**
 * Ready-made starting setups a coach can drop on the ice and then draw movement from.
 * Coordinates are written for the RIGHT end of a full-size rink (goal line x=189, blue line x=125, net at y=42.5).
 * `place()` mirrors them for the left-half view and for "defend" setups on the full rink.
 */
export interface FormationToken {
  label: string;
  team: Team;
  x: number;
  y: number;
}

export interface Formation {
  id: string;
  name: string;
  blurb: string;
  /** "attack" setups sit in the zone being attacked; "defend" ones sit in the coach's own zone on a full rink. */
  zone: 'attack' | 'defend';
  tokens: FormationToken[];
  /** Label of the offense player who starts with the puck, or the defense one ("def:LD"). Omit for no puck. */
  puck?: string;
}

export const FORMATIONS: Formation[] = [
  {
    id: 'breakout',
    name: 'Breakout',
    blurb: 'D retrieves behind the net, wings on the wall, C low support',
    zone: 'defend',
    puck: 'LD',
    tokens: [
      { label: 'G', team: 'off', x: 186, y: 42.5 },
      { label: 'LD', team: 'off', x: 184, y: 26 },
      { label: 'RD', team: 'off', x: 184, y: 59 },
      { label: 'C', team: 'off', x: 164, y: 42.5 },
      { label: 'LW', team: 'off', x: 150, y: 10 },
      { label: 'RW', team: 'off', x: 150, y: 75 },
    ],
  },
  {
    id: 'forecheck-212',
    name: '2-1-2 forecheck',
    blurb: 'Two pressure, one high, D pinching; opponent retrieves',
    zone: 'attack',
    puck: 'def:LD',
    tokens: [
      { label: 'LW', team: 'off', x: 176, y: 22 },
      { label: 'RW', team: 'off', x: 160, y: 56 },
      { label: 'C', team: 'off', x: 146, y: 42.5 },
      { label: 'LD', team: 'off', x: 126, y: 26 },
      { label: 'RD', team: 'off', x: 126, y: 59 },
      { label: 'LD', team: 'def', x: 184, y: 30 },
      { label: 'RD', team: 'def', x: 184, y: 56 },
    ],
  },
  {
    id: 'pp-131',
    name: 'Power play 1-3-1',
    blurb: 'Point, three across the middle, bumper at the goal line; penalty-kill box',
    zone: 'attack',
    puck: 'RD',
    tokens: [
      { label: 'RD', team: 'off', x: 130, y: 42.5 },
      { label: 'LW', team: 'off', x: 156, y: 11 },
      { label: 'C', team: 'off', x: 160, y: 42.5 },
      { label: 'RW', team: 'off', x: 156, y: 74 },
      { label: 'LD', team: 'off', x: 174, y: 42.5 },
      { label: 'C', team: 'def', x: 164, y: 34 },
      { label: 'LW', team: 'def', x: 164, y: 51 },
      { label: 'LD', team: 'def', x: 176, y: 32 },
      { label: 'RD', team: 'def', x: 176, y: 53 },
      { label: 'G', team: 'def', x: 186, y: 42.5 },
    ],
  },
  {
    id: 'pp-212',
    name: 'Power play 2-1-2',
    blurb: 'Two points, slot, two low; penalty-kill box',
    zone: 'attack',
    puck: 'LD',
    tokens: [
      { label: 'LD', team: 'off', x: 130, y: 25 },
      { label: 'RD', team: 'off', x: 130, y: 60 },
      { label: 'C', team: 'off', x: 158, y: 42.5 },
      { label: 'LW', team: 'off', x: 178, y: 18 },
      { label: 'RW', team: 'off', x: 178, y: 67 },
      { label: 'C', team: 'def', x: 160, y: 35 },
      { label: 'LW', team: 'def', x: 160, y: 50 },
      { label: 'LD', team: 'def', x: 174, y: 33 },
      { label: 'RD', team: 'def', x: 174, y: 52 },
      { label: 'G', team: 'def', x: 186, y: 42.5 },
    ],
  },
  {
    id: 'cycle-32',
    name: 'Zone offense 3-2',
    blurb: 'Three low for the cycle, two D on the blue line',
    zone: 'attack',
    puck: 'LW',
    tokens: [
      { label: 'LW', team: 'off', x: 178, y: 16 },
      { label: 'C', team: 'off', x: 162, y: 42.5 },
      { label: 'RW', team: 'off', x: 178, y: 69 },
      { label: 'LD', team: 'off', x: 130, y: 27 },
      { label: 'RD', team: 'off', x: 130, y: 58 },
    ],
  },
];

const RINK_L = 200;

/** Concrete tokens for a formation in the given rink view, plus which of them (by index) carries the puck. */
export function placeFormation(f: Formation, view: RinkView) {
  const mirror = view === 'half-left' || (view === 'full' && f.zone === 'defend');
  const place = (t: FormationToken) => ({ ...t, x: mirror ? RINK_L - t.x : t.x });
  const tokens = f.tokens.map(place);
  const [side, label] = f.puck?.startsWith('def:') ? (['def', f.puck.slice(4)] as const) : (['off', f.puck ?? ''] as const);
  const carrier = f.puck ? tokens.find((t) => t.team === side && t.label === label) : undefined;
  const kindOf = (label: string): TokenKind => (label === 'G' ? 'goalie' : 'player');
  return {
    tokens: tokens.map((t) => ({ ...t, kind: kindOf(t.label) })),
    puck: carrier ? { x: carrier.x, y: carrier.y } : undefined,
  };
}
