import type { DrillDoc } from './types';

/**
 * One color system for the whole app. Every color here has a job, and none of them is the red or blue of the
 * rink markings, so players, the puck and lines never blend into the centre line or the blue lines.
 *
 * - Teams: your team is gold, the other team is teal. They differ in hue and lightness, so they read apart for
 *   colour-blind players too, and on a phone at arm's length.
 * - Puck: black with a white rim (the only black thing on the ice by default). Cones: safety orange.
 * - Lines: a skater's line takes their team color; a pass or shot takes the passer's.
 * - Zones: violet by default, so shading never looks like a team.
 */

export interface TeamKit {
  id: string;
  name: string;
  off: string;
  def: string;
}

/** Ready-made pairs for the two teams. The first is the default for new drills. */
export const TEAM_KITS: TeamKit[] = [
  { id: 'gold-teal', name: 'Gold / Teal', off: '#f5b700', def: '#0d9488' },
  { id: 'orange-charcoal', name: 'Orange / Charcoal', off: '#ff7a00', def: '#27303f' },
  { id: 'green-purple', name: 'Green / Purple', off: '#2f9e44', def: '#7c3aed' },
  { id: 'gold-black', name: 'Gold / Black', off: '#f5b700', def: '#27303f' },
];

export const DEFAULT_COLORS = { off: TEAM_KITS[0].off, def: TEAM_KITS[0].def };

/** Swatches for players and lines: strong on white ice and clear of the red and blue markings. */
export const PALETTE = ['#f5b700', '#ff7a00', '#2f9e44', '#0d9488', '#7c3aed', '#27303f', '#8d6e63'];

/** Zone shading. Violet first so a zone never looks like either team. */
export const ZONE_COLORS = ['#7c3aed', '#2f9e44', '#ff7a00', '#0d9488', '#f5b700', '#27303f'];

/** Telestrator ink in the viewer: bright and unlike any team or rink line. */
export const INK_COLORS = ['#ff4fa3', '#ff7a00', '#7c3aed', '#16a34a', '#27303f', '#f5b700'];

/** Selection and editing handles on the ice (matches the app accent). */
export const SELECT_COLOR = '#06b6d4';

/** Drill categories are coloured by where on the ice (or what part of the game) they live. */
export type Phase = 'skills' | 'defend' | 'neutral' | 'attack' | 'game' | 'other';

export const PHASE_COLORS: Record<Phase, string> = {
  skills: '#f5b700',
  defend: '#0d9488',
  neutral: '#7c3aed',
  attack: '#ff7a00',
  game: '#06b6d4',
  other: '#8391a7',
};

const CATEGORY_PHASE: Record<string, Phase> = {
  'Warm-up': 'skills',
  Shooting: 'skills',
  Passing: 'skills',
  'Puck Management': 'skills',
  Breakout: 'defend',
  'Backcheck / Tracking': 'defend',
  Regroup: 'neutral',
  Transition: 'neutral',
  'Zone Entry': 'attack',
  'Offensive Zone': 'attack',
  'Special Teams': 'game',
  'Game Play': 'game',
};

export const categoryColor = (category: string) => PHASE_COLORS[CATEGORY_PHASE[category] ?? 'other'];

/** Common age groups, offered as one-tap chips (free text still allowed). */
export const AGE_GROUPS = ['U9', 'U11', 'U13', 'U15', 'U18', 'Adult'];

/**
 * Change the two team colors and carry the change through the drawing: lines and players that still use a
 * team's old color take its new one. Anything the coach colored by hand stays as it is.
 */
export function recolorTeams(doc: DrillDoc, colors: { off: string; def: string }): DrillDoc {
  const swap = new Map<string, string>();
  for (const t of ['off', 'def'] as const) {
    const old = doc.colors[t].toLowerCase();
    if (!swap.has(old)) swap.set(old, colors[t]);
  }
  const next = (c: string) => swap.get(c.toLowerCase()) ?? c;
  return {
    ...doc,
    colors: { ...colors },
    tokens: doc.tokens.map((t) => (t.color && t.color.toLowerCase() === doc.colors[t.team].toLowerCase() ? { ...t, color: undefined } : t)),
    paths: doc.paths.map((p) => ({ ...p, color: next(p.color) })),
    areas: doc.areas?.map((a) => (a.kind === 'link' ? { ...a, color: next(a.color) } : a)),
  };
}
