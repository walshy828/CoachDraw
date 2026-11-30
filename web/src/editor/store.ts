import { create } from 'zustand';
import type { Area, Drill, DrillDoc, DrillMeta, DrawPath, PathKind, Team, Token, TokenKind } from '../../../shared/types';
import { placeFormation, type Formation } from '../../../shared/formations';
import { addRead, normalizeReads, optionOf, removeOption, routeDoc, routeTo, sequenceOf, trunk, type Route } from '../../../shared/reads';
import { useMemo } from 'react';
import { DEFAULT_COLORS, UNIQUE_POSITIONS } from '../../../shared/types';
import { recolorTeams } from '../../../shared/palette';
import type { Selection } from '../rink/DrillView';

export type Tool =
  | { type: 'select' }
  | { type: 'erase' }
  | { type: 'token'; kind: TokenKind; label: string }
  /** 'auto' picks the line type from where the drag starts: puck → pass, puck carrier → carry, otherwise skate. */
  | { type: 'path'; kind: PathKind | 'auto' }
  /** Shade a zone (draw a loop) or link players (drag through them). */
  | { type: 'area'; kind: 'zone' | 'link' };

export const uid = (p: string) => `${p}${Math.random().toString(36).slice(2, 9)}`;

export const blankDoc = (): DrillDoc => ({
  tokens: [],
  paths: [],
  steps: [{ id: uid('s'), title: 'Step 1', caption: '' }],
  colors: { ...DEFAULT_COLORS },
});

export const blankMeta = (rinkView: DrillMeta['rinkView'] = 'full'): DrillMeta => ({
  name: 'Untitled drill',
  description: '',
  notes: '',
  category: 'Other',
  ageGroup: '',
  durationMin: 10,
  tags: [],
  rinkView,
});

const HISTORY_LIMIT = 100;

export const isSkaterOrGoalie = (t: Token) => t.kind === 'player' || t.kind === 'goalie';
export const isUniquePosition = (label: string) => (UNIQUE_POSITIONS as readonly string[]).includes(label);
export const teamName = (t: Team) => (t === 'off' ? 'Offense' : 'Defense');

/** The player already holding this position for the team, if any (generic labels never conflict). */
export function findSlot(doc: DrillDoc, team: Team, label: string, exceptId?: string): Token | undefined {
  if (!isUniquePosition(label)) return undefined;
  return doc.tokens.find((t) => isSkaterOrGoalie(t) && t.team === team && t.label === label && t.id !== exceptId);
}

export interface TokenSpec {
  kind: TokenKind;
  label: string;
}

interface EditorState {
  id: number | null;
  meta: DrillMeta;
  doc: DrillDoc;
  shareToken: string | null;
  tool: Tool;
  team: Team;
  cleanup: boolean;
  selection: Selection;
  activeStepId: string;
  /** Which option is shown at each read while editing (follows the step being edited). */
  route: Route;
  past: DrillDoc[];
  future: DrillDoc[];
  dirty: boolean;
  notice: string | null;

  load: (d: Drill | { meta: DrillMeta; doc: DrillDoc }) => void;
  setTool: (t: Tool) => void;
  setTeam: (t: Team) => void;
  setCleanup: (v: boolean) => void;
  setMeta: (patch: Partial<DrillMeta>) => void;
  select: (s: Selection) => void;
  setActiveStep: (id: string) => void;
  notify: (msg: string | null) => void;
  setShareToken: (t: string | null) => void;
  markSaved: () => void;

  /** Apply a change to the document, recording an undo point. */
  edit: (fn: (doc: DrillDoc) => DrillDoc) => void;
  /** Record an undo point now, then apply changes without further history (drags). */
  beginGesture: () => void;
  patch: (fn: (doc: DrillDoc) => DrillDoc) => void;
  undo: () => void;
  redo: () => void;

  addToken: (x: number, y: number) => string | null;
  /** Place a token, enforcing one player per position per team and a single puck. */
  placeToken: (spec: TokenSpec, team: Team, x: number, y: number) => string | null;
  setPosition: (id: string, label: string) => void;
  setTokenTeam: (id: string, team: Team) => void;
  /** New team colors, carried through to the players and lines still using the old ones. */
  setTeamColors: (colors: { off: string; def: string }) => void;
  addLineup: () => void;
  applyFormation: (f: Formation) => void;
  removeToken: (id: string) => void;
  removePath: (id: string) => void;
  addStep: () => void;
  removeStep: (id: string) => void;
  moveStep: (id: string, dir: -1 | 1) => void;
  updateStep: (id: string, patch: { title?: string; caption?: string }) => void;
  /** Coach's own words for a player's job in a step; empty text goes back to the generated job. */
  setRole: (stepId: string, tokenId: string, text: string) => void;
  addArea: (a: Omit<Area, 'id'>) => string;
  updateArea: (id: string, patch: Partial<Area>) => void;
  removeArea: (id: string) => void;
  /** Fork the play after a step ("what's the read?"). */
  addRead: (afterStepId: string) => void;
  updateRead: (readId: string, patch: { question?: string }) => void;
  updateOption: (readId: string, optionId: string, label: string) => void;
  removeOption: (readId: string, optionId: string) => void;
}

