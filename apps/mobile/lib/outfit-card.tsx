import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Outfit } from '@wardrobe/shared';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { queryKeys, updateOutfit } from './api';
import { colors, ErrorText, ItemThumb } from './ui';

/** A compact outfit: its items in a row, missing pieces, the reason, and Save. */
export function OutfitCard({ outfit, onChange }: { outfit: Outfit; onChange?: (outfit: Outfit) => void }) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: () => updateOutfit(outfit.id, { saved: !outfit.saved }),
    onSuccess: async (updated) => {
      onChange?.(updated);
      await queryClient.invalidateQueries({ queryKey: queryKeys.outfits });
    },
  });

  return (
    <View style={styles.card}>
      <Pressable onPress={() => router.push({ pathname: '/outfit/[id]', params: { id: outfit.id } })}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {outfit.items.map(({ item }) => (
            <ItemThumb
              key={item.id}
              item={item}
              size={86}
              onPress={() => router.push({ pathname: '/outfit/[id]', params: { id: outfit.id } })}
            />
          ))}
          {outfit.missing.map((m) => (
            <View key={m.id} style={styles.missing}>
              <Text style={styles.missingTag}>To buy</Text>
              <Text style={styles.missingText} numberOfLines={4}>
                {m.description}
              </Text>
            </View>
          ))}
        </ScrollView>
        <Text style={styles.reason}>{outfit.reason}</Text>
      </Pressable>
      <View style={styles.actions}>
        <Text style={styles.link} onPress={() => save.mutate()}>
          {save.isPending ? '...' : outfit.saved ? '★ Saved' : '☆ Save'}
        </Text>
        {outfit.wornOn && <Text style={styles.meta}>Worn {new Date(outfit.wornOn).toLocaleDateString()}</Text>}
        <Text style={styles.link} onPress={() => router.push({ pathname: '/outfit/[id]', params: { id: outfit.id } })}>
          Open ›
        </Text>
      </View>
      <ErrorText error={save.error} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 12, gap: 8, borderWidth: 1, borderColor: colors.border },
  row: { gap: 8 },
  missing: {
    width: 86,
    aspectRatio: 3 / 4,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.muted,
    padding: 6,
    gap: 4,
  },
  missingTag: { fontSize: 10, fontWeight: '700', color: colors.accent, textTransform: 'uppercase' },
  missingText: { fontSize: 12, color: colors.primary },
  reason: { marginTop: 8, color: colors.primary, fontSize: 15 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 13 },
});

/** Today's date on the phone (not UTC), as YYYY-MM-DD. */
export function localDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
