export type PuzzleType = 'BUILD' | 'REPAIR' | 'PROVE_OR_BREAK';
export type Verdict = 'CORRECT' | 'KNOWN_WRONG' | 'UNREVIEWED';
export type Vote = 'UP' | 'DOWN';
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
const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const headers = new Headers();
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api${path}`, {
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

export function emptyPlan(puzzle: Puzzle): Plan {
  return puzzle.type === 'PROVE_OR_BREAK'
    ? { verdict: '', evidenceId: '' }
    : { blockIds: puzzle.initialPlan ?? [] };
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
