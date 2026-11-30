import { dist } from './geometry';
import type { Timeline } from './playback';
import type { Pt } from './types';

/**
 * Quiz mode: before each step plays, the player drags their own dot to where they think they should end up,
 * then the step plays and shows how close they were.
 */

/** Within this many feet counts as spot on (about a stick-and-a-half). */
export const SPOT_ON_FT = 10;
/** Within this many feet is close: right area, not quite the spot. */
export const CLOSE_FT = 25;

export type QuizGrade = 'spot' | 'close' | 'miss';

/** Where the player is at the end of step `i`: the right answer for that step. */
export function quizAnswer(tl: Timeline, i: number, tokenId: string): Pt | null {
  const end = i + 1 < tl.startFrames.length ? tl.startFrames[i + 1] : tl.endFrame;
  return end?.pos[tokenId] ?? null;
}

/** Where the player starts step `i` (where their guess dot begins). */
export function quizStart(tl: Timeline, i: number, tokenId: string): Pt | null {
  return tl.startFrames[i]?.pos[tokenId] ?? null;
}

export function gradeGuess(guess: Pt, answer: Pt): { grade: QuizGrade; feet: number } {
  const feet = dist(guess, answer);
  return { grade: feet <= SPOT_ON_FT ? 'spot' : feet <= CLOSE_FT ? 'close' : 'miss', feet };
}

export const GRADE_TEXT: Record<QuizGrade, string> = {
  spot: 'Spot on!',
  close: 'Close — right area',
  miss: 'Not quite',
};
