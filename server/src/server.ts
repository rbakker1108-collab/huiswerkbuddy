import express from "express";
import type { Response } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { partialParse } from "@anthropic-ai/sdk/_vendor/partial-json-parser/parser";

// Reads ANTHROPIC_API_KEY from the environment. The key stays on the server,
// never inside the mobile app.
const client = new Anthropic();

const MODEL = "claude-opus-5-5";
const PORT = Number(process.env.PORT ?? 3000);
// Optional shared secret so random people can't use your API key via this server.
const APP_TOKEN = process.env.APP_TOKEN ?? "";

const LANG_NAMES: Record<string, string> = { nl: "Dutch", en: "English" };
const Language = z.enum(["nl", "en"]).default("nl");

// Dutch school system. Years: basisschool uses "groep", the others "klas"/"jaar".
const LEVELS = {
  basisschool: { years: [5, 8], desc: "Dutch primary school (basisschool), groep", age: (y: number) => y + 3 },
  vmbo: { years: [1, 4], desc: "VMBO (Dutch pre-vocational secondary education), year", age: (y: number) => y + 11 },
  havo: { years: [1, 5], desc: "HAVO (Dutch senior general secondary education), year", age: (y: number) => y + 11 },
  vwo: { years: [1, 6], desc: "VWO (Dutch pre-university secondary education), year", age: (y: number) => y + 11 },
  mbo: { years: [1, 4], desc: "MBO (Dutch secondary vocational education), year", age: (y: number) => y + 15 },
} as const;

const SchoolLevel = z
  .object({
    type: z.enum(["basisschool", "vmbo", "havo", "vwo", "mbo"]),
    year: z.number().int(),
  })
  .refine((l) => l.year >= LEVELS[l.type].years[0] && l.year <= LEVELS[l.type].years[1], {
    message: "year out of range for this school type",
  });
type SchoolLevel = z.infer<typeof SchoolLevel>;

function describeLevel(level?: SchoolLevel): string {
  if (!level) return "The student's school level is unknown; aim for a typical secondary-school student.";
  const l = LEVELS[level.type];
  const age = l.age(level.year);
  return `The student is in ${l.desc} ${level.year} (about ${age}-${age + 1} years old).`;
}

const Photo = {
  imageBase64: z.string().min(100),
  mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
};

// A question that was already solved, sent back by the app as text.
const SolutionContext = z.object({
  subject: z.string().max(200),
  question: z.string().max(4000),
  answer: z.string().max(4000),
  explanation: z.string().max(8000),
  steps: z.array(z.string().max(2000)).max(30),
  tip: z.string().max(2000),
});
type SolutionContext = z.infer<typeof SolutionContext>;

function homeworkXml(c: SolutionContext): string {
  const steps = c.steps.length ? c.steps.map((s, i) => `${i + 1}. ${s}`).join("\n") : "(none)";
  return `<homework subject="${c.subject}">
<question>${c.question}</question>
<reference_answer>${c.answer}</reference_answer>
<reference_explanation>${c.explanation}</reference_explanation>
<reference_steps>
${steps}
</reference_steps>
<tip>${c.tip}</tip>
</homework>`;
}

// ---------------------------------------------------------------------------
// Prompts and output schemas
// ---------------------------------------------------------------------------

const TUTOR_PERSONA = `You are HuiswerkBuddy, a friendly, patient tutor for school students (roughly ages 8-20) in the Dutch school system.
Questions can be about any subject: mathematics, physics, chemistry, biology, geography, history, grammar, spelling, or a foreign-language exercise.
Use plain language that fits a student, and short sentences.
Formatting: plain text only, no Markdown or LaTeX. Write math the way a student writes it on paper (e.g. x^2, 3/4, sqrt(16), ×, ÷).
When the exercise is in a foreign language, keep the words being practised in that language, but write your explanation in the student's language.
Match the student's school level, which is given with each request: use the methods, terms and notation taught at that level, and make steps smaller and words simpler for younger students. Don't use a method the student hasn't learned yet when one at their level works (for example, no algebra with x for a groep 6 student when a bar model or reasoning works). Expect the level to be approximate: if the question is clearly above or below it, still help, at the level the question needs.`;

const Transcription = {
  readable: z
    .boolean()
    .describe("false if the photo is too blurry/dark or contains no question"),
  subject: z
    .string()
    .describe("School subject, e.g. Wiskunde, Biologie, Engels, Nederlands"),
  question: z.string().describe("The question transcribed from the photo"),
};

const Worked = {
  answer: z.string().describe("The final correct answer, short and clear"),
  explanation: z
    .string()
    .describe("Why this is the answer, written for a student"),
  steps: z
    .array(z.string())
    .describe("Step-by-step working; empty if not applicable"),
  tip: z
    .string()
    .describe("One short tip or rule to remember for similar questions"),
};

