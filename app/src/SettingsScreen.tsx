import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Language } from './api';
import type { t } from './i18n';
import { SCHOOL_TYPES, SchoolLevel, SchoolType, typeLabel, yearLabel } from './settings';
import { C, PrimaryButton, ui } from './ui';

type Props = {
  s: ReturnType<typeof t>;
  language: Language;
  level: SchoolLevel | null;
  onLanguageChange: (l: Language) => void;
  onLevelChange: (l: SchoolLevel | null) => void;
  onDone: () => void;
};

export function SettingsScreen({
  s,
  language,
  level,
  onLanguageChange,
  onLevelChange,
  onDone,
}: Props) {
  const selectedType = SCHOOL_TYPES.find((t) => t.type === level?.type);

  function pickType(type: SchoolType) {
    const years = SCHOOL_TYPES.find((t) => t.type === type)!.years;
    // Keep the year when it still exists for the new school type.
    const year = level && years.includes(level.year) ? level.year : years[0];
    onLevelChange({ type, year });
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text style={styles.title}>{s.settings}</Text>

      <View style={ui.card}>
        <Text style={ui.cardTitle}>🎓 {s.schoolLevel}</Text>
        <Text style={styles.help}>{s.pickLevelWhy}</Text>

        <Text style={styles.label}>{s.schoolType}</Text>
        <View style={styles.options}>
          {SCHOOL_TYPES.map(({ type }) => (
            <Option
              key={type}
              label={typeLabel(type, language)}
              selected={level?.type === type}
              onPress={() => pickType(type)}
            />
          ))}
        </View>

        {selectedType && level && (
          <>
            <Text style={styles.label}>{s.year}</Text>
            <View style={styles.options}>
              {selectedType.years.map((year) => (
                <Option
                  key={year}
                  label={yearLabel(selectedType.type, year, language)}
                  selected={level.year === year}
                  onPress={() => onLevelChange({ type: level.type, year })}
                />
              ))}
            </View>
          </>
        )}
      </View>

      <View style={ui.card}>
        <Text style={ui.cardTitle}>🌍 {s.language}</Text>
        <View style={styles.options}>
          <Option
            label="Nederlands"
            selected={language === 'nl'}
            onPress={() => onLanguageChange('nl')}
          />
          <Option
            label="English"
            selected={language === 'en'}
            onPress={() => onLanguageChange('en')}
          />
        </View>
      </View>

      <PrimaryButton label={s.done} onPress={onDone} />
    </ScrollView>
  );
}

function Option({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.option,
        selected && styles.optionSelected,
        pressed && { opacity: 0.8 },
      ]}
    >
      <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 14, paddingBottom: 40 },
  title: { fontSize: 26, fontWeight: '800', color: C.text },
  help: { fontSize: 15, lineHeight: 21, color: C.muted },
  label: { fontSize: 14, fontWeight: '700', color: C.text, marginTop: 6 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    borderWidth: 1.5,
    borderColor: C.border,
    backgroundColor: C.card,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  optionSelected: { borderColor: C.primary, backgroundColor: C.primary },
  optionText: { fontSize: 15, fontWeight: '700', color: C.text },
  optionTextSelected: { color: '#fff' },
});