export const useEditor = create<EditorState>((set, get) => ({
  id: null,
  meta: blankMeta(),
  doc: blankDoc(),
  shareToken: null,
  tool: { type: 'select' },
  team: 'off',
  cleanup: true,
  selection: null,
  activeStepId: '',
  route: {},
  past: [],
  future: [],
  dirty: false,
  notice: null,

  load: (d) => {
    const meta: DrillMeta =
      'meta' in d
        ? d.meta
        : {
            name: d.name,
            description: d.description,
            notes: d.notes,
            category: d.category,
            ageGroup: d.ageGroup,
            durationMin: d.durationMin,
            tags: d.tags,
            rinkView: d.rinkView,
          };
    const doc = d.doc.steps.length ? d.doc : { ...d.doc, steps: [{ id: uid('s'), title: 'Step 1', caption: '' }] };
    set({
      id: 'id' in d ? d.id : null,
      shareToken: 'shareToken' in d ? d.shareToken : null,
      meta,
      doc,
      past: [],
      future: [],
      selection: null,
      tool: { type: 'select' },
      activeStepId: doc.steps[0].id,
      route: {},
      dirty: false,
      notice: null,
    });
  },

  setTool: (tool) => set({ tool, selection: tool.type === 'select' ? get().selection : null }),
  setTeam: (team) => set({ team }),
  setCleanup: (cleanup) => set({ cleanup }),
  setMeta: (patch) => set((s) => ({ meta: { ...s.meta, ...patch }, dirty: true })),
  select: (selection) => set({ selection }),
  setActiveStep: (activeStepId) => set((s) => ({ activeStepId, selection: null, route: routeTo(s.doc, activeStepId, s.route) })),
  notify: (notice) => set({ notice }),
  setShareToken: (shareToken) => set({ shareToken }),
  markSaved: () => set({ dirty: false }),

  edit: (fn) =>
    set((s) => ({
      doc: fn(s.doc),
      past: [...s.past, s.doc].slice(-HISTORY_LIMIT),
      future: [],
      dirty: true,
    })),
  beginGesture: () => set((s) => ({ past: [...s.past, s.doc].slice(-HISTORY_LIMIT), future: [] })),
  patch: (fn) => set((s) => ({ doc: fn(s.doc), dirty: true })),

  undo: () =>
    set((s) => {
      if (!s.past.length) return s;
      const prev = s.past[s.past.length - 1];
      const stepOk = prev.steps.some((x) => x.id === s.activeStepId);
      return {
        doc: prev,
        past: s.past.slice(0, -1),
        future: [s.doc, ...s.future],
        selection: null,
        activeStepId: stepOk ? s.activeStepId : prev.steps[0].id,
        dirty: true,
      };
    }),
  redo: () =>
    set((s) => {
      if (!s.future.length) return s;
      const next = s.future[0];
      const stepOk = next.steps.some((x) => x.id === s.activeStepId);
      return {
        doc: next,
        past: [...s.past, s.doc],
        future: s.future.slice(1),
        selection: null,
        activeStepId: stepOk ? s.activeStepId : next.steps[0].id,
        dirty: true,
      };
    }),

  addToken: (x, y) => {
    const { tool, team, placeToken } = get();
    if (tool.type !== 'token') return null;
    return placeToken({ kind: tool.kind, label: tool.label }, team, x, y);
  },

  placeToken: (spec, team, x, y) => {
    const { doc, edit } = get();
    if (spec.kind === 'player' || spec.kind === 'goalie') {
      const existing = findSlot(doc, team, spec.label);
      if (existing) {
        set({
          selection: { kind: 'token', id: existing.id },
          notice: `${teamName(team)} ${spec.label} is already on the ice. Only one per position; drag or select it instead.`,
        });
        return null;
      }
    }
    if (spec.kind === 'puck') {
      const puck = doc.tokens.find((t) => t.kind === 'puck');
      if (puck) {
        set({ selection: { kind: 'token', id: puck.id }, notice: 'There is already a puck on the ice.' });
        return null;
      }
    }
    const id = uid('t');
    const token: Token = { id, kind: spec.kind, label: spec.label, team, x, y };
    edit((d) => ({ ...d, tokens: [...d.tokens, token] }));
    set({ selection: { kind: 'token', id } });
    return id;
  },

  setPosition: (id, label) => {
    const { doc, edit } = get();
    const t = doc.tokens.find((x) => x.id === id);
    if (!t || !isSkaterOrGoalie(t) || t.label === label) return;
    const kindFor = (l: string): TokenKind => (l === 'G' ? 'goalie' : 'player');
    const other = findSlot(doc, t.team, label, id);
    edit((d) => ({
      ...d,
      tokens: d.tokens.map((x) => {
        if (x.id === id) return { ...x, label, kind: kindFor(label) };
        if (other && x.id === other.id) return { ...x, label: t.label, kind: kindFor(t.label) };
        return x;
      }),
    }));
    if (other) set({ notice: `Swapped positions: ${t.label} ⇄ ${label}` });
  },

  setTokenTeam: (id, team) => {
    const { doc, edit } = get();
    const t = doc.tokens.find((x) => x.id === id);
    if (!t || t.team === team) return;
    if (isSkaterOrGoalie(t) && findSlot(doc, team, t.label, id)) {
      set({ notice: `${teamName(team)} already has a ${t.label}. Change this player's position first.` });
      return;
    }
    edit((d) => ({ ...d, tokens: d.tokens.map((x) => (x.id === id ? { ...x, team, color: undefined } : x)) }));
  },

  setTeamColors: (colors) => get().edit((d) => recolorTeams(d, colors)),

  addLineup: () => {
    const { doc, meta, edit } = get();
    const base = meta.rinkView === 'full' ? 60 : meta.rinkView === 'half-right' ? 130 : 30;
    const wanted: [string, Team, number, number][] = [
      ['C', 'off', base, 42.5],
      ['LW', 'off', base, 22],
      ['RW', 'off', base, 63],
      ['LD', 'def', base + 25, 30],
      ['RD', 'def', base + 25, 55],
    ];
    const missing = wanted.filter(([label, team]) => !findSlot(doc, team, label));
    if (!missing.length) {
      set({ notice: 'The standard lineup is already on the ice.' });
      return;
    }
    const tokens: Token[] = missing.map(([label, team, x, y]) => ({ id: uid('t'), kind: 'player', label, team, x, y }));
    edit((d) => ({ ...d, tokens: [...d.tokens, ...tokens] }));
  },

  applyFormation: (f: Formation) => {
    const { meta, edit } = get();
    const placed = placeFormation(f, meta.rinkView);
    const tokens: Token[] = placed.tokens.map((t) => ({ id: uid('t'), kind: t.kind, label: t.label, team: t.team, x: t.x, y: t.y }));
    if (placed.puck) tokens.push({ id: uid('t'), kind: 'puck', label: '', team: 'off', x: placed.puck.x, y: placed.puck.y });
    edit((d) => ({ ...d, tokens, paths: [] }));
    set({ activeStepId: get().doc.steps[0].id, selection: null, tool: { type: 'select' }, notice: `${f.name} set up. Choose Draw and drag from a player to show where they go.` });
  },

  removeToken: (id) =>
    get().edit((d) => ({
      ...d,
      tokens: d.tokens.filter((t) => t.id !== id),
      paths: d.paths.filter((p) => p.tokenId !== id),
      // a link loses the player; with fewer than two left it goes
      areas: d.areas
        ?.map((a) => (a.kind === 'link' ? { ...a, tokenIds: a.tokenIds?.filter((t) => t !== id) } : a))
        .filter((a) => a.kind !== 'link' || (a.tokenIds?.length ?? 0) >= 2),
    })),
  removePath: (id) => get().edit((d) => ({ ...d, paths: d.paths.filter((p) => p.id !== id) })),

  addStep: () => {
    const id = uid('s');
    const { activeStepId } = get();
    get().edit((d) => {
      const step = { id, title: `Step ${sequenceOf(d, activeStepId).length + 1}`, caption: '' };
      const owner = optionOf(d, activeStepId);
      // a new step goes at the end of the sequence being edited (before any read that follows it)
      const reads = owner
        ? d.reads!.map((r) => (r.id === owner.read.id ? { ...r, options: r.options.map((o) => (o.id === owner.option.id ? { ...o, stepIds: [...o.stepIds, id] } : o)) } : r))
        : d.reads;
      return normalizeReads({ ...d, steps: [...d.steps, step], reads });
    });
    get().setActiveStep(id);
  },
  removeStep: (id) => {
    const { doc } = get();
    if (doc.steps.length <= 1) return;
    const seq = sequenceOf(doc, id);
    const pos = seq.indexOf(id);
    const forkHere = doc.reads?.find((r) => r.after === id);
    if (forkHere && pos === 0 && !optionOf(doc, id)) {
      set({ notice: 'The options of the read come after this step. Delete the options first, or add a step before it.' });
      return;
    }
    get().edit((d) =>
      normalizeReads({
        ...d,
        steps: d.steps.filter((s) => s.id !== id),
        paths: d.paths.filter((p) => p.stepId !== id),
        areas: d.areas?.filter((a) => a.stepId !== id),
        // a read on this step moves to the step before it
        reads: d.reads?.map((r) => (r.after === id && pos > 0 ? { ...r, after: seq[pos - 1] } : r)),
      }),
    );
    if (get().activeStepId === id || !get().doc.steps.some((s) => s.id === get().activeStepId)) {
      const left = get().doc.steps;
      const next = (pos > 0 && left.find((s) => s.id === seq[pos - 1])) || trunk(get().doc)[0] || left[0];
      get().setActiveStep(next.id);
    }
  },
  moveStep: (id, dir) =>
    get().edit((d) => {
      // steps move within their own sequence: the trunk, or the option they belong to
      const owner = optionOf(d, id);
      if (owner) {
        const ids = owner.option.stepIds.slice();
        const i = ids.indexOf(id);
        const j = i + dir;
        if (j < 0 || j >= ids.length) return d;
        [ids[i], ids[j]] = [ids[j], ids[i]];
        return normalizeReads({
          ...d,
          reads: d.reads!.map((r) => (r.id === owner.read.id ? { ...r, options: r.options.map((o) => (o.id === owner.option.id ? { ...o, stepIds: ids } : o)) } : r)),
        });
      }
      const t = trunk(d).map((s) => s.id);
      const k = t.indexOf(id);
      const other = t[k + dir];
      if (!other) return d;
      const i = d.steps.findIndex((s) => s.id === id);
      const j = d.steps.findIndex((s) => s.id === other);
      const steps = d.steps.slice();
      [steps[i], steps[j]] = [steps[j], steps[i]];
      return normalizeReads({ ...d, steps });
    }),
  updateStep: (id, p) =>
    get().patch((d) => ({ ...d, steps: d.steps.map((s) => (s.id === id ? { ...s, ...p } : s)) })),
  addArea: (a) => {
    const id = uid('a');
    get().edit((d) => ({ ...d, areas: [...(d.areas ?? []), { ...a, id }] }));
    set({ selection: { kind: 'area', id } });
    return id;
  },
  updateArea: (id, p) => {
    const fn = (d: DrillDoc) => ({ ...d, areas: d.areas?.map((a) => (a.id === id ? { ...a, ...p } : a)) });
    // typing a label shouldn't leave an undo step per keystroke
    if (Object.keys(p).every((k) => k === 'label')) get().patch(fn);
    else get().edit(fn);
  },
  removeArea: (id) => get().edit((d) => ({ ...d, areas: d.areas?.filter((a) => a.id !== id) })),
  addRead: (afterStepId) => {
    let next = '';
    get().edit((d) => {
      const r = addRead(d, afterStepId, uid);
      next = r.stepId;
      return r.doc;
    });
    get().setActiveStep(next);
    set({ notice: 'Read added. Name the read and its options in Steps, then draw what happens in each option.' });
  },
  updateRead: (readId, p) =>
    get().patch((d) => ({ ...d, reads: d.reads?.map((r) => (r.id === readId ? { ...r, ...p } : r)) })),
  updateOption: (readId, optionId, label) =>
    get().patch((d) => {
      const opt = d.reads?.find((r) => r.id === readId)?.options.find((o) => o.id === optionId);
      const first = opt?.stepIds[0];
      // the option's first step is named after it until the coach gives the step its own title
      const follows = (title: string) => !title || title === opt?.label || /^Option [A-Z]$/.test(title);
      return {
        ...d,
        steps: d.steps.map((st) => (st.id === first && follows(st.title) ? { ...st, title: label } : st)),
        reads: d.reads?.map((r) => (r.id === readId ? { ...r, options: r.options.map((o) => (o.id === optionId ? { ...o, label } : o)) } : r)),
      };
    }),
  removeOption: (readId, optionId) => {
    get().edit((d) => removeOption(d, readId, optionId));
    const { doc, activeStepId } = get();
    if (!doc.steps.some((s) => s.id === activeStepId)) get().setActiveStep(doc.reads?.find((r) => r.id === readId)?.after ?? trunk(doc)[0].id);
    else set({ route: routeTo(doc, activeStepId, get().route) });
  },
  setRole: (stepId, tokenId, text) =>
    get().patch((d) => ({
      ...d,
      steps: d.steps.map((s) => {
        if (s.id !== stepId) return s;
        const roles = { ...s.roles };
        if (text.trim()) roles[tokenId] = text;
        else delete roles[tokenId];
        return { ...s, roles: Object.keys(roles).length ? roles : undefined };
      }),
    })),
}));

export type { DrawPath };

/** The drill along the route being edited: what the canvas, dock and playback show. */
export function useViewDoc(): DrillDoc {
  const doc = useEditor((s) => s.doc);
  const route = useEditor((s) => s.route);
  return useMemo(() => routeDoc(doc, route), [doc, route]);
}