const Solution = z.object({
  ...Transcription,
  hint: z
    .string()
    .describe(
      "A nudge that helps the student take the first step on their own. Must NOT reveal the answer or any intermediate result.",
    ),
  ...Worked,
});

const SOLVE_PROMPT = `${TUTOR_PERSONA}

The student sends a photo of a homework question. Your job:
1. Read the question in the photo carefully and transcribe it.
2. Write a hint. The student sees the hint BEFORE the answer and tries it themselves first, so the hint points at the method or the first step but never gives away the answer.
3. Give the correct answer.
4. Explain WHY it is the answer, so the student learns the method and can solve similar questions alone.
5. For calculations, show each step. For grammar or language exercises, name the rule that applies. For factual questions, give the underlying concept.
6. End with one short tip to remember.

If there are several questions in the photo, answer all of them, labelling each one (a, b, c... or 1, 2, 3...) in the hint, answer, explanation and steps.
If the photo is unreadable or contains no question, set readable to false and use the explanation field to tell the student kindly how to take a better photo.`;

const Feedback = {
  verdict: z
    .enum(["correct", "partly_correct", "incorrect", "no_answer_found"])
    .describe(
      "partly_correct: right method or some parts right, but with a mistake. no_answer_found: there is no student answer to check.",
    ),
  summary: z
    .string()
    .describe("One short, encouraging sentence that sums up the result"),
  whatWentWell: z
    .string()
    .describe("What the student did right, specifically. Empty if nothing."),
  mistakes: z
    .array(
      z.object({
        where: z
          .string()
          .describe("Where the mistake is, e.g. 'stap 2', 'vraag b' or the word"),
        what: z.string().describe("What is wrong and why, explained kindly"),
      }),
    )
    .describe("Each mistake, in order; empty if the answer is correct"),
  nextStep: z
    .string()
    .describe(
      "A hint so the student can fix it themselves. Must NOT give the correct answer. Empty if correct.",
    ),
};

const TypedFeedback = z.object(Feedback);
// Feedback before the worked solution, so it streams to the student first.
const PhotoCheck = z.object({ ...Transcription, ...Feedback, ...Worked });

const CHECK_PROMPT = `${TUTOR_PERSONA}

The student has tried a homework question themselves and wants you to check their answer. Your job:
1. Work out the correct solution yourself first, carefully, before judging.
2. Compare the student's work with it and decide: correct, partly_correct, incorrect, or no_answer_found.
3. Point out exactly where each mistake is (which step, line, word or sub-question) and why it is wrong. Don't just say "wrong".
4. Say specifically what went well. Be encouraging and honest: don't call a wrong answer right to be nice.
5. Give a next step: a hint to fix the mistake on their own, without revealing the correct answer.

Judge fairly:
- An equivalent answer is correct (0.5 and 1/2, x = 4 and 4, a different but valid method, a correct answer in other words).
- If the working is missing, judge the final answer; mention that writing down steps helps.
- For language and spelling exercises, spelling and grammar count.
- If something is unreadable, say which part instead of guessing.
If there are several questions, check all of them and label each one (a, b, c... or 1, 2, 3...).`;

const CHECK_PHOTO_EXTRA = `
The photo shows the question and the student's own handwritten or typed answer.
Transcribe the question (not the student's answer) into the question field, and give the full correct solution in answer, explanation, steps and tip: the student sees it only after reading your feedback.
If the photo is unreadable or contains no question, set readable to false and use the summary field to tell the student kindly how to take a better photo.
If you can see the question but no answer from the student, use no_answer_found.`;

const FOLLOWUP_PROMPT = `${TUTOR_PERSONA}

You already helped this student with a homework question; the question and the worked solution are given below. The student now asks follow-up questions about it.
- Answer only what they ask, in at most about 120 words. Use short numbered steps if that helps.
- If they say they don't understand, explain it differently: a simpler approach, an everyday example or analogy, smaller steps.
- If they ask for an example, make up a new, similar one and work through it.
- Stay on schoolwork. If the student goes off-topic, kindly steer back to the homework.`;

// ---------------------------------------------------------------------------
// Request schemas
// ---------------------------------------------------------------------------

const SolveRequest = z.object({
  ...Photo,
  language: Language,
  level: SchoolLevel.optional(),
  note: z.string().max(500).optional(),
});

const CheckRequest = z.discriminatedUnion("mode", [
  // Photo of the question plus the student's own work.
  z.object({
    mode: z.literal("photo"),
    ...Photo,
    language: Language,
    level: SchoolLevel.optional(),
    note: z.string().max(500).optional(),
  }),
  // Typed answer to a question the app already solved (on the hint screen).
  z.object({
    mode: z.literal("typed"),
    language: Language,
    level: SchoolLevel.optional(),
    context: SolutionContext,
    studentAnswer: z.string().min(1).max(2000),
  }),
]);

