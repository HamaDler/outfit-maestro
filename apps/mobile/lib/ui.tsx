import type { Item } from '@wardrobe/shared';
import type { ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

/**
 * Small building blocks shared by the screens. Plain React Native, no UI
 * library: fewer dependencies, and everything here is easy to restyle.
 */

export const colors = {
  primary: '#1f2937',
  accent: '#2563eb',
  muted: '#6b7280',
  border: '#e5e7eb',
  surface: '#f3f4f6',
  danger: '#dc2626',
  success: '#16a34a',
};

export function Button({
  title,
  onPress,
  disabled,
  loading,
  variant = 'primary',
  style,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
  style?: ViewStyle;
}) {
  const inactive = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.button,
        variant === 'primary' && { backgroundColor: colors.primary },
        variant === 'secondary' && styles.secondary,
        variant === 'danger' && { backgroundColor: colors.danger },
        (pressed || inactive) && { opacity: 0.6 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'secondary' ? colors.primary : '#fff'} />
      ) : (
        <Text style={[styles.buttonText, variant === 'secondary' && { color: colors.primary }]}>{title}</Text>
      )}
    </Pressable>
  );
}

/** A toggleable pill, for filters and single/multi choice. */
export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, selected && styles.chipSelected]}>
      <Text style={[styles.chipText, selected && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

/** One-of-N choice as a row of chips. */
export function ChoiceRow<T extends string | number>({
  options,
  value,
  onChange,
  label = (o) => String(o),
}: {
  options: readonly T[];
  value: T | null | undefined;
  onChange: (value: T) => void;
  label?: (option: T) => string;
}) {
  return (
    <View style={styles.wrapRow}>
      {options.map((o) => (
        <Chip key={String(o)} label={label(o)} selected={o === value} onPress={() => onChange(o)} />
      ))}
    </View>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  return <Text style={styles.error}>{error instanceof Error ? error.message : String(error)}</Text>;
}

export function Centered({ children }: { children: ReactNode }) {
  return <View style={styles.centered}>{children}</View>;
}

/** An item photo with its label. `selected` draws a ring, for multi-select. */
export function ItemThumb({
  item,
  onPress,
  onLongPress,
  selected,
  size,
  caption,
}: {
  item: Item;
  onPress?: () => void;
  onLongPress?: () => void;
  selected?: boolean;
  size?: number;
  caption?: string;
}) {
  const label =
    caption ??
    (item.status === 'PROCESSING'
      ? 'Processing...'
      : item.status === 'FAILED'
        ? 'Tagging failed'
        : (item.subcategory ?? item.category?.toLowerCase() ?? 'untagged'));
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} style={size ? { width: size } : styles.thumbFlex}>
      <View style={[styles.thumbFrame, selected && styles.thumbSelected]}>
        {/* imageUrl is a signed URL that expires after an hour; lists refetch fresh ones. */}
        <Image source={{ uri: item.imageUrl }} style={styles.thumbImage} resizeMode="contain" />
        {item.status === 'PROCESSING' && <ActivityIndicator style={StyleSheet.absoluteFill} />}
      </View>
      <Text style={styles.thumbLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  button: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
  },
  secondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  chip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#fff',
  },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.primary, fontSize: 14 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  section: { gap: 8 },
  sectionTitle: { fontSize: 13, fontWeight: '600', color: colors.muted, textTransform: 'uppercase' },
  error: { color: colors.danger },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  thumbFlex: { flex: 1, maxWidth: '31%' },
  thumbFrame: {
    aspectRatio: 3 / 4,
    borderRadius: 10,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  thumbSelected: { borderColor: colors.accent },
  thumbImage: { width: '100%', height: '100%' },
  thumbLabel: { marginTop: 4, fontSize: 12, color: colors.muted },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    backgroundColor: '#fff',
  },
  muted: { color: colors.muted },
});
