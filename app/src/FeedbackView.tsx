import { StyleSheet, Text, View } from 'react-native';

import type { Feedback, Language, Verdict } from './api';
import type { t } from './i18n';
import { SpeakButton } from './SpeakButton';
import { C, Card, ui } from './ui';

const VERDICT_COLORS: Record<Verdict, { bg: string; fg: string }> = {
  correct: { bg: C.answerBg, fg: C.answerText },
  partly_correct: { bg: C.tipBg, fg: C.tipText },
  incorrect: { bg: '#FDECEF', fg: C.danger },
  no_answer_found: { bg: C.primarySoft, fg: C.primary },
};

type Props = { feedback: Feedback; s: ReturnType<typeof t>; language: Language };

export function FeedbackView({ feedback, s, language }: Props) {
  // While streaming, the verdict may not have arrived yet.
  const colors = feedback.verdict
    ? VERDICT_COLORS[feedback.verdict]
    : VERDICT_COLORS.no_answer_found;
  const mistakesText = feedback.mistakes.map((m) => `${m.where}: ${m.what}`).join('\n');

  return (
    <>
      <Card
        title={(feedback.verdict && s.verdicts[feedback.verdict]) || `✍️ ${s.yourAnswer}`}
        bg={colors.bg}
        color={colors.fg}
        action={
          <SpeakButton
            id="feedback-summary"
            text={feedback.summary}
            language={language}
            color={colors.fg}
          />
        }
      >
        <Text style={[styles.summary, { color: colors.fg }]}>{feedback.summary}</Text>
      </Card>

      {!!feedback.whatWentWell && (
        <Card
          title={`👍 ${s.wentWell}`}
          action={
            <SpeakButton id="feedback-well" text={feedback.whatWentWell} language={language} />
          }
        >
          <Text style={ui.body}>{feedback.whatWentWell}</Text>
        </Card>
      )}

      {feedback.mistakes.length > 0 && (
        <Card
          title={`🧐 ${s.mistakes}`}
          action={<SpeakButton id="feedback-mistakes" text={mistakesText} language={language} />}
        >
          {feedback.mistakes.map((m, i) => (
            <View key={i} style={styles.mistake}>
              <Text style={styles.where}>{m.where}</Text>
              <Text style={ui.body}>{m.what}</Text>
            </View>
          ))}
        </Card>
      )}

      {!!feedback.nextStep && (
        <Card
          title={`🔧 ${s.nextStep}`}
          bg={C.primarySoft}
          color={C.primary}
          action={<SpeakButton id="feedback-next" text={feedback.nextStep} language={language} />}
        >
          <Text style={ui.body}>{feedback.nextStep}</Text>
        </Card>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  summary: { fontSize: 18, lineHeight: 25, fontWeight: '700' },
  mistake: { borderLeftWidth: 3, borderLeftColor: C.danger, paddingLeft: 10, gap: 2 },
  where: { fontSize: 14, fontWeight: '800', color: C.danger },
});
