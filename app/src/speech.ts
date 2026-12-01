import { useSyncExternalStore } from 'react';
import * as Speech from 'expo-speech';

import type { Language } from './api';

// One thing is read aloud at a time. `speakingId` tells each speaker button
// whether it is the active one, so it can show a stop icon.

let speakingId: string | null = null;
let token = 0;
const listeners = new Set<() => void>();

function setSpeaking(id: string | null) {
  speakingId = id;
  listeners.forEach((l) => l());
}

export function useSpeakingId() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => speakingId,
  );
}

const VOICES: Record<Language, string> = { nl: 'nl-NL', en: 'en-GB' };

// Math is written "like on paper" (x^2, sqrt(16), 3/4). Turn the symbols into
// words, otherwise the voice reads "caret" or skips them.
const SPOKEN: Record<Language, [RegExp, string][]> = {
  nl: [
    [/\^2\b/g, ' kwadraat'],
    [/\^3\b/g, ' tot de derde'],
    [/\^/g, ' tot de macht '],
    [/sqrt\(/gi, 'wortel van ('],
    [/√/g, 'wortel van '],
    [/×|\*/g, ' keer '],
    [/÷/g, ' gedeeld door '],
    [/(\d)\s*\/\s*(\d)/g, '$1 gedeeld door $2'],
    [/(\d|\))\s*[-−]\s*(\d|\()/g, '$1 min $2'],
    [/\+/g, ' plus '],
    [/≈/g, ' is ongeveer '],
    [/≠/g, ' is niet gelijk aan '],
    [/≤/g, ' is kleiner dan of gelijk aan '],
    [/≥/g, ' is groter dan of gelijk aan '],
    [/</g, ' is kleiner dan '],
    [/>/g, ' is groter dan '],
    [/=/g, ' is '],
    [/%/g, ' procent'],
    [/π/g, 'pi'],
  ],
  en: [
    [/\^2\b/g, ' squared'],
    [/\^3\b/g, ' cubed'],
    [/\^/g, ' to the power of '],
    [/sqrt\(/gi, 'square root of ('],
    [/√/g, 'square root of '],
    [/×|\*/g, ' times '],
    [/÷/g, ' divided by '],
    [/(\d)\s*\/\s*(\d)/g, '$1 divided by $2'],
    [/(\d|\))\s*[-−]\s*(\d|\()/g, '$1 minus $2'],
    [/\+/g, ' plus '],
    [/≈/g, ' is approximately '],
    [/≠/g, ' is not equal to '],
    [/≤/g, ' is less than or equal to '],
    [/≥/g, ' is greater than or equal to '],
    [/</g, ' is less than '],
    [/>/g, ' is greater than '],
    [/=/g, ' equals '],
    [/%/g, ' percent'],
    [/π/g, 'pi'],
  ],
};

export function toSpokenText(text: string, lang: Language) {
  return SPOKEN[lang].reduce((t, [re, word]) => t.replace(re, word), text).replace(/\s+/g, ' ');
}

// Platforms limit one utterance's length; split long text on sentence ends.
function chunk(text: string): string[] {
  const max = Math.min(Speech.maxSpeechInputLength || 4000, 3000);
  if (text.length <= max) return [text];
  const parts: string[] = [];
  let current = '';
  for (const sentence of text.match(/[^.!?\n]+[.!?\n]*/g) ?? [text]) {
    if ((current + sentence).length > max && current) {
      parts.push(current);
      current = '';
    }
    current += sentence;
  }
  if (current) parts.push(current);
  return parts;
}

/** Reads `text` aloud, or stops if `id` is already being read. */
export function toggleSpeak(id: string, text: string, lang: Language) {
  const wasSpeaking = speakingId === id;
  stopSpeaking();
  if (wasSpeaking) return;

  const mine = ++token;
  const done = () => {
    if (token === mine) setSpeaking(null);
  };
  setSpeaking(id);
  const parts = chunk(toSpokenText(text, lang));
  parts.forEach((part, i) => {
    const last = i === parts.length - 1;
    Speech.speak(part, {
      language: VOICES[lang],
      rate: 0.95, // a touch slower than normal is easier to follow
      // iOS: let the system manage the speech session (ducks music, handles interruptions).
      useApplicationAudioSession: false,
      onDone: last ? done : undefined,
      onStopped: done,
      onError: done,
    });
  });
}

export function stopSpeaking() {
  token++;
  setSpeaking(null);
  Speech.stop();
}
