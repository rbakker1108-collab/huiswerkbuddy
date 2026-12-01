import express from "express";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";

// Reads ANTHROPIC_API_KEY from the environment. The key stays on the server,
// never inside the mobile app.
const client = new Anthropic();

const PORT = Number(process.env.PORT ?? 3000);
// Optional shared secret so random people can't use your API key via this server.
const APP_TOKEN = process.env.APP_TOKEN ?? "";

const Solution = z.object({
  readable: z
    .boolean()
    .describe("false if the photo is too blurry/dark or contains no question"),
  subject: z
    .string()
    .describe("School subject, e.g. Wiskunde, Biologie, Engels, Nederlands"),
  question: z.string().describe("The question transcribed from the photo"),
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

const SYSTEM_PROMPT = `You are HuiswerkBuddy, a friendly, patient tutor for secondary-school students (roughly ages 10-18).
The student sends a photo of a homework question. It can be any subject: mathematics, physics, chemistry, biology, geography, history, grammar, spelling, or a foreign-language exercise.

Your job:
1. Read the question in the photo carefully and transcribe it.
2. Give the correct answer.
3. Explain WHY it is the answer, so the student learns the method and can solve similar questions alone. Use plain language that fits a student, and short sentences.
4. For calculations, show each step. For grammar or language exercises, name the rule that applies. For factual questions, give the underlying concept.
5. End with one short tip to remember.

Formatting: plain text only, no Markdown or LaTeX. Write math the way a student writes it on paper (e.g. x^2, 3/4, sqrt(16), ×, ÷).
If there are several questions in the photo, answer all of them, labelling each one (a, b, c... or 1, 2, 3...) in the answer, explanation and steps.
If the photo is unreadable or contains no question, set readable to false and use the explanation field to tell the student kindly how to take a better photo.
When the exercise is in a foreign language, keep the words being practised in that language, but write your explanation in the student's language given below.`;

const LANG_NAMES: Record<string, string> = { nl: "Dutch", en: "English" };

const SolveRequest = z.object({
  imageBase64: z.string().min(100),
  mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  language: z.enum(["nl", "en"]).default("nl"),
  note: z.string().max(500).optional(),
});

const app = express();
app.use(express.json({ limit: "12mb" }));

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/solve", async (req, res) => {
  if (APP_TOKEN && req.get("x-app-token") !== APP_TOKEN) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }

  const parsed = SolveRequest.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_request" });
    return;
  }
  const { imageBase64, mediaType, language, note } = parsed.data;

  const userText =
    `Write the explanation in ${LANG_NAMES[language]}.` +
    (note ? `\nThe student adds this note: "${note}"` : "");

  try {
    const response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      // Opus 5.5 defaults to "medium"; set explicitly so behaviour is stable.
      output_config: {
        effort: "medium",
        format: betaZodOutputFormat(Solution),
      },
      // If a safety classifier declines, retry on Anthropic's recommended model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM_PROMPT,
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
});

app.listen(PORT, () => {
  console.log(`HuiswerkBuddy server listening on http://localhost:${PORT}`);
});
