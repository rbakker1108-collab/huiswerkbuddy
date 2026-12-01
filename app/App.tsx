import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';

import {
  Language,
  Solution,
  SolveError,
  prepareImage,
  solveQuestion,
} from './src/api';
import { t } from './src/i18n';

const C = {
  bg: '#F5F7FF',
  card: '#FFFFFF',
  primary: '#4F46E5',
  primarySoft: '#EEF0FF',
  text: '#1F2340',
  muted: '#6B7090',
  answerBg: '#E8F8EF',
  answerText: '#136C3A',
  tipBg: '#FFF6DB',
  tipText: '#7A5800',
  border: '#E2E5F5',
};

type Photo = { uri: string; width: number; height: number };
type Stage = 'home' | 'preview' | 'loading' | 'result';

export default function App() {
  const [lang, setLang] = useState<Language>('nl');
  const [stage, setStage] = useState<Stage>('home');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [note, setNote] = useState('');
  const [solution, setSolution] = useState<Solution | null>(null);
  const s = t(lang);

  async function pick(fromCamera: boolean) {
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('HuiswerkBuddy', s.cameraDenied);
        return;
      }
    }
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      allowsEditing: true, // lets the student crop to just the question
      quality: 1,
    };
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets[0]) return;
    const a = result.assets[0];
    setPhoto({ uri: a.uri, width: a.width, height: a.height });
    setStage('preview');
  }

  async function solve() {
    if (!photo) return;
    setStage('loading');
    try {
      const base64 = await prepareImage(photo.uri, photo.width, photo.height);
      setSolution(await solveQuestion(base64, lang, note));
      setStage('result');
    } catch (e) {
      const code = e instanceof SolveError ? e.code : 'unknown';
      Alert.alert('HuiswerkBuddy', s.errors[code] ?? s.errors.unknown);
      setStage('preview');
    }
  }

  function reset() {
    setPhoto(null);
    setNote('');
    setSolution(null);
    setStage('home');
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <StatusBar style="dark" />
        <View style={styles.header}>
          <Text style={styles.logo}>
            Huiswerk<Text style={{ color: C.primary }}>Buddy</Text>
          </Text>
          <View style={styles.langToggle}>
            {(['nl', 'en'] as const).map((l) => (
              <Pressable
                key={l}
                onPress={() => setLang(l)}
                style={[styles.langBtn, lang === l && styles.langBtnActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: lang === l }}
              >
                <Text style={[styles.langText, lang === l && styles.langTextActive]}>
                  {l.toUpperCase()}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {stage === 'home' && (
          <View style={styles.home}>
            <Text style={styles.emoji}>📚</Text>
            <Text style={styles.tagline}>{s.tagline}</Text>
            <PrimaryButton label={`📷  ${s.takePhoto}`} onPress={() => pick(true)} />
            <SecondaryButton label={`🖼️  ${s.pickPhoto}`} onPress={() => pick(false)} />
          </View>
        )}

        {(stage === 'preview' || stage === 'loading') && photo && (
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView contentContainerStyle={styles.scroll}>
              <Image
                source={{ uri: photo.uri }}
                style={[styles.preview, { aspectRatio: photo.width / photo.height }]}
                resizeMode="contain"
              />
              {stage === 'loading' ? (
                <View style={styles.loading}>
                  <ActivityIndicator size="large" color={C.primary} />
                  <Text style={styles.loadingText}>{s.thinking}</Text>
                </View>
              ) : (
                <>
                  <TextInput
                    value={note}
                    onChangeText={setNote}
                    placeholder={s.notePlaceholder}
                    placeholderTextColor={C.muted}
                    style={styles.input}
                    maxLength={500}
                    multiline
                  />
                  <PrimaryButton label={`✨  ${s.solve}`} onPress={solve} />
                  <SecondaryButton label={s.retake} onPress={reset} />
                </>
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        )}

        {stage === 'result' && solution && (
          <ScrollView contentContainerStyle={styles.scroll}>
            {!solution.readable ? (
              <Card title={`🤔 ${s.unreadable}`}>
                <Text style={styles.body}>{solution.explanation}</Text>
              </Card>
            ) : (
              <>
                {!!solution.subject && (
                  <View style={styles.chip}>
                    <Text style={styles.chipText}>{solution.subject}</Text>
                  </View>
                )}
                <Card title={s.question}>
                  <Text style={styles.body}>{solution.question}</Text>
                </Card>
                <View style={[styles.card, { backgroundColor: C.answerBg, borderColor: C.answerBg }]}>
                  <Text style={[styles.cardTitle, { color: C.answerText }]}>✅ {s.answer}</Text>
                  <Text style={[styles.answer, { color: C.answerText }]}>{solution.answer}</Text>
                </View>
                <Card title={`💡 ${s.why}`}>
                  <Text style={styles.body}>{solution.explanation}</Text>
                </Card>
                {solution.steps.length > 0 && (
                  <Card title={`🪜 ${s.steps}`}>
                    {solution.steps.map((step, i) => (
                      <View key={i} style={styles.stepRow}>
                        <View style={styles.stepNum}>
                          <Text style={styles.stepNumText}>{i + 1}</Text>
                        </View>
                        <Text style={[styles.body, { flex: 1 }]}>{step}</Text>
                      </View>
                    ))}
                  </Card>
                )}
                {!!solution.tip && (
                  <View style={[styles.card, { backgroundColor: C.tipBg, borderColor: C.tipBg }]}>
                    <Text style={[styles.cardTitle, { color: C.tipText }]}>⭐ {s.tip}</Text>
                    <Text style={[styles.body, { color: C.tipText }]}>{solution.tip}</Text>
                  </View>
                )}
              </>
            )}
            <PrimaryButton label={`📷  ${s.newQuestion}`} onPress={reset} />
          </ScrollView>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

function PrimaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.btn, pressed && { opacity: 0.85 }]}
    >
      <Text style={styles.btnText}>{label}</Text>
    </Pressable>
  );
}

function SecondaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.btn, styles.btnSecondary, pressed && { opacity: 0.85 }]}
    >
      <Text style={[styles.btnText, { color: C.primary }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  logo: { fontSize: 24, fontWeight: '800', color: C.text },
  langToggle: {
    flexDirection: 'row',
    backgroundColor: C.primarySoft,
    borderRadius: 999,
    padding: 3,
  },
  langBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  langBtnActive: { backgroundColor: C.primary },
  langText: { fontWeight: '700', color: C.primary, fontSize: 13 },
  langTextActive: { color: '#fff' },
  home: { flex: 1, justifyContent: 'center', padding: 24, gap: 14 },
  emoji: { fontSize: 72, textAlign: 'center' },
  tagline: {
    fontSize: 20,
    lineHeight: 28,
    textAlign: 'center',
    color: C.text,
    marginBottom: 20,
    fontWeight: '600',
  },
  scroll: { padding: 20, gap: 14, paddingBottom: 40 },
  preview: {
    width: '100%',
    maxHeight: 420,
    borderRadius: 16,
    backgroundColor: '#000',
  },
  input: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    padding: 14,
    fontSize: 16,
    color: C.text,
    minHeight: 56,
  },
  loading: { alignItems: 'center', padding: 24, gap: 12 },
  loadingText: { fontSize: 17, color: C.muted },
  btn: {
    backgroundColor: C.primary,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
  },
  btnSecondary: {
    backgroundColor: C.card,
    borderWidth: 2,
    borderColor: C.primary,
  },
  btnText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  chip: {
    alignSelf: 'flex-start',
    backgroundColor: C.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  chipText: { color: C.primary, fontWeight: '700' },
  card: {
    backgroundColor: C.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: C.border,
    gap: 8,
  },
  cardTitle: { fontSize: 15, fontWeight: '800', color: C.muted },
  body: { fontSize: 16, lineHeight: 24, color: C.text },
  answer: { fontSize: 20, lineHeight: 28, fontWeight: '800' },
  stepRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  stepNum: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: C.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 0,
  },
  stepNumText: { color: '#fff', fontWeight: '800', fontSize: 13 },
});
