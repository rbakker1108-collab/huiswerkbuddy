# HuiswerkBuddy

Take a photo of any homework question (math, grammar, languages, biology, …) and get
the answer, a step-by-step explanation of *why*, and a tip to remember.

```
app/      Expo (React Native) app for iOS + Android
server/   Small Node/Express backend that calls Claude (claude-opus-5-5, vision)
```

The Anthropic API key lives only on the server. Never put it in the app: anything
bundled in a mobile app can be extracted.

## Run the server

```bash
cd server
npm install
cp .env.example .env        # fill in ANTHROPIC_API_KEY
npm run build
node --env-file=.env dist/server.js
```

## Run the app

```bash
cd app
npm install
cp .env.example .env        # set EXPO_PUBLIC_API_URL to http://<your-computer-LAN-IP>:3000
npx expo start
```

Scan the QR code with the Expo Go app on your phone (phone and computer on the same Wi-Fi).

## How it works

0. **School level:** in Settings (⚙️) the student picks their school type and year
   (basisschool groep 5–8, VMBO, HAVO, VWO, MBO). It's sent with every question and
   follow-up so Claude uses methods and words that fit that level. The level and the
   NL/EN language choice are saved on the device.
1. The student takes or picks a photo and can crop it to just the question.
2. The app resizes it (max 1568 px long side, JPEG) and POSTs it to `/api/solve`.
3. The server sends the image to Claude with a tutor system prompt and a structured-output
   schema: `subject`, `question`, `answer`, `explanation`, `steps[]`, `tip`, `readable`.
4. **Hint first:** the student sees the question and a hint that doesn't give the answer away,
   and taps "Toon antwoord" to reveal the answer, explanation, steps and tip.
5. **Follow-up questions:** below the answer the student can ask questions in a chat
   (or tap "Leg het simpeler uit", "Geef een ander voorbeeld", …). The app sends the
   question and explanation as text to `/api/followup`, not the photo again. Max 10
   follow-ups per question.
6. The app shows the result as cards. The UI and explanations can be in Dutch (NL) or English (EN).
7. **Read aloud:** every card (question, hint, answer, explanation, steps, tip) and every
   chat reply has a 🔊 button that reads it aloud with the phone's built-in voice
   (`expo-speech`, Dutch or English). Math symbols are spoken as words, e.g.
   "x^2" → "x kwadraat". Tap ⏹ to stop.
8. **Check my answer**, in two ways (`/api/check`):
   - *Photo:* "Controleer mijn antwoord" on the home screen. The student photographs the
     question with their own work and gets a verdict (goed / bijna goed / nog niet goed),
     what went well, where each mistake is, and a hint to fix it. The correct solution is
     only shown after tapping "Toon juiste uitwerking".
   - *Typed:* on the hint screen the student can type their answer and have it checked
     against the solution before revealing it (max 5 checks per question).
9. Every answered question is saved to the **history** (🕘 button on the home screen):
   a searchable list with a thumbnail, subject, question and answer. Tap one to see the
   full explanation, feedback and chat again, or delete it. History is stored only on the device
   (`history.json` plus thumbnails in the app's document folder), up to 100 questions.

## Streaming

All endpoints stream their answer as newline-delimited JSON (one event per line:
`status`, `partial`, `delta`, `reset`, `done`, `error`; see the comment in `server/src/server.ts`).
The app reads it with `expo/fetch`, shows the question and hint as soon as Claude has
written them, and fills in the rest live. Follow-up replies appear word by word.
Leaving the screen cancels the request, which also stops the Claude call on the server.

If you deploy the server behind a proxy, make sure it doesn't buffer responses
(the server already sends `X-Accel-Buffering: no` for nginx).

## Before publishing

- Deploy the server (Render, Fly.io, Railway, …) over HTTPS, and set `APP_TOKEN` on the server
  and `EXPO_PUBLIC_APP_TOKEN` in the app. Better still, add real user accounts and per-user rate limits.
- Build store binaries with EAS: `npx eas build`.
- Privacy: users may be minors. Check GDPR/AVG requirements and add a privacy policy.
