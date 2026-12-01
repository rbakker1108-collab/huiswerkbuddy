import { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, View } from 'react-native';

import { Feedback, Language, Solution, SolveError, checkTyped } from './api';
import type { t } from './i18n';
import type { SchoolLevel } from './settings';
import { C, SecondaryButton, ui } from './ui';

// Each check is a model call; after this many the student is nudged to the solution.
const MAX_CHECKS = 5;

type Props = {
  solution: Solution;
  language: Language;
  level: SchoolLevel | null;
  s: ReturnType<typeof t>;
  hasFeedback: boolean;
  onFeedback: (f: Feedback) => void;
};

/** "Type your answer" box on the hint screen. */
export function TypedCheck({ solution, language, level, s, hasFeedback, onFeedback }: Props) {
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [checks, setChecks] = useState(0);

  async function submit() {
    if (!answer.trim() || loading) return;
    setLoading(true);
    try {
      onFeedback(await checkTyped(solution, answer, language, level));
      setChecks((n) => n + 1);
    } catch (e) {
      const code = e instanceof SolveError ? e.code : 'unknown';
      Alert.alert('HuiswerkBuddy', s.errors[code] ?? s.errors.unknown);
    } finally {
      setLoading(false);
    }
  }

  if (checks >= MAX_CHECKS) return <Text style={styles.limit}>{s.checkLimit}</Text>;

  return (
    <View style={ui.card}>
      <Text style={ui.cardTitle}>✍️ {s.yourAnswer}</Text>
      <TextInput
        value={answer}
        onChangeText={setAnswer}
        placeholder={s.typedPlaceholder}
        placeholderTextColor={C.muted}
        style={styles.input}
        maxLength={2000}
        multiline
        editable={!loading}
      />
      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={C.primary} />
          <Text style={{ color: C.muted }}>{s.checking}</Text>
        </View>
      ) : (
        <SecondaryButton
          label={hasFeedback ? `🔁  ${s.tryAgain}` : `✅  ${s.check}`}
          onPress={submit}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    padding: 12,
    fontSize: 16,
    color: C.text,
    minHeight: 52,
    maxHeight: 160,
  },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  limit: { color: C.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
});
