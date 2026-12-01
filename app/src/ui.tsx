import { Pressable, StyleSheet, Text, View } from 'react-native';

export const C = {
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
  danger: '#C2334D',
  border: '#E2E5F5',
};

export function Card({
  title,
  children,
  action,
  bg,
  color,
}: {
  title: string;
  children: React.ReactNode;
  /** Shown at the right of the title, e.g. a read-aloud button. */
  action?: React.ReactNode;
  bg?: string;
  color?: string;
}) {
  return (
    <View style={[ui.card, bg ? { backgroundColor: bg, borderColor: bg } : null]}>
      <View style={ui.cardHeader}>
        <Text style={[ui.cardTitle, color ? { color } : null, { flex: 1 }]}>{title}</Text>
        {action}
      </View>
      {children}
    </View>
  );
}

export function PrimaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [ui.btn, pressed && { opacity: 0.85 }]}
    >
      <Text style={ui.btnText}>{label}</Text>
    </Pressable>
  );
}

export function SecondaryButton({
  label,
  onPress,
  color = C.primary,
}: {
  label: string;
  onPress: () => void;
  color?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        ui.btn,
        ui.btnSecondary,
        { borderColor: color },
        pressed && { opacity: 0.85 },
      ]}
    >
      <Text style={[ui.btnText, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function SubjectChip({ subject }: { subject: string }) {
  if (!subject) return null;
  return (
    <View style={ui.chip}>
      <Text style={ui.chipText}>{subject}</Text>
    </View>
  );
}

export const ui = StyleSheet.create({
  card: {
    backgroundColor: C.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: C.border,
    gap: 8,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: C.muted },
  body: { fontSize: 16, lineHeight: 24, color: C.text },
  btn: {
    backgroundColor: C.primary,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
  },
  btnSecondary: { backgroundColor: C.card, borderWidth: 2 },
  btnText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  chip: {
    alignSelf: 'flex-start',
    backgroundColor: C.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  chipText: { color: C.primary, fontWeight: '700' },
});
