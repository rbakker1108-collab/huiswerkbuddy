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

export async function solveQuestion(
  imageBase64: string,
  language: Language,
  level: SchoolLevel | null,
  note?: string,
): Promise<Solution> {
  const body = await post('/api/solve', {
    imageBase64,
    mediaType: 'image/jpeg',
    language,
    level: level ?? undefined,
    note: note?.trim() || undefined,
  });
  return body as Solution;
}

export type Verdict = 'correct' | 'partly_correct' | 'incorrect' | 'no_answer_found';

export type Feedback = {
  verdict: Verdict;
  summary: string;
  whatWentWell: string;
  mistakes: { where: string; what: string }[];
  nextStep: string;
};

/** Checks a photo of the question plus the student's own work. */
export async function checkPhoto(
  imageBase64: string,
  language: Language,
  level: SchoolLevel | null,
  note?: string,
): Promise<{ solution: Solution; feedback: Feedback }> {
  const r = await post('/api/check', {
    mode: 'photo',
    imageBase64,
    mediaType: 'image/jpeg',
    language,
    level: level ?? undefined,
    note: note?.trim() || undefined,
  });
  return {
    solution: {
      readable: r.readable,
      subject: r.subject,
      question: r.question,
      answer: r.answer,
      // For an unreadable photo, the advice on retaking it is in the summary.
      explanation: r.readable ? r.explanation : r.summary,
      steps: r.steps ?? [],
      tip: r.tip,
    },
    feedback: {
      verdict: r.verdict,
      summary: r.summary,
      whatWentWell: r.whatWentWell,
      mistakes: r.mistakes ?? [],
      nextStep: r.nextStep,
    },
  };
}

/** Checks an answer the student typed for a question the app already solved. */
export async function checkTyped(
  solution: Solution,
  studentAnswer: string,
  language: Language,
  level: SchoolLevel | null,
): Promise<Feedback> {
  const { subject, question, answer, explanation, steps, tip } = solution;
  return post('/api/check', {
    mode: 'typed',
    language,
    level: level ?? undefined,
    context: { subject, question, answer, explanation, steps, tip },
    studentAnswer: studentAnswer.trim(),
  });
}

export type ChatMessage = { role: 'user' | 'assistant'; content: string };

export async function askFollowUp(
  solution: Solution,
  messages: ChatMessage[],
  language: Language,
  level: SchoolLevel | null,
): Promise<string> {
  const { subject, question, answer, explanation, steps, tip } = solution;
  const body = await post('/api/followup', {
    language,
    level: level ?? undefined,
    context: { subject, question, answer, explanation, steps, tip },
    messages,
  });
  return body.reply as string;
}

async function post(path: string, payload: unknown) {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(APP_TOKEN ? { 'x-app-token': APP_TOKEN } : {}),
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new SolveError('network');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new SolveError(body.error ?? 'unknown');
  return body;
}
