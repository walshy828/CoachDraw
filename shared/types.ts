export interface Pt {
  x: number;
  y: number;
}

export type TokenKind = 'player' | 'goalie' | 'puck' | 'cone';
export type Team = 'off' | 'def';
export type PathKind = 'skate' | 'carry' | 'back' | 'pass' | 'shot';
export type RinkView = 'full' | 'half-left' | 'half-right';

export interface Token {
  id: string;
  kind: TokenKind;
  label: string;
  team: Team;
  x: number;
  y: number;
  color?: string;
}

export interface DrawPath {
  id: string;
  /** Token that moves along this path (the puck for pass/shot). Null = decorative only. */
  tokenId: string | null;
  kind: PathKind;
  stepId: string;
  points: Pt[];
  color: string;
  /** Extra seconds to hold before this line starts (after its trigger, or the previous line of the same token). */
  delay?: number;
  /** Start when another line in the same step has reached this fraction (0-1) of its length. */
  after?: { pathId: string; at: number };
  /** Speed multiplier (1 = normal). */
  speed?: number;
}

export interface Step {
  id: string;
  title: string;
  caption: string;
  /** Coach-written job per player for this step (token id → text); overrides the generated one. */
  roles?: Record<string, string>;
}

/** One answer to a read: its label and the steps that follow when this is what happens. */
export interface ReadOption {
  id: string;
  label: string;
  stepIds: string[];
}

/** A fork after a step: "What does the D do?" with two or more options, each with its own steps. */
export interface Read {
  id: string;
  /** The step the read comes after (always the last step of its sequence). */
  after: string;
  question: string;
  options: ReadOption[];
}

/**
 * Shading on the ice for one step: a drawn zone (a closed outline), or a shape joining players (support triangle,
 * D pair, PK box) that follows them as they skate.
 */
export interface Area {
  id: string;
  stepId: string;
  kind: 'zone' | 'link';
  /** Zone outline (rink feet). */
  points?: Pt[];
  /** Players joined by a link, in order. */
  tokenIds?: string[];
  color: string;
  label?: string;
  /** Keep showing in every later step too. */
  carry?: boolean;
}

export interface DrillDoc {
  tokens: Token[];
  paths: DrawPath[];
  steps: Step[];
  colors: { off: string; def: string };
  /** Forks in the play (see shared/reads.ts). */
  reads?: Read[];
  /** Shaded zones and player links (see shared/areas.ts). */
  areas?: Area[];
  /** How fast players skate and move the puck in playback (see PACES in shared/playback.ts). Default adult. */
  pace?: Pace;
}

export type Pace = 'adult' | 'u15' | 'u13' | 'u11' | 'u9';

export interface DrillMeta {
  name: string;
  description: string;
  notes: string;
  category: string;
  ageGroup: string;
  durationMin: number;
  tags: string[];
  rinkView: RinkView;
}

export interface Drill extends DrillMeta {
  id: number;
  doc: DrillDoc;
  shareToken: string | null;
  createdAt: string;
  updatedAt: string;
}

/** One drill slot in a practice. */
export interface PracticeItem {
  drillId: number;
  minutes: number;
  /** What to focus on in this practice (e.g. "Ds: head up before the pass"). */
  note: string;
}

export interface Practice {
  id: number;
  title: string;
  /** YYYY-MM-DD, or '' when undated. */
  date: string;
  /** HH:MM ice time, or ''. */
  startTime: string;
  notes: string;
  items: PracticeItem[];
  shareToken: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A practice as the team sees it from its link: the drills come along so phones need nothing else. */
export interface SharedPractice extends Practice {
  drills: Drill[];
}

export const CATEGORIES = [
  'Warm-up',
  'Breakout',
  'Zone Entry',
  'Offensive Zone',
  'Backcheck / Tracking',
  'Regroup',
  'Transition',
  'Shooting',
  'Passing',
  'Puck Management',
  'Special Teams',
  'Game Play',
  'Other',
] as const;

export const DEFAULT_COLORS = { off: '#f2b705', def: '#d62839' };

/** Positions where a team may only have one player on the ice. */
export const UNIQUE_POSITIONS = ['C', 'LW', 'RW', 'LD', 'RD', 'G'] as const;
