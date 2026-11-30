import { useCallback, useMemo, useRef, useState } from 'react';
import { cleanStroke, dist, pathLength, project } from '../../../shared/geometry';
import { tokensAlong, ZONE_COLORS, zoneFromStroke } from '../../../shared/areas';
import type { Frame } from '../../../shared/playback';
import type { DrawPath, DrillDoc, PathKind, Pt, Team, TokenKind } from '../../../shared/types';
import { DrillView, tokenColor } from '../rink/DrillView';
import { RINK_L, RINK_W, unrotatePt } from '../rink/Rink';
import { ContextMenu, type MenuEntry } from './ContextMenu';
import { findSlot, isSkaterOrGoalie, teamName, uid, useEditor } from './store';

const PICK_RADIUS = 7;
const LONG_PRESS_MS = 500;
const LONG_PRESS_SLOP = 10;
/** A pass released this close (ft) to a teammate's spot lands right on their stick. */
const PASS_SNAP = 8;

type Hit = { kind: 'token' | 'path' | 'trigger' | 'area'; id: string } | null;
interface MenuState {
  x: number;
  y: number;
  rink: Pt;
  target: Hit;
}

const POSITION_CHIPS: { label: string; kind: TokenKind }[] = [
  { label: 'C', kind: 'player' },
  { label: 'LW', kind: 'player' },
  { label: 'RW', kind: 'player' },
  { label: 'LD', kind: 'player' },
  { label: 'RD', kind: 'player' },
  { label: 'G', kind: 'goalie' },
  { label: 'X', kind: 'player' },
];

const DRAW_CHIPS: { kind: PathKind; label: string }[] = [
  { kind: 'skate', label: 'Skate' },
  { kind: 'carry', label: 'Carry' },
  { kind: 'back', label: 'Back' },
  { kind: 'pass', label: 'Pass' },
  { kind: 'shot', label: 'Shot' },
];

interface Props {
  frame: Frame;
  readOnly: boolean;
  svgRef: React.RefObject<SVGSVGElement | null>;
  activeIndex: number;
  /** In playback only the steps reached so far are drawn. */
  playback: boolean;
  /** The ice is drawn turned 90° (portrait screens). */
  rotated: boolean;
  /** Open the full details sheet for whatever is selected. */
  onInspect: () => void;
  /** Playback: how far each line of the playing step has been travelled. */
  progress?: Record<string, number> | null;
  /** The drill along the route being edited (only that option's steps and lines). */
  viewDoc: DrillDoc;
}

