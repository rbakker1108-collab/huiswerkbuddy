import type { Language } from './api';

const strings = {
  nl: {
    tagline: 'Maak een foto van je vraag en leer hoe je hem oplost.',
    takePhoto: 'Maak een foto',
    pickPhoto: 'Kies uit galerij',
    notePlaceholder: 'Extra uitleg (optioneel), bijv. "alleen vraag 3"',
    solve: 'Los op',
    retake: 'Andere foto',
    thinking: 'Even nadenken…',
    question: 'De vraag',
    answer: 'Antwoord',
    why: 'Waarom?',
    steps: 'Stap voor stap',
    tip: 'Onthoud',
    newQuestion: 'Nieuwe vraag',
    unreadable: 'Ik kan de vraag niet goed lezen',
    cameraDenied: 'Geef HuiswerkBuddy toegang tot je camera in de instellingen.',
    errors: {
      network: 'Geen verbinding met de server. Check je internet.',
      busy: 'Het is even druk. Probeer het over een minuutje opnieuw.',
      refused: 'Deze vraag kan ik helaas niet beantwoorden.',
      bad_image: 'De foto kon niet worden gelezen. Probeer een andere foto.',
      unknown: 'Er ging iets mis. Probeer het opnieuw.',
    } as Record<string, string>,
  },
  en: {
    tagline: 'Snap a photo of your question and learn how to solve it.',
    takePhoto: 'Take a photo',
    pickPhoto: 'Choose from gallery',
    notePlaceholder: 'Extra note (optional), e.g. "only question 3"',
    solve: 'Solve',
    retake: 'Different photo',
    thinking: 'Thinking…',
    question: 'The question',
    answer: 'Answer',
    why: 'Why?',
    steps: 'Step by step',
    tip: 'Remember',
    newQuestion: 'New question',
    unreadable: "I can't read the question clearly",
    cameraDenied: 'Allow HuiswerkBuddy to use your camera in Settings.',
    errors: {
      network: "Can't reach the server. Check your internet connection.",
      busy: "It's busy right now. Try again in a minute.",
      refused: "Sorry, I can't answer this question.",
      bad_image: "The photo couldn't be read. Try another photo.",
      unknown: 'Something went wrong. Please try again.',
    } as Record<string, string>,
  },
};

export function t(lang: Language) {
  return strings[lang];
}