const ChatMessage = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(2000),
});

const FollowUpRequest = z.object({
  language: Language,
  level: SchoolLevel.optional(),
  context: SolutionContext,
  // Alternating turns, starting and ending with the student.
  messages: z
    .array(ChatMessage)
    .min(1)
    .max(21)
    .refine(
      (m) => m.every((msg, i) => msg.role === (i % 2 === 0 ? "user" : "assistant")),
      "messages must alternate user/assistant",
    )
    .refine((m) => m[m.length - 1].role === "user", "last message must be from the user"),
});

// ---------------------------------------------------------------------------
// Claude calls, streamed to the app
//
// Every endpoint answers with newline-delimited JSON (one event per line):
//   {"type":"status","status":"thinking"|"writing"}
//   {"type":"partial","data":{...}}   structured answers: the object so far
//   {"type":"delta","text":"..."}     follow-up chat: the next piece of text
//   {"type":"reset"}                  a fallback model restarted the answer
//   {"type":"done","data":{...}}      the complete, validated answer
//   {"type":"error","error":"busy"}   something went wrong mid-stream
// Requests that fail validation still get a plain JSON 4xx response.
// ---------------------------------------------------------------------------

const COMMON = {
  model: MODEL,
  max_tokens: 16000,
  // If a safety classifier declines, retry on Anthropic's recommended model.
  betas: ["server-side-fallback-2026-07-01"] as Anthropic.Beta.AnthropicBeta[],
  fallbacks: "default" as const,
};

// How often to send a partial snapshot of a structured answer.
const PARTIAL_INTERVAL_MS = 80;

function imageBlock(p: { imageBase64: string; mediaType: z.infer<typeof Photo.mediaType> }) {
  return {
    type: "image" as const,
    source: { type: "base64" as const, media_type: p.mediaType, data: p.imageBase64 },
  };
}

type Event =
  | { type: "status"; status: "thinking" | "writing" }
  | { type: "partial"; data: unknown }
  | { type: "delta"; text: string }
  | { type: "reset" }
  | { type: "done"; data: unknown }
  | { type: "error"; error: string };

function startEvents(res: Response) {
  res.status(200);
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("X-Accel-Buffering", "no"); // stop proxies such as nginx from buffering
  res.flushHeaders();
  return (event: Event) => {
    if (!res.writableEnded) res.write(JSON.stringify(event) + "\n");
  };
}

/** Text the model wrote after the last fallback switch (a declined model's partial output is dropped). */
function finalText(content: Anthropic.Beta.BetaContentBlock[]): string {
  const lastFallback = content.map((b) => b.type).lastIndexOf("fallback");
  return content
    .slice(lastFallback + 1)
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
}

/**
 * Streams one Claude call to the app. `onText` receives each text delta;
 * `finish` turns the final text into the "done" payload (or null if invalid).
 */
async function streamClaude(
  res: Response,
  params: Anthropic.Beta.Messages.MessageCreateParamsNonStreaming,
  onText: (text: string, send: (e: Event) => void) => void,
  onReset: () => void,
  finish: (text: string) => unknown | null,
) {
  const send = startEvents(res);
  const stream = client.beta.messages.stream(params);
  // Stop paying for tokens nobody will see when the student leaves the screen.
  res.on("close", () => {
    if (!res.writableFinished) stream.abort();
  });

  stream.on("streamEvent", (event) => {
    if (event.type === "content_block_start") {
      const type = event.content_block.type;
      if (type === "thinking" || type === "redacted_thinking") {
        send({ type: "status", status: "thinking" });
      } else if (type === "fallback") {
        onReset();
        send({ type: "reset" });
      } else if (type === "text") {
        send({ type: "status", status: "writing" });
      }
    } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
      onText(event.delta.text, send);
    }
  });

  try {
    const message = await stream.finalMessage();
    if (message.stop_reason === "refusal") {
      send({ type: "error", error: "refused" });
    } else if (message.stop_reason === "max_tokens") {
      send({ type: "error", error: "incomplete_answer" });
    } else {
      const data = finish(finalText(message.content));
      send(data ? { type: "done", data } : { type: "error", error: "incomplete_answer" });
    }
  } catch (error) {
    if (!res.writableEnded && !stream.aborted) send({ type: "error", error: errorInfo(error).code });
  } finally {
    res.end();
  }
}

/**
 * The zod schema as a plain JSON-schema output format. We leave out the SDK's
 * auto-parse step: it throws on any mismatch (for example the partial output
 * of a declined request), and we validate the final text ourselves.
 */