export function Canvas({ frame, readOnly, svgRef, activeIndex, playback, rotated, onInspect, progress = null, viewDoc }: Props) {
  const s = useEditor();
  const { doc, meta, tool, selection, activeStepId, cleanup, team } = s;
  const [draft, setDraft] = useState<{ points: Pt[]; color: string } | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const gesture = useRef<
    | { type: 'drag'; id: string; dx: number; dy: number; moved: boolean; tap?: boolean }
    | { type: 'trigger'; pathId: string; moved: boolean }
    | { type: 'tap'; target: Hit }
    | { type: 'area'; kind: 'zone' | 'link'; raw: Pt[]; color: string }
    | {
        type: 'draw';
        raw: Pt[];
        tokenId: string | null;
        color: string;
        kind: PathKind;
        /** Line type was inferred (auto pen or magnet drag), so a pass into the net may become a shot. */
        auto: boolean;
        /** Started by dragging a player/puck with the Select tool on step 2+ ("move the magnet"). */
        magnet?: Hit;
      }
    | null
  >(null);
  const press = useRef<{ timer: number; cx: number; cy: number } | null>(null);

  const toRink = (e: { clientX: number; clientY: number }): Pt => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const root = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    const r = rotated ? unrotatePt(root) : root;
    return { x: Math.max(0, Math.min(RINK_L, r.x)), y: Math.max(0, Math.min(RINK_W, r.y)) };
  };

  const hit = (target: EventTarget | null): Hit => {
    const el = (target as Element | null)?.closest?.('[data-id]') as SVGElement | null;
    return el ? { kind: el.dataset.kind as NonNullable<Hit>['kind'], id: el.dataset.id! } : null;
  };

  const pickMover = (p: Pt, kind: DrawPath['kind']): string | null => {
    if (kind === 'pass' || kind === 'shot') return doc.tokens.find((t) => t.kind === 'puck')?.id ?? null;
    let best: string | null = null;
    let bestD = PICK_RADIUS;
    for (const t of doc.tokens) {
      if (!isSkaterOrGoalie(t)) continue;
      const d = dist(frame.pos[t.id] ?? t, p);
      if (d < bestD) {
        bestD = d;
        best = t.id;
      }
    }
    return best;
  };

  /** Where the puck is when the next pass of this step starts: after any pass already drawn in it. */
  const puckStart = (puckId: string): Pt => {
    const prior = doc.paths.filter((q) => q.stepId === activeStepId && q.tokenId === puckId && q.points.length > 1);
    const last = prior[prior.length - 1];
    return last ? last.points[last.points.length - 1] : (frame.pos[puckId] ?? doc.tokens.find((t) => t.id === puckId)!);
  };

  /** Spots a pass can land on: every skater's spot at the start of the step and wherever their lines in it end. */
  const snapPass = (end: Pt): Pt => {
    let best = end;
    let bestD = PASS_SNAP;
    const consider = (q: Pt) => {
      const d = dist(q, end);
      if (d < bestD) {
        bestD = d;
        best = { x: q.x, y: q.y };
      }
    };
    for (const t of doc.tokens) {
      if (!isSkaterOrGoalie(t) || t.id === frame.holder) continue;
      consider(frame.pos[t.id] ?? t);
      for (const q of doc.paths) if (q.stepId === activeStepId && q.tokenId === t.id && q.points.length > 1) consider(q.points[q.points.length - 1]);
    }
    return best;
  };

  /** Begin drawing a line. `mode` 'auto' reads the type from where the drag starts. */
  const beginDraw = (e: React.PointerEvent<SVGSVGElement>, p: Pt, target: Hit, mode: PathKind | 'auto', magnet?: Hit) => {
    let kind: PathKind;
    if (mode === 'auto') {
      const grabbed = target?.kind === 'token' ? doc.tokens.find((t) => t.id === target.id) : undefined;
      if (grabbed?.kind === 'puck') kind = 'pass';
      else {
        const who = grabbed && isSkaterOrGoalie(grabbed) ? grabbed.id : pickMover(p, 'skate');
        kind = who && who === frame.holder ? 'carry' : 'skate';
      }
    } else kind = mode;
    const grabbedId = target?.kind === 'token' && kind !== 'pass' && kind !== 'shot' ? target.id : null;
    const tokenId = grabbedId ?? pickMover(p, kind);
    const mover = doc.tokens.find((t) => t.id === tokenId);
    if (!tokenId && (kind === 'pass' || kind === 'shot')) {
      s.notify('Add a puck first (Puck button) so passes and shots can be animated.');
    } else if (!tokenId) {
      s.notify('Start the line on a player to attach it. Unattached lines are drawn but do not animate.');
    }
    const holder = frame.holder ? doc.tokens.find((t) => t.id === frame.holder) : undefined;
    const color =
      kind === 'pass' || kind === 'shot'
        ? holder
          ? tokenColor(doc, holder)
          : doc.colors[team]
        : mover
          ? tokenColor(doc, mover)
          : doc.colors[team];
    const start = (kind === 'pass' || kind === 'shot') && tokenId ? puckStart(tokenId) : mover ? (frame.pos[mover.id] ?? p) : p;
    gesture.current = { type: 'draw', raw: [start, p], tokenId, color, kind, auto: mode === 'auto', magnet };
    setDraft({ points: [start, p], color });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const cancelPress = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };

  const openMenu = (clientX: number, clientY: number, target: Hit) => {
    gesture.current = null;
    setDraft(null);
    if (target && target.kind !== 'trigger') s.select({ kind: target.kind, id: target.id });
    setMenu({ x: clientX, y: clientY, rink: toRink({ clientX, clientY }), target });
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    cancelPress();
    if (readOnly) return;
    openMenu(e.clientX, e.clientY, hit(e.target));
  };

  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (readOnly || e.button !== 0) return;
    if (menu) setMenu(null);
    const p = toRink(e);
    const target = hit(e.target);

    if (e.pointerType !== 'mouse') {
      cancelPress();
      const { clientX, clientY, pointerId } = e;
      const svg = e.currentTarget;
      press.current = {
        cx: clientX,
        cy: clientY,
        timer: window.setTimeout(() => {
          press.current = null;
          svg.releasePointerCapture?.(pointerId);
          openMenu(clientX, clientY, target);
        }, LONG_PRESS_MS),
      };
    }

    if (tool.type === 'erase') {
      if (target?.kind === 'token') s.removeToken(target.id);
      else if (target?.kind === 'path') s.removePath(target.id);
      else if (target?.kind === 'area') s.removeArea(target.id);
      return;
    }

    if (target?.kind === 'trigger' && tool.type === 'select') {
      gesture.current = { type: 'trigger', pathId: target.id, moved: false };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (tool.type === 'select') {
      if (!target || target.kind === 'trigger') return s.select(null);
      s.select({ kind: target.kind, id: target.id });
      // on touch a tap (no drag) opens the quick actions, so nothing depends on a long press
      if (e.pointerType !== 'mouse') gesture.current = { type: 'tap', target };
      if (target.kind === 'token') {
        if (activeIndex !== 0) {
          // like moving magnets on a whiteboard: on later steps, dragging a player (or the puck) draws where they go
          const t = doc.tokens.find((x) => x.id === target.id);
          if (t?.kind === 'cone') {
            if (e.pointerType === 'mouse') s.notify('Cones stay where they are set on Step 1.');
            return;
          }
          beginDraw(e, p, target, 'auto', target);
          return;
        }
        const t = doc.tokens.find((x) => x.id === target.id)!;
        gesture.current = { type: 'drag', id: t.id, dx: t.x - p.x, dy: t.y - p.y, moved: false, tap: e.pointerType !== 'mouse' };
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      return;
    }

    if (tool.type === 'area') {
      const color = tool.kind === 'zone' ? ZONE_COLORS[0] : doc.colors[team];
      gesture.current = { type: 'area', kind: tool.kind, raw: [p], color };
      setDraft({ points: [p], color });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (tool.type === 'token') {
      s.addToken(p.x, p.y);
      return;
    }

    if (tool.type === 'path') beginDraw(e, p, target, tool.kind);
  };

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (press.current && Math.hypot(e.clientX - press.current.cx, e.clientY - press.current.cy) > LONG_PRESS_SLOP) cancelPress();
    const g = gesture.current;
    if (!g) return;
    if (g.type === 'tap') {
      if (press.current === null) gesture.current = null;
      return;
    }
    const p = toRink(e);
    if (g.type === 'drag') {
      // a fingertip always wobbles: don't start dragging until it has clearly moved
      if (g.tap && !g.moved && press.current) return;
      if (!g.moved) {
        s.beginGesture();
        g.moved = true;
      }
      const x = Math.max(1, Math.min(RINK_L - 1, p.x + g.dx));
      const y = Math.max(1, Math.min(RINK_W - 1, p.y + g.dy));
      s.patch((d) => ({ ...d, tokens: d.tokens.map((t) => (t.id === g.id ? { ...t, x, y } : t)) }));
    } else if (g.type === 'trigger') {
      const target = useEditor.getState().doc.paths.find((q) => q.id === g.pathId);
      const src = target?.after && useEditor.getState().doc.paths.find((q) => q.id === target.after!.pathId);
      if (!target || !src) return;
      if (!g.moved) {
        s.beginGesture();
        g.moved = true;
      }
      const at = Math.round(project(src.points, p) * 20) / 20;
      s.patch((d) => ({ ...d, paths: d.paths.map((q) => (q.id === g.pathId ? { ...q, after: { pathId: src.id, at } } : q)) }));
    } else {
      g.raw.push(p);
      // a zone previews as a closed loop so the coach sees the area it will shade
      setDraft({ points: g.type === 'area' && g.kind === 'zone' ? [...g.raw, g.raw[0]] : g.raw.slice(), color: g.color });
    }
  };

  const onUp = (e: React.PointerEvent<SVGSVGElement>) => {
    cancelPress();
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    if (e.type === 'pointerup' && ((g.type === 'tap' && g.target) || (g.type === 'drag' && g.tap && !g.moved))) {
      const target: Hit = g.type === 'tap' ? g.target : { kind: 'token', id: g.id };
      return openMenu(e.clientX, e.clientY, target);
    }
    if (g.type === 'area') {
      setDraft(null);
      if (g.kind === 'zone') {
        const points = zoneFromStroke(g.raw);
        if (!points) return s.notify('Draw a loop around the area you want to shade.');
        s.addArea({ stepId: activeStepId, kind: 'zone', points, color: g.color });
        s.notify('Zone added. Tap it to label it ("Slot", "Get open here") or change its color.');
      } else {
        const candidates = doc.tokens.filter(isSkaterOrGoalie).map((t) => ({ id: t.id, at: frame.pos[t.id] ?? t }));
        const ids = tokensAlong(g.raw, candidates);
        if (ids.length < 2) return s.notify('Drag through at least two players to connect them.');
        const first = doc.tokens.find((t) => t.id === ids[0])!;
        s.addArea({ stepId: activeStepId, kind: 'link', tokenIds: ids, color: tokenColor(doc, first) });
        s.notify(`Connected ${ids.length} players. The shape follows them as they skate.`);
      }
      return;
    }
    if (g.type !== 'draw') return;
    setDraft(null);
    if (pathLength(g.raw) < 3) {
      // a magnet "drag" that never really moved is just a tap on the player
      if (g.magnet && e.type === 'pointerup' && e.pointerType !== 'mouse') openMenu(e.clientX, e.clientY, g.magnet);
      return;
    }
    let points = cleanStroke(g.raw, cleanup);
    if (points.length < 2) return;
    let kind = g.kind;
    const last = points[points.length - 1];
    // an inferred pass that ends in the net is a shot
    if (g.auto && kind === 'pass' && Math.abs(last.y - RINK_W / 2) <= 7 && (last.x <= 14 || last.x >= RINK_L - 14)) kind = 'shot';
    if (g.tokenId && kind !== 'pass' && kind !== 'shot') {
      // anchor the line exactly on the player's position at this step
      points = [g.raw[0], ...points.slice(1)];
    } else if (kind === 'pass' || kind === 'shot') {
      if (g.tokenId) points = [g.raw[0], ...points.slice(1)];
      // passes land on the receiver's stick so the puck is picked up in playback
      if (kind === 'pass') points[points.length - 1] = snapPass(points[points.length - 1]);
    }
    const path: DrawPath = {
      id: uid('p'),
      tokenId: g.tokenId,
      kind,
      stepId: activeStepId,
      points,
      color: g.color,
    };
    // re-dragging a magnet replaces that player's earlier move in this step (passes keep chaining)
    const replaced =
      g.magnet && g.tokenId && kind !== 'pass' && kind !== 'shot'
        ? doc.paths.filter((q) => q.stepId === activeStepId && q.tokenId === g.tokenId && q.kind !== 'pass' && q.kind !== 'shot').map((q) => q.id)
        : [];
    s.edit((d) => ({ ...d, paths: [...d.paths.filter((q) => !replaced.includes(q.id)), path] }));
    s.select({ kind: 'path', id: path.id });
    if (replaced.length) s.notify('Replaced this player’s earlier move in this step (undo to keep both). Use Draw to add a second leg.');
  };

  const startDrawing = (kind: PathKind) => s.setTool({ type: 'path', kind });

  const entries = useMemo((): MenuEntry[] => {
    if (!menu) return [];
    const { target, rink } = menu;
    const token = target?.kind === 'token' ? doc.tokens.find((t) => t.id === target.id) : undefined;
    const path = target?.kind === 'path' ? doc.paths.find((p) => p.id === target.id) : undefined;

    const area = target?.kind === 'area' ? doc.areas?.find((a) => a.id === target.id) : undefined;
    if (area) {
      return [
        { type: 'header', label: area.kind === 'zone' ? `Zone${area.label ? ` · ${area.label}` : ''}` : `Players link${area.label ? ` · ${area.label}` : ''}` },
        {
          type: 'chips',
          items: ZONE_COLORS.map((c, i) => ({
            label: ['Blue', 'Green', 'Red', 'Orange', 'Purple', 'Black'][i],
            active: area.color.toLowerCase() === c,
            onClick: () => s.updateArea(area.id, { color: c }),
          })),
        },
        { type: 'item', label: 'Label, color & more…', onClick: onInspect },
        { type: 'item', label: area.carry ? 'Show on this step only' : 'Keep showing in later steps', onClick: () => s.updateArea(area.id, { carry: !area.carry }) },
        { type: 'item', label: area.kind === 'zone' ? 'Delete zone' : 'Delete link', danger: true, onClick: () => s.removeArea(area.id) },
      ];
    }

    if (token && isSkaterOrGoalie(token)) {
      const other: Team = token.team === 'off' ? 'def' : 'off';
      return [
        { type: 'header', label: `${teamName(token.team)} ${token.label} — position` },
        {
          type: 'chips',
          items: POSITION_CHIPS.map((c) => {
            const taken = findSlot(doc, token.team, c.label, token.id);
            return {
              label: c.label,
              active: token.label === c.label,
              title: taken ? `Swap with the existing ${c.label}` : `Make this player ${c.label}`,
              onClick: () => s.setPosition(token.id, c.label),
            };
          }),
        },
        { type: 'item', label: `Switch to ${teamName(other)}`, onClick: () => s.setTokenTeam(token.id, other) },
        { type: 'header', label: 'Draw from this player' },
        { type: 'chips', items: DRAW_CHIPS.filter((c) => c.kind !== 'pass' && c.kind !== 'shot').map((c) => ({ label: c.label, onClick: () => startDrawing(c.kind) })) },
        { type: 'item', label: 'Job, color & more…', onClick: onInspect },
        { type: 'item', label: 'Delete player', danger: true, onClick: () => s.removeToken(token.id) },
      ];
    }
    if (token) {
      return [
        { type: 'header', label: token.kind === 'puck' ? 'Puck' : 'Cone' },
        ...(token.kind === 'puck'
          ? [{ type: 'chips', items: DRAW_CHIPS.filter((c) => c.kind === 'pass' || c.kind === 'shot').map((c) => ({ label: c.label, onClick: () => startDrawing(c.kind) })) } as MenuEntry]
          : []),
        { type: 'item', label: 'Delete', danger: true, onClick: () => s.removeToken(token.id) },
      ];
    }
    if (path) {
      const timed = !!path.after || (path.delay ?? 0) > 0;
      return [
        { type: 'header', label: 'Line' },
        {
          type: 'chips',
          items: DRAW_CHIPS.map((c) => ({
            label: c.label,
            active: path.kind === c.kind,
            onClick: () => s.edit((d) => ({ ...d, paths: d.paths.map((p) => (p.id === path.id ? { ...p, kind: c.kind } : p)) })),
          })),
        },
        {
          type: 'item',
          label: 'Timing, color & more…',
          onClick: () => {
            s.setTool({ type: 'select' });
            s.select({ kind: 'path', id: path.id });
            onInspect();
          },
        },
        ...(timed
          ? [
              {
                type: 'item',
                label: 'Start with the step (clear wait)',
                onClick: () =>
                  s.edit((d) => ({ ...d, paths: d.paths.map((p) => (p.id === path.id ? { ...p, after: undefined, delay: undefined } : p)) })),
              } as MenuEntry,
            ]
          : []),
        { type: 'item', label: 'Delete line', danger: true, onClick: () => s.removePath(path.id) },
      ];
    }

    // empty ice
    const adders = (t: Team): MenuEntry => ({
      type: 'chips',
      items: POSITION_CHIPS.map((c) => ({
        label: c.label,
        disabled: !!findSlot(doc, t, c.label),
        title: findSlot(doc, t, c.label) ? `${teamName(t)} ${c.label} is already on the ice` : `Add ${teamName(t)} ${c.label} here`,
        onClick: () => s.placeToken({ kind: c.kind, label: c.label }, t, rink.x, rink.y),
      })),
    });
    const hasPuck = doc.tokens.some((t) => t.kind === 'puck');
    return [
      { type: 'header', label: 'Add offense player here' },
      adders('off'),
      { type: 'header', label: 'Add defense player here' },
      adders('def'),
      {
        type: 'chips',
        items: [
          { label: 'Puck', disabled: hasPuck, onClick: () => s.placeToken({ kind: 'puck', label: '' }, 'off', rink.x, rink.y) },
          { label: 'Cone', onClick: () => s.placeToken({ kind: 'cone', label: '' }, 'off', rink.x, rink.y) },
        ],
      },
      { type: 'header', label: 'Draw movement' },
      { type: 'chips', items: DRAW_CHIPS.map((c) => ({ label: c.label, onClick: () => startDrawing(c.kind) })) },
      {
        type: 'chips',
        items: [
          { label: 'Shade a zone', onClick: () => s.setTool({ type: 'area', kind: 'zone' }) },
          { label: 'Connect players', onClick: () => s.setTool({ type: 'area', kind: 'link' }) },
        ],
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menu, doc]);

  const cursor = useMemo(() => {
    if (readOnly) return 'default';
    if (tool.type === 'select') return 'default';
    if (tool.type === 'erase') return 'not-allowed';
    return 'crosshair';
  }, [tool, readOnly]);

  return (
    <>
      <DrillView
        ref={svgRef}
        doc={viewDoc}
        view={meta.rinkView}
        frame={frame}
        activeStepId={viewDoc.steps[activeIndex]?.id ?? activeStepId}
        // like onion-skinning in animation tools: earlier steps faint, later steps hidden, so each step reads on its own
        pathMode="upto-active"
        progress={playback ? progress : null}
        selected={playback ? null : selection}
        badges
        timing={!playback}
        preview={draft}
        className="rink-svg"
        rotated={rotated}
        style={{ cursor, touchAction: 'none', WebkitTouchCallout: 'none' }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onContextMenu={onContextMenu}
      />
      {menu && <ContextMenu x={menu.x} y={menu.y} entries={entries} onClose={closeMenu} />}
    </>
  );
}
