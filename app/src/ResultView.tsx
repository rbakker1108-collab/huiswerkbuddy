import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import type { Solution } from './api';
import type { t } from './i18n';
import { C, Card, PrimaryButton, SubjectChip, ui } from './ui';

type Props = {
  solution: Solution;
  s: ReturnType<typeof t>;
  photoUri?: string;
  note?: string;
  /** Skip the hint step (e.g. when reopening from history). */
  startRevealed?: boolean;
  /** Shown under the answer once it is revealed (the follow-up chat). */
  footer?: React.ReactNode;
};

export function ResultView({ solution, s, photoUri, note, startRevealed, footer }: Props) {
  const [revealed, setRevealed] = useState(startRevealed || !solution.hint);

  if (!solution.readable) {
    return (
      <Card title={`🤔 ${s.unreadable}`}>
        <Text style={ui.body}>{solution.explanation}</Text>
      </Card>
    );
  }

  return (
    <>
      <SubjectChip subject={solution.subject} />
      {!!photoUri && <Image source={{ uri: photoUri }} style={styles.photo} resizeMode="contain" />}
      <Card title={s.question}>
        <Text style={ui.body}>{solution.question}</Text>
        {!!note && <Text style={styles.note}>“{note}”</Text>}
      </Card>
      {!!solution.hint && (
        <View style={[ui.card, styles.hintCard]}>
          <Text style={[ui.cardTitle, { color: C.primary }]}>🔍 {s.hint}</Text>
          <Text style={ui.body}>{solution.hint}</Text>
          {!revealed && <Text style={styles.tryFirst}>{s.tryFirst}</Text>}
        </View>
      )}
      {!revealed ? (
        <PrimaryButton label={`👀  ${s.showAnswer}`} onPress={() => setRevealed(true)} />
      ) : (
        <>
          <View style={[ui.card, { backgroundColor: C.answerBg, borderColor: C.answerBg }]}>
            <Text style={[ui.cardTitle, { color: C.answerText }]}>✅ {s.answer}</Text>
            <Text style={[styles.answer, { color: C.answerText }]}>{solution.answer}</Text>
          </View>
          <Card title={`💡 ${s.why}`}>
            <Text style={ui.body}>{solution.explanation}</Text>
          </Card>
          {solution.steps.length > 0 && (
            <Card title={`🪜 ${s.steps}`}>
              {solution.steps.map((step, i) => (
                <View key={i} style={styles.stepRow}>
                  <View style={styles.stepNum}>
                    <Text style={styles.stepNumText}>{i + 1}</Text>
                  </View>
                  <Text style={[ui.body, { flex: 1 }]}>{step}</Text>
                </View>
              ))}
            </Card>
          )}
          {!!solution.tip && (
            <View style={[ui.card, { backgroundColor: C.tipBg, borderColor: C.tipBg }]}>
              <Text style={[ui.cardTitle, { color: C.tipText }]}>⭐ {s.tip}</Text>
              <Text style={[ui.body, { color: C.tipText }]}>{solution.tip}</Text>
            </View>
          )}
          {footer}
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', height: 180, borderRadius: 12, backgroundColor: '#000' },
  hintCard: { backgroundColor: C.primarySoft, borderColor: C.primarySoft },
  tryFirst: { fontSize: 14, color: C.primary, fontWeight: '700' },
  note: { fontSize: 14, color: C.muted, fontStyle: 'italic' },
  answer: { fontSize: 20, lineHeight: 28, fontWeight: '800' },
  stepRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  stepNum: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: C.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: { color: '#fff', fontWeight: '800', fontSize: 13 },
});
