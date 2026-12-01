import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';

import {
  ChatMessage,
  Feedback,
  Language,
  Solution,
  SolveError,
  checkPhoto,
  prepareImage,
  solveQuestion,
} from './src/api';
import {
  HistoryItem,
  addToHistory,
  clearHistory,
  loadHistory,
  removeFromHistory,
  updateItem,
} from './src/history';
import { FollowUpChat } from './src/FollowUpChat';
import { HistoryList } from './src/HistoryList';
import { ResultView } from './src/ResultView';
import { t } from './src/i18n';
import { SchoolLevel, levelLabel, loadSettings, saveSettings } from './src/settings';
import { SettingsScreen } from './src/SettingsScreen';
import { stopSpeaking } from './src/speech';
import { TypedCheck } from './src/TypedCheck';
import { C, PrimaryButton, SecondaryButton } from './src/ui';

type Photo = { uri: string; width: number; height: number };
// 'solve': photo of a question. 'check': photo of the question plus the student's own work.
type Mode = 'solve' | 'check';
type Stage = 'home' | 'preview' | 'loading' | 'result' | 'history' | 'historyItem' | 'settings';

export default function App() {
  const [lang, setLang] = useState<Language>('nl');
  const [level, setLevel] = useState<SchoolLevel | null>(null);
  const [stage, setStage] = useState<Stage>('home');
  const [mode, setMode] = useState<Mode>('solve');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [note, setNote] = useState('');
  const [solution, setSolution] = useState<Solution | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [openItem, setOpenItem] = useState<HistoryItem | null>(null);
  // Follow-up chat for the question just solved, and its history entry id.
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  // Feedback on the student's own answer (from a photo check or the typed check).
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  // True while a photo answer is still streaming in.
  const [streaming, setStreaming] = useState(false);
  const solveAbort = useRef<AbortController | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const s = t(lang);

  useEffect(() => {
    loadHistory().then(setHistory);
    loadSettings().then((saved) => {
      setLang(saved.language);
      setLevel(saved.level);
    });
  }, []);

  function changeLanguage(next: Language) {
    setLang(next);
    saveSettings({ language: next, level });
  }

  function changeLevel(next: SchoolLevel | null) {
    setLevel(next);
    saveSettings({ language: lang, level: next });
  }

  // Keep the saved history entry in sync with the chat and feedback. The entry
  // is created in the background, so this also catches changes made before it existed.
  // Debounced: streamed feedback changes many times a second.
  useEffect(() => {
    if (!currentId) return;
    const timer = setTimeout(
      () => updateItem(currentId, { chat, check: feedback }).then(setHistory),
      400,
    );
    return () => clearTimeout(timer);
  }, [currentId, chat, feedback]);

  // Stop reading aloud when the student leaves a screen.
  useEffect(() => {
    stopSpeaking();
  }, [stage, openItem?.id]);

  // Android hardware back button: step back through history screens.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stage === 'historyItem') {
        setStage('history');
        return true;
      }
      if (stage === 'history' || stage === 'settings') {
        setStage('home');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [stage]);

  function startCheck() {
    Alert.alert(s.checkMine, s.checkIntro, [
      { text: `📷  ${s.takePhoto}`, onPress: () => pick(true, 'check') },
      { text: `🖼️  ${s.pickPhoto}`, onPress: () => pick(false, 'check') },
      { text: s.cancel, style: 'cancel' },
    ]);
  }

  async function pick(fromCamera: boolean, nextMode: Mode = 'solve') {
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
    setMode(nextMode);
    setPhoto({ uri: a.uri, width: a.width, height: a.height });
    setStage('preview');
  }

  async function solve() {
    if (!photo) return;
    setStage('loading');
    const controller = new AbortController();
    solveAbort.current = controller;

    // Show the answer as soon as the question has been read; the rest of the
    // fields fill in while Claude writes them.
    const showPartial = (partial: Solution, partialFeedback: Feedback | null) => {
      if (controller.signal.aborted || !partial.readable || !partial.question) return;
      setSolution(partial);
      setFeedback(partialFeedback);
      setStreaming(true);
      setStage((current) => (current === 'loading' ? 'result' : current));
    };

    let result: Solution;
    let check: Feedback | null = null;
    try {
      const base64 = await prepareImage(photo.uri, photo.width, photo.height);
      if (mode === 'check') {
        ({ solution: result, feedback: check } = await checkPhoto(
          base64,
          lang,
          level,
          note,
          (p) => showPartial(p.solution, p.feedback),
          controller.signal,
        ));
      } else {
        result = await solveQuestion(
          base64,
          lang,
          level,
          note,
          (p) => showPartial(p, null),
          controller.signal,
        );
      }
    } catch (e) {
      const code = e instanceof SolveError ? e.code : 'unknown';
      if (code === 'aborted') return; // the student tapped "new question"
      setStreaming(false);
      setSolution(null);
      setFeedback(null);
      Alert.alert('HuiswerkBuddy', s.errors[code] ?? s.errors.unknown);
      setStage('preview');
      return;
    } finally {
      if (solveAbort.current === controller) solveAbort.current = null;
    }
    setSolution(result);
    setFeedback(result.readable ? check : null);
    setStreaming(false);
    setStage('result');

    // Only keep questions that were actually answered. Saving is best-effort:
    // a storage problem should never hide the answer from the student.
    if (result.readable) {
      addToHistory(photo, result, lang, level, note, check)
        .then(({ item, items }) => {
          setHistory(items);
          setCurrentId(item.id);
        })
        .catch((err) => console.warn('Could not save history', err));
    }
  }

  function reset() {
    solveAbort.current?.abort();
    setStreaming(false);
    setPhoto(null);
    setNote('');
    setSolution(null);
    setChat([]);
    setFeedback(null);
    setCurrentId(null);
    setMode('solve');
    setStage('home');
  }

  // Bring the newest chat message into view.
  function scrollToLatest() {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
  }

  function changeChat(next: ChatMessage[]) {
    setChat(next);
    scrollToLatest();
  }

  function changeOpenItemChat(next: ChatMessage[]) {
    if (!openItem) return;
    setOpenItem({ ...openItem, chat: next });
    updateItem(openItem.id, { chat: next, check: openItem.check }).then(setHistory);
    scrollToLatest();
  }

  function confirmDelete(item: HistoryItem) {
    Alert.alert(s.delete, s.deleteConfirm, [
      { text: s.cancel, style: 'cancel' },
      {
        text: s.delete,
        style: 'destructive',
        onPress: async () => {
          setHistory(await removeFromHistory(item.id));
          setOpenItem(null);
          setStage('history');
        },
      },
    ]);
  }

  function confirmClearAll() {
    Alert.alert(s.clearAll, s.clearConfirm, [
      { text: s.cancel, style: 'cancel' },
      {
        text: s.clearAll,
        style: 'destructive',
        onPress: async () => setHistory(await clearHistory()),
      },
    ]);
  }

  const showBack = stage === 'history' || stage === 'historyItem' || stage === 'settings';

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <StatusBar style="dark" />
        <View style={styles.header}>
          {showBack ? (
            <Pressable
              onPress={() => setStage(stage === 'historyItem' ? 'history' : 'home')}
              accessibilityRole="button"
              hitSlop={10}
            >
              <Text style={styles.backText}>‹ {s.back}</Text>
            </Pressable>
          ) : (
            <Text style={styles.logo}>
              Huiswerk<Text style={{ color: C.primary }}>Buddy</Text>
            </Text>
          )}
          <View style={styles.headerRight}>
            {stage === 'home' && (
              <Pressable
                onPress={() => setStage('history')}
                accessibilityRole="button"
                accessibilityLabel={s.history}
                style={styles.historyBtn}
                hitSlop={6}
              >
                <Text style={styles.historyIcon}>🕘</Text>
                {history.length > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>
                      {history.length > 99 ? '99+' : history.length}
                    </Text>
                  </View>
                )}
              </Pressable>
            )}
            {stage === 'home' && (
              <Pressable
                onPress={() => setStage('settings')}
                accessibilityRole="button"
                accessibilityLabel={s.settings}
                style={styles.historyBtn}
                hitSlop={6}
              >
                <Text style={styles.historyIcon}>⚙️</Text>
              </Pressable>
            )}
          </View>
        </View>

        {stage === 'home' && (
          <View style={styles.home}>
            <Text style={styles.emoji}>📚</Text>
            <Text style={styles.tagline}>{s.tagline}</Text>
            {level ? (
              <Pressable
                onPress={() => setStage('settings')}
                accessibilityRole="button"
                style={styles.levelChip}
              >
                <Text style={styles.levelChipText}>🎓 {levelLabel(level, lang)} ›</Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => setStage('settings')}
                accessibilityRole="button"
                style={({ pressed }) => [styles.levelPrompt, pressed && { opacity: 0.85 }]}
              >
                <Text style={styles.levelPromptTitle}>🎓 {s.pickLevel} ›</Text>
                <Text style={styles.levelPromptText}>{s.pickLevelWhy}</Text>
              </Pressable>
            )}
            <PrimaryButton label={`📷  ${s.takePhoto}`} onPress={() => pick(true)} />
            <SecondaryButton label={`🖼️  ${s.pickPhoto}`} onPress={() => pick(false)} />
            <SecondaryButton label={`✍️  ${s.checkMine}`} onPress={startCheck} />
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
                  <Text style={styles.loadingText}>
                    {mode === 'check' ? s.checking : s.thinking}
                  </Text>
                </View>
              ) : (
                <>
                  <TextInput
                    value={note}
                    onChangeText={setNote}
                    placeholder={mode === 'check' ? s.checkNotePlaceholder : s.notePlaceholder}
                    placeholderTextColor={C.muted}
                    style={styles.input}
                    maxLength={500}
                    multiline
                  />
                  <PrimaryButton
                    label={mode === 'check' ? `✅  ${s.check}` : `✨  ${s.solve}`}
                    onPress={solve}
                  />
                  <SecondaryButton label={s.retake} onPress={reset} />
                </>
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        )}

        {stage === 'settings' && (
          <SettingsScreen
            s={s}
            language={lang}
            level={level}
            onLanguageChange={changeLanguage}
            onLevelChange={changeLevel}
            onDone={() => setStage('home')}
          />
        )}

        {stage === 'result' && solution && (
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView
              ref={scrollRef}
              contentContainerStyle={styles.scroll}
              keyboardShouldPersistTaps="handled"
            >
              <ResultView
                solution={solution}
                s={s}
                language={lang}
                feedback={feedback}
                streaming={streaming}
                beforeReveal={
                  mode === 'solve' && (
                    <TypedCheck
                      solution={solution}
                      language={lang}
                      level={level}
                      s={s}
                      feedback={feedback}
                      onFeedback={setFeedback}
                    />
                  )
                }
                footer={
                  <FollowUpChat
                    solution={solution}
                    language={lang}
                    level={level}
                    s={s}
                    chat={chat}
                    onChatChange={changeChat}
                    onStreamUpdate={scrollToLatest}
                  />
                }
              />
              <PrimaryButton label={`📷  ${s.newQuestion}`} onPress={reset} />
            </ScrollView>
          </KeyboardAvoidingView>
        )}

        {stage === 'history' && (
          <>
            <Text style={styles.screenTitle}>{s.history}</Text>
            <HistoryList
              items={history}
              s={s}
              onOpen={(item) => {
                setOpenItem(item);
                setStage('historyItem');
              }}
              onClearAll={confirmClearAll}
            />
          </>
        )}

        {stage === 'historyItem' && openItem && (
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView
              ref={scrollRef}
              contentContainerStyle={styles.scroll}
              keyboardShouldPersistTaps="handled"
            >
              <ResultView
                key={openItem.id}
                solution={openItem.solution}
                s={s}
                language={openItem.language}
                feedback={openItem.check}
                photoUri={openItem.thumbUri}
                note={openItem.note}
                startRevealed
                footer={
                  <FollowUpChat
                    solution={openItem.solution}
                    language={openItem.language}
                    level={openItem.level ?? level}
                    s={s}
                    chat={openItem.chat ?? []}
                    onChatChange={changeOpenItemChat}
                    onStreamUpdate={scrollToLatest}
                  />
                }
              />
              <SecondaryButton
                label={`🗑️  ${s.delete}`}
                onPress={() => confirmDelete(openItem)}
                color={C.danger}
              />
            </ScrollView>
          </KeyboardAvoidingView>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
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
    minHeight: 56,
  },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { fontSize: 24, fontWeight: '800', color: C.text },
  backText: { fontSize: 18, fontWeight: '700', color: C.primary },
  historyBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: C.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyIcon: { fontSize: 20 },
  badge: {
    position: 'absolute',
    top: -4,
    right: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: C.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  screenTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: C.text,
    paddingHorizontal: 20,
  },
  levelChip: {
    alignSelf: 'center',
    backgroundColor: C.primarySoft,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginBottom: 8,
  },
  levelChipText: { color: C.primary, fontWeight: '700', fontSize: 15 },
  levelPrompt: {
    backgroundColor: C.primarySoft,
    borderRadius: 16,
    padding: 14,
    gap: 4,
    marginBottom: 8,
  },
  levelPromptTitle: { color: C.primary, fontWeight: '800', fontSize: 16 },
  levelPromptText: { color: C.text, fontSize: 14, lineHeight: 20 },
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
});
