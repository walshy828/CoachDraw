import { describe, expect, it } from 'vitest';
import { buildTimeline } from '../shared/playback';
import { gradeGuess, quizAnswer, quizStart } from '../shared/quiz';
import type { DrillDoc } from '../shared/types';

const doc: DrillDoc = {
  colors: { off: '#f00', def: '#00f' },
  steps: [
    { id: 's1', title: '1', caption: '' },
    { id: 's2', title: '2', caption: '' },
  ],
  tokens: [
    { id: 'a', kind: 'player', label: 'C', team: 'off', x: 100, y: 42.5 },
    { id: 'b', kind: 'player', label: 'LW', team: 'off', x: 120, y: 10 },
  ],
  paths: [{ id: 'l1', tokenId: 'a', kind: 'skate', stepId: 's1', color: '#f00', points: [{ x: 100, y: 42.5 }, { x: 160, y: 42.5 }] }],
};
const tl = buildTimeline(doc);

describe('quiz', () => {
  it("answers with where the player ends each step, starting from the last step's end", () => {
    expect(quizStart(tl, 0, 'a')).toEqual({ x: 100, y: 42.5 });
    expect(quizAnswer(tl, 0, 'a')).toEqual({ x: 160, y: 42.5 });
    expect(quizStart(tl, 1, 'a')).toEqual({ x: 160, y: 42.5 });
    // standing still is a valid answer
    expect(quizAnswer(tl, 1, 'a')).toEqual({ x: 160, y: 42.5 });
    expect(quizAnswer(tl, 0, 'b')).toEqual({ x: 120, y: 10 });
  });

  it('grades by distance from the right spot', () => {
    const at = { x: 160, y: 42.5 };
    expect(gradeGuess({ x: 166, y: 46 }, at).grade).toBe('spot');
    expect(gradeGuess({ x: 175, y: 50 }, at).grade).toBe('close');
    expect(gradeGuess({ x: 120, y: 42.5 }, at)).toEqual({ grade: 'miss', feet: 40 });
  });
});
