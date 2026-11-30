import { describe, expect, it } from 'vitest';
import { ClockTrack, replayState, sanitizeEvents, type RecEvent } from '../shared/recording';

describe('ClockTrack', () => {
  it('writes the drill clock only when playback changes course', () => {
    const out: RecEvent[] = [];
    const track = new ClockTrack((e) => out.push(e));
    track.sample(0, 0, 0); // paused at start
    track.sample(1, 0, 0);
    track.sample(2, 0, 1); // press play
    for (let s = 2; s <= 5; s += 0.016) track.sample(s, s - 2, 1); // a few seconds of smooth play
    track.sample(5.5, 3, 0); // pause
    track.sample(6, 1, 0); // scrub back
    expect(out.map((e) => (e.k === 't' ? [e.at, e.t, e.rate] : null))).toEqual([
      [0, 0, 0],
      [2, 0, 1],
      [5.5, 3, 0],
      [6, 1, 0],
    ]);
  });
});

describe('replayState', () => {
  const events: RecEvent[] = [
    { at: 0, k: 't', t: 0, rate: 0 },
    { at: 1, k: 't', t: 0, rate: 2 },
    { at: 2, k: 'focus', id: 'lw' },
    { at: 3, k: 'down', id: 1, color: '#e5322d', width: 1, laser: false, p: { x: 1, y: 1 } },
    { at: 3.2, k: 'pt', id: 1, p: [{ x: 2, y: 2 }, { x: 3, y: 3 }] },
    { at: 3.4, k: 'up', id: 1 },
    { at: 4, k: 'down', id: 2, color: '#e5322d', width: 1, laser: true, p: { x: 5, y: 5 } },
    { at: 4.5, k: 'up', id: 2 },
    { at: 7, k: 'undo' },
  ];

  it('plays the drill clock forward from the last clock event', () => {
    expect(replayState(events, 0.5).t).toBe(0);
    expect(replayState(events, 2).t).toBe(2);
    expect(replayState(events, 3, 2.5).t).toBe(2.5); // never past the end of the drill
  });

  it('rebuilds ink, lingers then drops laser, and honours undo', () => {
    const s = replayState(events, 4.6);
    expect(s.focus).toBe('lw');
    expect(s.strokes.map((x) => [x.id, x.points.length, x.fading])).toEqual([
      [1, 3, false],
      [2, 1, true],
    ]);
    expect(replayState(events, 6.5).strokes.map((x) => x.id)).toEqual([1]);
    expect(replayState(events, 7).strokes).toEqual([]);
  });
});

describe('sanitizeEvents', () => {
  it('drops junk, clamps to the recording and sorts by time', () => {
    const out = sanitizeEvents(
      [
        { at: 2, k: 'clear' },
        { at: 1, k: 'down', id: 1, color: 'red; x', width: 1, p: { x: 1, y: 1 } },
        { at: 1, k: 't', t: 3, rate: 1 },
        { at: 99, k: 'undo' },
        { at: 0.5, k: 'focus', id: 'a' },
        'nope',
        { at: 1, k: 'hack' },
      ],
      10,
    );
    expect(out).toEqual([
      { at: 0.5, k: 'focus', id: 'a' },
      { at: 1, k: 't', t: 3, rate: 1 },
      { at: 2, k: 'clear' },
      { at: 10, k: 'undo' },
    ]);
    expect(sanitizeEvents('x', 10)).toBeNull();
  });
});
