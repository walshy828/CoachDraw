import type { DrillDoc, Read, ReadOption, Step } from './types';

/**
 * Reads: a play that forks. After a step the coach asks "what does the D do?" and each option ("pinches",
 * "stays") carries on with its own steps. The trunk is every step not inside an option, in array order; each
 * sequence (the trunk or an option) can end in at most one read. A route picks one option at every read.
 */
export type Route = Record<string, string>;

const reads = (doc: DrillDoc) => doc.reads ?? [];

/** The read and option a step belongs to, or null for trunk steps. */
export function optionOf(doc: DrillDoc, stepId: string): { read: Read; option: ReadOption } | null {
  for (const read of reads(doc)) for (const option of read.options) if (option.stepIds.includes(stepId)) return { read, option };
  return null;
}

/** Step ids of the sequence (trunk or option) that holds `stepId`, in order. */
export function sequenceOf(doc: DrillDoc, stepId: string): string[] {
  const o = optionOf(doc, stepId);
  if (o) return o.option.stepIds;
  return trunk(doc).map((s) => s.id);
}

export function trunk(doc: DrillDoc): Step[] {
  const inOption = new Set(reads(doc).flatMap((r) => r.options.flatMap((o) => o.stepIds)));
  return doc.steps.filter((s) => !inOption.has(s.id));
}

/** Steps along a route, following the chosen (or first) option at each read. */
export function routeSteps(doc: DrillDoc, route: Route = {}): Step[] {
  if (!reads(doc).length) return doc.steps;
  const byId = new Map(doc.steps.map((s) => [s.id, s]));
  const out = trunk(doc);
  const seen = new Set<string>();
  let last = out[out.length - 1];
  while (last) {
    const read = reads(doc).find((r) => r.after === last.id && !seen.has(r.id));
    if (!read) break;
    seen.add(read.id);
    const opt = read.options.find((o) => o.id === route[read.id]) ?? read.options[0];
    const steps = (opt?.stepIds ?? []).map((id) => byId.get(id)).filter((s): s is Step => !!s);
    if (!steps.length) break;
    out.push(...steps);
    last = steps[steps.length - 1];
  }
  return out;
}

/** The drill as it plays along one route: only that route's steps and lines. Same object when there are no reads. */
export function routeDoc(doc: DrillDoc, route: Route = {}): DrillDoc {
  if (!reads(doc).length) return doc;
  const steps = routeSteps(doc, route);
  const ids = new Set(steps.map((s) => s.id));
  return { ...doc, steps, paths: doc.paths.filter((p) => ids.has(p.stepId)), areas: doc.areas?.filter((a) => ids.has(a.stepId)) };
}

/** A route that passes through `stepId` (keeping other choices). */
export function routeTo(doc: DrillDoc, stepId: string, route: Route = {}): Route {
  const out = { ...route };
  let o = optionOf(doc, stepId);
  const guard = new Set<string>();
  while (o && !guard.has(o.read.id)) {
    guard.add(o.read.id);
    out[o.read.id] = o.option.id;
    o = optionOf(doc, o.read.after);
  }
  return out;
}

/** Reads met along a route, with the index (in the route's steps) of the step each one follows. */
export function readsOnRoute(doc: DrillDoc, route: Route = {}): { read: Read; afterIndex: number; chosen: string }[] {
  const steps = routeSteps(doc, route);
  const out: { read: Read; afterIndex: number; chosen: string }[] = [];
  steps.forEach((s, i) => {
    const read = reads(doc).find((r) => r.after === s.id);
    if (read && i < steps.length - 1) out.push({ read, afterIndex: i, chosen: route[read.id] ?? read.options[0]?.id });
  });
  return out;
}

const letter = (n: number) => String.fromCharCode(65 + (n % 26));

/**
 * Add a read after `afterId`. With steps after it in its sequence, those become option A and a new step starts
 * option B; at the end of a sequence two new options start; if a read is already there, one more option is added.
 * Returns the new doc and the step to edit next.
 */
export function addRead(doc: DrillDoc, afterId: string, uid: (p: string) => string): { doc: DrillDoc; stepId: string } {
  const all = reads(doc);
  const newStep = (title: string): Step => ({ id: uid('s'), title, caption: '' });
  const existing = all.find((r) => r.after === afterId);
  if (existing) {
    const s = newStep(`Option ${letter(existing.options.length)}`);
    const read = { ...existing, options: [...existing.options, { id: uid('o'), label: `Option ${letter(existing.options.length)}`, stepIds: [s.id] }] };
    return { doc: { ...doc, steps: [...doc.steps, s], reads: all.map((r) => (r.id === read.id ? read : r)) }, stepId: s.id };
  }
  const seq = sequenceOf(doc, afterId);
  const rest = seq.slice(seq.indexOf(afterId) + 1);
  const owner = optionOf(doc, afterId);
  const added: Step[] = [];
  let a: ReadOption;
  if (rest.length) a = { id: uid('o'), label: 'Option A', stepIds: rest };
  else {
    const s = newStep('Option A');
    added.push(s);
    a = { id: uid('o'), label: 'Option A', stepIds: [s.id] };
  }
  const bStep = newStep('Option B');
  added.push(bStep);
  const read: Read = { id: uid('r'), after: afterId, question: "What's the read?", options: [a, { id: uid('o'), label: 'Option B', stepIds: [bStep.id] }] };
  const trimmed = owner
    ? all.map((r) =>
        r.id === owner.read.id
          ? { ...r, options: r.options.map((o) => (o.id === owner.option.id ? { ...o, stepIds: o.stepIds.filter((id) => !rest.includes(id)) } : o)) }
          : r,
      )
    : all;
  return { doc: { ...doc, steps: [...doc.steps, ...added], reads: [...trimmed, read] }, stepId: rest.length ? bStep.id : added[0].id };
}

