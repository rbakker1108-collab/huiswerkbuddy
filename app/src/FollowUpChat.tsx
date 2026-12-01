import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ChatMessage, Language, Solution, SolveError, askFollowUp } from './api';
import type { t } from './i18n';
import type { SchoolLevel } from './settings';
import { SpeakButton } from './SpeakButton';
import { C, ui } from './ui';

// Keeps one question's chat (and its cost) bounded; matches the server's cap.
const MAX_QUESTIONS = 10;

type Props = {
  solution: Solution;
  language: Language;
  level: SchoolLevel | null;
  s: ReturnType<typeof t>;
  chat: ChatMessage[];
  onChatChange: (chat: ChatMessage[]) => void;
};

export function FollowUpChat({ solution, language, level, s, chat, onChatChange }: Props) {
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);

  const asked = chat.filter((m) => m.role === 'user').length;
  const limitReached = asked >= MAX_QUESTIONS;

  async function send(text: string) {
    const content = text.trim();
    if (!content || loading || limitReached) return;
    const withQuestion: ChatMessage[] = [...chat, { role: 'user', content }];
    onChatChange(withQuestion);
    setDraft('');
    setLoading(true);
    try {
      const reply = await askFollowUp(solution, withQuestion, language, level);
      onChatChange([...withQuestion, { role: 'assistant', content: reply }]);
    } catch (e) {
      // Roll back the unanswered question and give the text back to edit/retry.
      onChatChange(chat);
      setDraft(content);
      const code = e instanceof SolveError ? e.code : 'unknown';
      Alert.alert('HuiswerkBuddy', s.errors[code] ?? s.errors.unknown);
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={ui.card}>
      <Text style={ui.cardTitle}>💬 {s.chatTitle}</Text>

      {chat.map((m, i) => (
        <View
          key={i}
          style={[styles.bubble, m.role === 'user' ? styles.userBubble : styles.buddyBubble]}
        >
          <View style={styles.whoRow}>
            <Text style={styles.who}>{m.role === 'user' ? s.you : s.buddy}</Text>
            {m.role === 'assistant' && (
              <SpeakButton id={`chat-${i}`} text={m.content} language={language} />
            )}
          </View>
          <Text style={[ui.body, m.role === 'user' && { color: '#fff' }]}>{m.content}</Text>
        </View>
      ))}

      {loading && (
        <View style={[styles.bubble, styles.buddyBubble, styles.typing]}>
          <ActivityIndicator color={C.primary} />
          <Text style={{ color: C.muted }}>{s.thinking}</Text>
        </View>
      )}

      {limitReached ? (
        <Text style={styles.limit}>{s.chatLimit}</Text>
      ) : (
        <>
          {!loading && (
            <View style={styles.chips}>
              {s.quick.map((q) => (
                <Pressable
                  key={q}
                  onPress={() => send(q)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.chip, pressed && { opacity: 0.7 }]}
                >
                  <Text style={styles.chipText}>{q}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <View style={styles.inputRow}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder={s.chatPlaceholder}
              placeholderTextColor={C.muted}
              style={styles.input}
              maxLength={1000}
              multiline
              editable={!loading}
            />
            <Pressable
              onPress={() => send(draft)}
              disabled={loading || !draft.trim()}
              accessibilityRole="button"
              accessibilityLabel={s.send}
              style={[styles.sendBtn, (loading || !draft.trim()) && { opacity: 0.4 }]}
            >
              <Text style={styles.sendText}>➤</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: { borderRadius: 14, padding: 12, gap: 2, maxWidth: '92%' },
  userBubble: { backgroundColor: C.primary, alignSelf: 'flex-end' },
  buddyBubble: { backgroundColor: C.primarySoft, alignSelf: 'flex-start' },
  whoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  who: { fontSize: 12, fontWeight: '800', color: C.muted },
  typing: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1.5,
    borderColor: C.primary,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipText: { color: C.primary, fontWeight: '700', fontSize: 14 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: {
    flex: 1,
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: C.text,
    maxHeight: 120,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  limit: { color: C.muted, fontSize: 14, lineHeight: 20 },
});
