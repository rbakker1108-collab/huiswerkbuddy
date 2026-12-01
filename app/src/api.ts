import { fetch as streamingFetch } from 'expo/fetch';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type { SchoolLevel } from './settings';

export type Language = 'nl' | 'en';

export type Solution = {
  readable: boolean;
  subject: string;
  question: string;
  /** Optional: history items saved before hints existed don't have one. */
  hint?: string;
  answer: string;
  explanation: string;
  steps: string[];
  tip: string;
};

export type Verdict = 'correct' | 'partly_correct' | 'incorrect' | 'no_answer_found';

export type Feedback = {
  /** Missing while the feedback is still streaming in. */
  verdict?: Verdict;
  summary: string;
  whatWentWell: string;
  mistakes: { where: string; what: string }[];
  nextStep: string;
};

export type ChatMessage = { role: 'user' | 'assistant'; content: string };

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';
const APP_TOKEN = process.env.EXPO_PUBLIC_APP_TOKEN ?? '';

// Claude reads images best at up to ~1568px on the long side; larger only costs
// upload time and tokens.
const MAX_SIDE = 1568;

export async function prepareImage(uri: string, width: number, height: number): Promise<string> {
  const ctx = ImageManipulator.manipulate(uri);
  const longest = Math.max(width, height);
  if (longest > MAX_SIDE) {
    ctx.resize(width >= height ? { width: MAX_SIDE } : { height: MAX_SIDE });
  }
  const image = await ctx.renderAsync();
  const result = await image.saveAsync({
    format: SaveFormat.JPEG,
    compress: 0.85,
    base64: true,
  });
  if (!result.base64) throw new Error('no_base64');
  return result.base64;
}

export class SolveError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

// ---------------------------------------------------------------------------
// Turning (partial) server JSON into app types. While an answer streams in,
// fields are missing or half-written, so every field gets a safe default.
// ---------------------------------------------------------------------------

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strList = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

function toSolution(r: any): Solution {
  return {
    readable: r.readable !== false,
    subject: str(r.subject),
    question: str(r.question),
    hint: typeof r.hint === 'string' ? r.hint : undefined,
    answer: str(r.answer),
    explanation: str(r.explanation),
    steps: strList(r.steps),
    tip: str(r.tip),
  };
}

function toFeedback(r: any): Feedback {
  return {
    verdict: r.verdict,
    summary: str(r.summary),
    whatWentWell: str(r.whatWentWell),
    mistakes: Array.isArray(r.mistakes)
      ? r.mistakes
          .filter((m: unknown) => m && typeof m === 'object')
          .map((m: any) => ({ where: str(m.where), what: str(m.what) }))
      : [],
    nextStep: str(r.nextStep),
  };
}

function toCheck(r: any): { solution: Solution; feedback: Feedback } {
  const solution = toSolution(r);
  // For an unreadable photo, the advice on retaking it is in the summary.
  if (!solution.readable) solution.explanation = str(r.summary);
  return { solution, feedback: toFeedback(r) };
}

function contextOf(s: Solution) {
  const { subject, question, answer, explanation, steps, tip } = s;
  return { subject, question, answer, explanation, steps, tip };
}

// ---------------------------------------------------------------------------
// Endpoints. Each takes an optional callback that receives the answer so far.
// ---------------------------------------------------------------------------

export async function solveQuestion(
  imageBase64: string,
  language: Language,
  level: SchoolLevel | null,
  note: string | undefined,
  onPartial?: (s: Solution) => void,
  signal?: AbortSignal,
): Promise<Solution> {
  const done = await streamPost(
    '/api/solve',
    {
      imageBase64,
      mediaType: 'image/jpeg',
      language,
      level: level ?? undefined,
      note: note?.trim() || undefined,
    },
    (e) => e.type === 'partial' && onPartial?.(toSolution(e.data)),
    signal,
  );
  return toSolution(done);
}

/** Checks a photo of the question plus the student's own work. */
export async function checkPhoto(
  imageBase64: string,
  language: Language,
  level: SchoolLevel | null,
  note: string | undefined,
  onPartial?: (r: { solution: Solution; feedback: Feedback }) => void,
  signal?: AbortSignal,
): Promise<{ solution: Solution; feedback: Feedback }> {
  const done = await streamPost(
    '/api/check',
    {
      mode: 'photo',
      imageBase64,
      mediaType: 'image/jpeg',
      language,
      level: level ?? undefined,
      note: note?.trim() || undefined,
    },
    (e) => e.type === 'partial' && onPartial?.(toCheck(e.data)),
    signal,
  );
  return toCheck(done);
}

/** Checks an answer the student typed for a question the app already solved. */
export async function checkTyped(
  solution: Solution,
  studentAnswer: string,
  language: Language,
  level: SchoolLevel | null,
  onPartial?: (f: Feedback) => void,
  signal?: AbortSignal,
): Promise<Feedback> {
  const done = await streamPost(
    '/api/check',
    {
      mode: 'typed',
      language,
      level: level ?? undefined,
      context: contextOf(solution),
      studentAnswer: studentAnswer.trim(),
    },
    (e) => e.type === 'partial' && onPartial?.(toFeedback(e.data)),
    signal,
  );
  return toFeedback(done);
}

/** Follow-up chat; `onText` receives the reply written so far. */
export async function askFollowUp(
  solution: Solution,
  messages: ChatMessage[],
  language: Language,
  level: SchoolLevel | null,
  onText?: (soFar: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  let soFar = '';
  const done = await streamPost(
    '/api/followup',
    { language, level: level ?? undefined, context: contextOf(solution), messages },
    (e) => {
      if (e.type === 'delta') soFar += e.text;
      else if (e.type === 'reset')
        soFar = ''; // a fallback model started over
      else return;
      onText?.(soFar);
    },
    signal,
  );
  return str(done.reply);
}

// ---------------------------------------------------------------------------
// Transport: the server answers with one JSON event per line (see server.ts).
// React Native's built-in fetch can't read a response while it downloads;
// expo/fetch can.
// ---------------------------------------------------------------------------

type StreamEvent =
  | { type: 'status'; status: string }
  | { type: 'partial'; data: unknown }
  | { type: 'delta'; text: string }
  | { type: 'reset' };

async function streamPost(
  path: string,
  payload: unknown,
  onEvent: (e: StreamEvent) => void,
  signal?: AbortSignal,
): Promise<any> {
  let res: Awaited<ReturnType<typeof streamingFetch>>;
  try {
    res = await streamingFetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(APP_TOKEN ? { 'x-app-token': APP_TOKEN } : {}),
      },
      body: JSON.stringify(payload),
      signal,
    });
  } catch {
    throw new SolveError(signal?.aborted ? 'aborted' : 'network');
  }
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => ({}));
    throw new SolveError(body.error ?? 'unknown');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline: number;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        const event = JSON.parse(line);
        if (event.type === 'error') throw new SolveError(event.error);
        if (event.type === 'done') return event.data;
        onEvent(event);
      }
    }
  } catch (e) {
    if (e instanceof SolveError) throw e;
    throw new SolveError(signal?.aborted ? 'aborted' : 'network');
  }
  // The connection closed before the answer was complete.
  throw new SolveError(signal?.aborted ? 'aborted' : 'network');
}