/** Every step inside an option, including options of reads further down it. */
function optionSubtree(doc: DrillDoc, option: ReadOption): Set<string> {
  const out = new Set<string>();
  const visit = (ids: string[]) => {
    for (const id of ids) {
      if (out.has(id)) continue;
      out.add(id);
      for (const r of reads(doc).filter((x) => x.after === id)) for (const o of r.options) visit(o.stepIds);
    }
  };
  visit(option.stepIds);
  return out;
}

/** Delete an option with all its steps and lines (and any reads inside it). */
export function removeOption(doc: DrillDoc, readId: string, optionId: string): DrillDoc {
  const read = reads(doc).find((r) => r.id === readId);
  const option = read?.options.find((o) => o.id === optionId);
  if (!read || !option) return doc;
  const gone = optionSubtree(doc, option);
  return normalizeReads({
    ...doc,
    steps: doc.steps.filter((s) => !gone.has(s.id)),
    paths: doc.paths.filter((p) => !gone.has(p.stepId)),
    reads: reads(doc)
      .filter((r) => !gone.has(r.after))
      .map((r) => (r.id === readId ? { ...r, options: r.options.filter((o) => o.id !== optionId) } : r)),
  });
}

/**
 * Keep reads consistent after edits: options only list real steps, empty options go, a read with one option
 * folds back into the play, and every read hangs off the last step of its sequence.
 */
export function normalizeReads(doc: DrillDoc): DrillDoc {
  if (!doc.reads) return doc;
  let d: DrillDoc = doc;
  for (let pass = 0; pass < 6; pass++) {
    const ids = new Set(d.steps.map((s) => s.id));
    let changed = false;
    let rs = (d.reads ?? []).map((r) => {
      const options = r.options.map((o) => ({ ...o, stepIds: o.stepIds.filter((id) => ids.has(id)) })).filter((o) => o.stepIds.length);
      if (options.length !== r.options.length || options.some((o, i) => o.stepIds.length !== r.options[i].stepIds.length)) changed = true;
      return { ...r, options };
    });
    // a read whose step is gone takes its options with it
    const orphan = rs.find((r) => !ids.has(r.after));
    if (orphan) {
      const gone = new Set(orphan.options.flatMap((o) => [...optionSubtree({ ...d, reads: rs }, o)]));
      d = { ...d, steps: d.steps.filter((s) => !gone.has(s.id)), paths: d.paths.filter((p) => !gone.has(p.stepId)), reads: rs.filter((r) => r !== orphan) };
      continue;
    }
    const empty = rs.find((r) => r.options.length === 0);
    if (empty) {
      d = { ...d, reads: rs.filter((r) => r !== empty) };
      continue;
    }
    // one option left: it is just the rest of the play again
    const single = rs.find((r) => r.options.length === 1);
    if (single) {
      const moved = single.options[0].stepIds;
      rs = rs.filter((r) => r !== single);
      const owner = optionOf({ ...d, reads: rs }, single.after);
      if (owner) {
        rs = rs.map((r) =>
          r.id === owner.read.id
            ? { ...r, options: r.options.map((o) => (o.id === owner.option.id ? { ...o, stepIds: [...o.stepIds, ...moved] } : o)) }
            : r,
        );
        d = { ...d, reads: rs };
      } else {
        // back on the trunk: put the steps right after the step they followed
        const movedSet = new Set(moved);
        const rest = d.steps.filter((s) => !movedSet.has(s.id));
        const at = rest.findIndex((s) => s.id === single.after) + 1;
        const byId = new Map(d.steps.map((s) => [s.id, s]));
        d = { ...d, steps: [...rest.slice(0, at), ...moved.map((id) => byId.get(id)!), ...rest.slice(at)], reads: rs };
      }
      continue;
    }
    // each read follows the last step of its sequence
    const fixed = rs.map((r) => {
      const seq = sequenceOf({ ...d, reads: rs }, r.after);
      const last = seq[seq.length - 1];
      return last && last !== r.after ? { ...r, after: last } : r;
    });
    if (fixed.some((r, i) => r !== rs[i])) changed = true;
    d = { ...d, reads: fixed };
    if (!changed) break;
  }
  return d.reads && d.reads.length === 0 ? { ...d, reads: undefined } : d;
}
