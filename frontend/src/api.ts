export type PuzzleType = 'BUILD' | 'REPAIR' | 'PROVE_OR_BREAK';
export type Verdict = 'CORRECT' | 'KNOWN_WRONG' | 'UNREVIEWED';
export type Vote = 'UP' | 'DOWN';
export type MatchDifficulty = 'EASY' | 'MEDIUM' | 'HARD' | 'MIXED';
export type MatchDuration = 3 | 5 | 10;
export const matchDifficultyLabels: Record<MatchDifficulty, string> = {
  EASY: 'Easy', MEDIUM: 'Medium', HARD: 'Hard', MIXED: 'Mixed',
};
export interface Summary {
  id: string;
  version: number;
  title: string;
  topic: string;
  difficulty: string;
  type: PuzzleType;
}
export interface Block {
  id: string;
  name: string;
  description: string;
  input: string;
  output: string;
  note: string;
  code: string;
}
export interface Choice { id: string; text: string }
export interface PuzzleExample { input: string; output: string; explanation: string }
export interface Puzzle extends Summary {
  statement: string;
  constraints?: string;
  input?: string;
  output?: string;
  examples?: PuzzleExample[];
  blocks?: Block[];
  initialPlan?: string[];
  startingFeedback?: Feedback;
  claim?: string;
  verdicts?: Choice[];
  evidence?: Choice[];
}
export interface Feedback {
  verdict: Verdict;
  message?: string;
  input?: string;
  actual?: string;
  expected?: string;
}
export interface Pair { verdict: string; evidenceId: string }
export interface Solution {
  explanation: string;
  blockIds?: string[];
  pair?: Pair;
}
export type Plan = { blockIds: string[] } | Pair;
export type Attempt = Plan & { version: number; attemptId: string };
export interface Scorecard { solved: number; solvePoints: number; firstSolves: number; missed: number; points: number }
export interface ScoringRules {
  easyPoints: number; mediumPoints: number; hardPoints: number; firstSolveBonus: number; missPenalty: number;
}
export interface Standing { score: number; solved: number }
export interface Match {
  code: string;
  phase: 'LOBBY' | 'COUNTDOWN' | 'PLAYING' | 'FINISHED' | 'CANCELLED';
  serverTime: string;
  startsAt?: string;
  endsAt?: string;
  difficulty: MatchDifficulty | null;
  durationMinutes: MatchDuration;
  puzzleCount?: number;
  ready: boolean;
  friendJoined: boolean;
  friendReady: boolean;
  opponentUsername?: string;
  position?: number;
  packSize?: number;
  puzzle?: Puzzle;
  scoringRules?: ScoringRules | null;
  liveScore?: { you: Standing; opponent: Standing } | null;
  results?: { yourScore: number; friendScore: number; outcome: 'WIN' | 'LOSS' | 'DRAW'; reviews: Review[];
    yourBreakdown?: Scorecard | null; friendBreakdown?: Scorecard | null };
}
export interface Review { id: string; version: number; title: string; solution: Solution }
export interface Entry { inviteUrl: string; participantToken: string; state: Match }

const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function api<T>(path: string, method = 'GET', body?: unknown, token?: string): Promise<T> {
  const headers = new Headers();
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  let response: Response;
  try {
    // Account cookies belong to the website origin (Vite locally, Vercel in production).
    const origin = path === '/me' || path.startsWith('/me/') ? '' : baseUrl;
    response = await fetch(`${origin}/api${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store', signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new ApiError(0, 'The server is taking longer than expected. Try again in a moment.');
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(response.status, data?.message || 'Something went wrong. Try again.');
  }
  return response.status === 204 ? undefined as T : response.json();
}

export function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(`cp-puzzles:${key}`) ?? 'null') ?? fallback; }
  catch { return fallback; }
}

export function save(key: string, value: unknown) {
  try { localStorage.setItem(`cp-puzzles:${key}`, JSON.stringify(value)); }
  catch { /* The game remains usable when browser storage is unavailable. */ }
}

export const resumeWindowMs = 3 * 60 * 1000;

export interface PlayerProfile {
  username: string;
  displayName: string;
}

export function emptyPlan(puzzle: Puzzle): Plan {
  return puzzle.type === 'PROVE_OR_BREAK'
    ? { verdict: '', evidenceId: '' }
    : { blockIds: [] };
}

export function completePlan(plan: Plan): boolean {
  return 'blockIds' in plan ? plan.blockIds.length > 0 : Boolean(plan.verdict && plan.evidenceId);
}

export function guestId() {
  const id = read('guest', '') || crypto.randomUUID();
  save('guest', id);
  return id;
}

export const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.';
