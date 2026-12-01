import express from "express";
import type { Response } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";

// Reads ANTHROPIC_API_KEY from the environment. The key stays on the server,
// never inside the mobile app.
const client = new Anthropic();

const MODEL = "claude-opus-5-5";
const PORT = Number(process.env.PORT ?? 3000);
// Optional shared secret so random people can't use your API key via this server.
const APP_TOKEN = process.env.APP_TOKEN ?? "";

const LANG_NAMES: Record<string, string> = { nl: "Dutch", en: "English" };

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

// ---------------------------------------------------------------------------
// /api/solve: photo in, structured solution out
// ---------------------------------------------------------------------------

const Solution = z.object({
  readable: z
    .boolean()
    .describe("false if the photo is too blurry/dark or contains no question"),
  subject: z
    .string()
    .describe("School subject, e.g. Wiskunde, Biologie, Engels, Nederlands"),
  question: z.string().describe("The question transcribed from the photo"),
  hint: z
    .string()
    .describe(
      "A nudge that helps the student take the first step on their own. Must NOT reveal the answer or any intermediate result.",
    ),
  answer: z.string().describe("The final answer, short and clear"),
  explanation: z
    .string()
    .describe("Why this is the answer, written for a student"),
  steps: z
    .array(z.string())
    .describe("Step-by-step working; empty if not applicable"),
  tip: z
    .string()
    .describe("One short tip or rule to remember for similar questions"),
});
export type Solution = z.infer<typeof Solution>;

const TUTOR_PERSONA = `You are HuiswerkBuddy, a friendly, patient tutor for school students (roughly ages 8-20) in the Dutch school system.
Questions can be about any subject: mathematics, physics, chemistry, biology, geography, history, grammar, spelling, or a foreign-language exercise.
Use plain language that fits a student, and short sentences.
Formatting: plain text only, no Markdown or LaTeX. Write math the way a student writes it on paper (e.g. x^2, 3/4, sqrt(16), ×, ÷).
When the exercise is in a foreign language, keep the words being practised in that language, but write your explanation in the student's language.
Match the student's school level, which is given with each request: use the methods, terms and notation taught at that level, and make steps smaller and words simpler for younger students. Don't use a method the student hasn't learned yet when one at their level works (for example, no algebra with x for a groep 6 student when a bar model or reasoning works). Expect the level to be approximate: if the question is clearly above or below it, still help, at the level the question needs.`;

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

const SolveRequest = z.object({
  imageBase64: z.string().min(100),
  mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  language: z.enum(["nl", "en"]).default("nl"),
  level: SchoolLevel.optional(),
  note: z.string().max(500).optional(),
});

// ---------------------------------------------------------------------------
// /api/followup: chat about a question that was already solved
// ---------------------------------------------------------------------------

const FOLLOWUP_PROMPT = `${TUTOR_PERSONA}

You already solved a homework question for this student; the question and your explanation are given below. The student now asks follow-up questions about it.
- Answer only what they ask, in at most about 120 words. Use short numbered steps if that helps.
- If they say they don't understand, explain it differently: a simpler approach, an everyday example or analogy, smaller steps.
- If they ask for an example, make up a new, similar one and work through it.
- Stay on schoolwork. If the student goes off-topic, kindly steer back to the homework.`;

const ChatMessage = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(2000),
});

const FollowUpRequest = z.object({
  language: z.enum(["nl", "en"]).default("nl"),
  level: SchoolLevel.optional(),
  context: z.object({
    subject: z.string().max(200),
    question: z.string().max(4000),
    answer: z.string().max(4000),
    explanation: z.string().max(8000),
    steps: z.array(z.string().max(2000)).max(30),
    tip: z.string().max(2000),
  }),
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

app.post("/api/solve", async (req, res) => {
  const parsed = SolveRequest.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_request" });
    return;
  }
  const { imageBase64, mediaType, language, level, note } = parsed.data;

  const userText =
    `${describeLevel(level)}\nWrite everything for the student in ${LANG_NAMES[language]}.` +
    (note ? `\nThe student adds this note: "${note}"` : "");

  try {
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      // Opus 5.5 defaults to "medium"; set explicitly so behaviour is stable.
      output_config: {
        effort: "medium",
        format: betaZodOutputFormat(Solution),
      },
      // If a safety classifier declines, retry on Anthropic's recommended model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SOLVE_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: { type: "base64", media_type: mediaType, data: imageBase64 },
            },
            { type: "text", text: userText },
          ],
        },
      ],
    });

    if (response.stop_reason === "refusal") {
      res.status(422).json({ error: "refused" });
      return;
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      res.status(502).json({ error: "incomplete_answer" });
      return;
    }

    res.json(response.parsed_output satisfies Solution);
  } catch (error) {
    sendApiError(res, error);
  }
});

app.post("/api/followup", async (req, res) => {
  const parsed = FollowUpRequest.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_request" });
    return;
  }
  const { language, level, context, messages } = parsed.data;

  const steps = context.steps.length
    ? context.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")
    : "(none)";
  const contextText = `${describeLevel(level)}
Reply in ${LANG_NAMES[language]}.

<homework subject="${context.subject}">
<question>${context.question}</question>
<your_answer>${context.answer}</your_answer>
<your_explanation>${context.explanation}</your_explanation>
<your_steps>
${steps}
</your_steps>
<your_tip>${context.tip}</your_tip>
</homework>`;

  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: FOLLOWUP_PROMPT,
      // The context goes in its own user turn ahead of the chat; consecutive
      // user turns are merged by the API.
      messages: [{ role: "user", content: contextText }, ...messages],
    });

    if (response.stop_reason === "refusal") {
      res.status(422).json({ error: "refused" });
      return;
    }
    const reply = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    if (!reply) {
      res.status(502).json({ error: "incomplete_answer" });
      return;
    }
    res.json({ reply });
  } catch (error) {
    sendApiError(res, error);
  }
});

function sendApiError(res: Response, error: unknown) {
  if (error instanceof Anthropic.RateLimitError) {
    res.status(429).json({ error: "busy" });
  } else if (error instanceof Anthropic.BadRequestError) {
    console.error("Bad request:", error.message);
    res.status(400).json({ error: "bad_image" });
  } else if (error instanceof Anthropic.APIError) {
    console.error(`API error ${error.status}:`, error.message);
    res.status(502).json({ error: "upstream" });
  } else {
    console.error(error);
    res.status(500).json({ error: "internal" });
  }
}

app.listen(PORT, () => {
  console.log(`HuiswerkBuddy server listening on http://localhost:${PORT}`);
});
