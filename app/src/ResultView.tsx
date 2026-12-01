import { useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';

import type { Feedback, Language, Solution } from './api';
import { FeedbackView } from './FeedbackView';
import { SpeakButton } from './SpeakButton';
import type { t } from './i18n';
import { C, Card, PrimaryButton, SubjectChip, ui } from './ui';

type Props = {
  solution: Solution;
  s: ReturnType<typeof t>;
  /** Language of the explanation, used for the read-aloud voice. */
  language: Language;
  photoUri?: string;
  note?: string;
  /** Skip the hint step (e.g. when reopening from history). */
  startRevealed?: boolean;
  /** Shown under the answer once it is revealed (the follow-up chat). */
  footer?: React.ReactNode;
  /** Feedback on the student's own answer (photo or typed check). */
  feedback?: Feedback | null;
  /** Shown above the reveal button while the answer is hidden (typed check). */
  beforeReveal?: React.ReactNode;
  /** The answer is still streaming in: fields fill up as they arrive. */
  streaming?: boolean;
};

export function ResultView({
  solution,
  s,
  language,
  photoUri,
  note,
  startRevealed,
  footer,
  feedback,
  beforeReveal,
  streaming,
}: Props) {
  // New answers always start hidden behind the hint or the feedback. (Decided
  // up front: while streaming, the hint may not have arrived yet.)
  const [revealed, setRevealed] = useState(!!startRevealed);
  const speak = (id: string, text: string, color?: string) => (
    <SpeakButton id={`result-${id}`} text={text} language={language} color={color} />
  );
  const stepsText = solution.steps.map((step, i) => `${i + 1}. ${step}`).join('\n');

  if (!solution.readable) {
    return (
      <Card title={`🤔 ${s.unreadable}`} action={speak('unreadable', solution.explanation)}>
        <Text style={ui.body}>{solution.explanation}</Text>
      </Card>
    );
  }

  return (
    <>
      <SubjectChip subject={solution.subject} />
      {!!photoUri && <Image source={{ uri: photoUri }} style={styles.photo} resizeMode="contain" />}
      <Card title={s.question} action={speak('question', solution.question)}>
        <Text style={ui.body}>{solution.question}</Text>
        {!!note && <Text style={styles.note}>“{note}”</Text>}
      </Card>
      {!!solution.hint && (
        <Card
          title={`🔍 ${s.hint}`}
          bg={C.primarySoft}
          color={C.primary}
          action={speak('hint', solution.hint)}
        >
          <Text style={ui.body}>{solution.hint}</Text>
          {!revealed && <Text style={styles.tryFirst}>{s.tryFirst}</Text>}
        </Card>
      )}
      {!!feedback && <FeedbackView feedback={feedback} s={s} language={language} />}
      {!revealed && !streaming && beforeReveal}
      {!revealed ? (
        <PrimaryButton
          label={`👀  ${feedback ? s.showSolution : s.showAnswer}`}
          onPress={() => setRevealed(true)}
        />
      ) : (
        <>
          <Card
            title={`✅ ${s.answer}`}
            bg={C.answerBg}
            color={C.answerText}
            action={speak('answer', solution.answer, C.answerText)}
          >
            <Text style={[styles.answer, { color: C.answerText }]}>{solution.answer}</Text>
          </Card>
          <Card title={`💡 ${s.why}`} action={speak('why', solution.explanation)}>
            <Text style={ui.body}>{solution.explanation}</Text>
          </Card>
          {solution.steps.length > 0 && (
            <Card title={`🪜 ${s.steps}`} action={speak('steps', stepsText)}>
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
            <Card
              title={`⭐ ${s.tip}`}
              bg={C.tipBg}
              color={C.tipText}
              action={speak('tip', solution.tip, C.tipText)}
            >
              <Text style={[ui.body, { color: C.tipText }]}>{solution.tip}</Text>
            </Card>
          )}
          {!streaming && footer}
        </>
      )}
      {streaming && (
        <View style={styles.writing}>
          <ActivityIndicator color={C.primary} />
          <Text style={styles.writingText}>{s.writing}</Text>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', height: 180, borderRadius: 12, backgroundColor: '#000' },
  tryFirst: { fontSize: 14, color: C.primary, fontWeight: '700' },
  writing: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  writingText: { color: C.muted, fontSize: 15 },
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
