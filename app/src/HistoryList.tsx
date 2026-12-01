import { useMemo, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { HistoryItem } from './history';
import type { t } from './i18n';
import { C, SecondaryButton, SubjectChip } from './ui';

type Props = {
  items: HistoryItem[];
  s: ReturnType<typeof t>;
  onOpen: (item: HistoryItem) => void;
  onClearAll: () => void;
};

export function HistoryList({ items, s, onOpen, onClearAll }: Props) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.solution.subject.toLowerCase().includes(q) ||
        i.solution.question.toLowerCase().includes(q) ||
        i.solution.answer.toLowerCase().includes(q),
    );
  }, [items, query]);

  if (items.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyEmoji}>🗂️</Text>
        <Text style={styles.emptyText}>{s.noHistory}</Text>
      </View>
    );
  }

  return (
    <FlatList
      data={filtered}
      keyExtractor={(i) => i.id}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={`🔎  ${s.search}`}
          placeholderTextColor={C.muted}
          style={styles.search}
          clearButtonMode="while-editing"
        />
      }
      ListEmptyComponent={<Text style={styles.emptyText}>{s.noResults}</Text>}
      ListFooterComponent={
        <View style={{ marginTop: 12 }}>
          <SecondaryButton label={s.clearAll} onPress={onClearAll} color={C.danger} />
        </View>
      }
      renderItem={({ item }) => (
        <Pressable
          onPress={() => onOpen(item)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}
        >
          <Image source={{ uri: item.thumbUri }} style={styles.thumb} />
          <View style={styles.rowText}>
            <View style={styles.rowTop}>
              <SubjectChip subject={item.solution.subject} />
              <Text style={styles.date}>{formatDate(item.createdAt, s.locale)}</Text>
            </View>
            <Text style={styles.question} numberOfLines={2}>
              {item.solution.question}
            </Text>
            {item.check ? (
              <Text style={styles.answer} numberOfLines={1}>
                {s.yourAnswer}: {(item.check.verdict && s.verdicts[item.check.verdict]) || ''}
              </Text>
            ) : (
              <Text style={styles.answer} numberOfLines={1}>
                ✅ {item.solution.answer}
              </Text>
            )}
          </View>
        </Pressable>
      )}
    />
  );
}

function formatDate(ts: number, locale: string) {
  const d = new Date(ts);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}

const styles = StyleSheet.create({
  list: { padding: 20, gap: 10, paddingBottom: 40 },
  search: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: C.text,
    marginBottom: 4,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: C.card,
    borderRadius: 16,
    padding: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  thumb: { width: 72, height: 72, borderRadius: 10, backgroundColor: C.primarySoft },
  rowText: { flex: 1, gap: 4 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  date: { fontSize: 13, color: C.muted },
  question: { fontSize: 15, lineHeight: 20, color: C.text, fontWeight: '600' },
  answer: { fontSize: 14, color: C.answerText },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32, gap: 12 },
  emptyEmoji: { fontSize: 56 },
  emptyText: { fontSize: 16, color: C.muted, textAlign: 'center', lineHeight: 22 },
});
