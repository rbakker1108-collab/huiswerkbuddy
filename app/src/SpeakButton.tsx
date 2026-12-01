import { Pressable, StyleSheet, Text } from 'react-native';

import type { Language } from './api';
import { toggleSpeak, useSpeakingId } from './speech';
import { C } from './ui';

const LABELS: Record<Language, { read: string; stop: string }> = {
  nl: { read: 'Lees voor', stop: 'Stop voorlezen' },
  en: { read: 'Read aloud', stop: 'Stop reading' },
};

type Props = { id: string; text: string; language: Language; color?: string };

/** 🔊 button that reads `text` aloud; tap again (⏹) to stop. */
export function SpeakButton({ id, text, language, color = C.primary }: Props) {
  const active = useSpeakingId() === id;
  if (!text.trim()) return null;
  return (
    <Pressable
      onPress={() => toggleSpeak(id, text, language)}
      accessibilityRole="button"
      accessibilityLabel={active ? LABELS[language].stop : LABELS[language].read}
      hitSlop={10}
      style={({ pressed }) => [
        styles.btn,
        { borderColor: color },
        active && { backgroundColor: color },
        pressed && { opacity: 0.7 },
      ]}
    >
      <Text style={styles.icon}>{active ? '⏹' : '🔊'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: { fontSize: 15 },
});