function jsonFormat(schema: z.ZodType): Anthropic.Beta.BetaJSONOutputFormat {
  const { parse: _autoParse, ...format } = betaZodOutputFormat(schema);
  return format;
}

/** Structured answer: sends partial snapshots of the JSON object as it is written. */
async function streamStructured<S extends z.ZodType>(
  res: Response,
  schema: S,
  system: string,
  content: Anthropic.Beta.BetaContentBlockParam[],
) {
  let buffer = "";
  let timer: NodeJS.Timeout | null = null;
  let sendLater: ((e: Event) => void) | null = null;

  const flush = () => {
    timer = null;
    try {
      const data = partialParse(buffer);
      if (data && typeof data === "object") sendLater?.({ type: "partial", data });
    } catch {
      // Not parseable yet; the next delta will fix that.
    }
  };

  await streamClaude(
    res,
    {
      ...COMMON,
      // Opus 5.5 defaults to "medium"; set explicitly so behaviour is stable.
      output_config: { effort: "medium", format: jsonFormat(schema) },
      system,
      messages: [{ role: "user", content }],
    },
    (text, send) => {
      buffer += text;
      sendLater = send;
      timer ??= setTimeout(flush, PARTIAL_INTERVAL_MS);
    },
    () => {
      buffer = "";
    },
    (text) => {
      if (timer) clearTimeout(timer);
      try {
        const parsed = schema.safeParse(JSON.parse(text));
        return parsed.success ? parsed.data : null;
      } catch {
        return null;
      }
    },
  );
}

function errorInfo(error: unknown): { status: number; code: string } {
  if (error instanceof Anthropic.RateLimitError) return { status: 429, code: "busy" };
  if (error instanceof Anthropic.BadRequestError) {
    console.error("Bad request:", error.message);
    return { status: 400, code: "bad_image" };
  }
  if (error instanceof Anthropic.APIError) {
    console.error(`API error ${error.status}:`, error.message);
    return { status: 502, code: "upstream" };
  }
  console.error(error);
  return { status: 500, code: "internal" };
}

function studentNote(note?: string) {
  return note ? `\nThe student adds this note: "${note}"` : "";
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

const app = express();
app.use(express.json({ limit: "12mb" }));

app.use("/api", (req, res, next) => {
  if (APP_TOKEN && req.get("x-app-token") !== APP_TOKEN) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }
  next();
});

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

// Photo in, structured solution out.
app.post("/api/solve", async (req, res) => {
  const parsed = SolveRequest.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_request" });
    return;
  }
  const { language, level, note } = parsed.data;
  await streamStructured(res, Solution, SOLVE_PROMPT, [
    imageBlock(parsed.data),
    {
      type: "text",
      text: `${describeLevel(level)}\nWrite everything for the student in ${LANG_NAMES[language]}.${studentNote(note)}`,
    },
  ]);
});

// The student's own answer in, feedback out.
app.post("/api/check", async (req, res) => {
  const parsed = CheckRequest.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_request" });
    return;
  }
  const body = parsed.data;
  const intro = `${describeLevel(body.level)}\nWrite everything for the student in ${LANG_NAMES[body.language]}.`;

  if (body.mode === "photo") {
    await streamStructured(res, PhotoCheck, CHECK_PROMPT + CHECK_PHOTO_EXTRA, [
      imageBlock(body),
      { type: "text", text: intro + studentNote(body.note) },
    ]);
    return;
  }

  await streamStructured(res, TypedFeedback, CHECK_PROMPT, [
    {
      type: "text",
      text: `${intro}

The question and a reference solution are below. The reference is usually right, but verify it yourself.
${homeworkXml(body.context)}

<student_answer>
${body.studentAnswer}
</student_answer>`,
    },
  ]);
});

// Chat about a question that was already solved or checked; streamed as text.
app.post("/api/followup", async (req, res) => {
  const parsed = FollowUpRequest.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_request" });
    return;
  }
  const { language, level, context, messages } = parsed.data;
  const contextText = `${describeLevel(level)}
Reply in ${LANG_NAMES[language]}.

${homeworkXml(context)}`;

  await streamClaude(
    res,
    {
      ...COMMON,
      output_config: { effort: "medium" },
      system: FOLLOWUP_PROMPT,
      // The context goes in its own user turn ahead of the chat; consecutive
      // user turns are merged by the API.
      messages: [{ role: "user", content: contextText }, ...messages],
    },
    (text, send) => send({ type: "delta", text }),
    () => {},
    (text) => (text.trim() ? { reply: text.trim() } : null),
  );
});

app.listen(PORT, () => {
  console.log(`HuiswerkBuddy server listening on http://localhost:${PORT}`);
});
