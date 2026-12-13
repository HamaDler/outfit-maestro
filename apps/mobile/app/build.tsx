import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FillMode, MAX_MISSING_LIMIT, type Outfit } from '@wardrobe/shared';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { createOutfit, fetchItems, generateOutfits, queryKeys } from '../lib/api';
import { localDate, OutfitCard } from '../lib/outfit-card';
import { Button, ChoiceRow, colors, ErrorText, ItemThumb, Section, styles as ui } from '../lib/ui';

const FILLS: Record<FillMode, string> = {
  NONE: 'Just these',
  WARDROBE: 'Complete from my wardrobe',
  ALLOW_MISSING: 'Complete, may suggest buying',
};
const MISSING = Array.from({ length: MAX_MISSING_LIMIT }, (_, i) => i + 1);

/** Outfits built around picked items (spec: "anchors"). */
export default function BuildScreen() {
  const { ids } = useLocalSearchParams<{ ids: string }>();
  const anchorIds = (ids ?? '').split(',').filter(Boolean);
  const queryClient = useQueryClient();
  const [fill, setFill] = useState<FillMode>('WARDROBE');
  const [maxMissing, setMaxMissing] = useState(1);
  const [note, setNote] = useState('');
  const [outfits, setOutfits] = useState<Outfit[]>([]);

  // The catalog is usually cached already, so this is instant.
  const items = useQuery({ queryKey: queryKeys.itemList({}), queryFn: () => fetchItems() });
  const picked = items.data?.filter((i) => anchorIds.includes(i.id)) ?? [];
  const untagged = picked.filter((i) => !i.category);

  const build = useMutation({
    mutationFn: async (): Promise<Outfit[]> => {
      // "Just these" needs no AI: save the picked items as an outfit.
      if (fill === 'NONE') return [await createOutfit({ itemIds: anchorIds })];
      const res = await generateOutfits({
        mode: 'ANCHORED',
        anchorIds,
        fill,
        maxMissing: fill === 'ALLOW_MISSING' ? maxMissing : 0,
        note: note.trim() || undefined,
        targetDate: localDate(),
      });
      return res.outfits;
    },
    onSuccess: async (result) => {
      setOutfits(result);
      await queryClient.invalidateQueries({ queryKey: queryKeys.outfits });
    },
  });

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Section title="Picked items">
        <ScrollView horizontal contentContainerStyle={styles.row}>
          {picked.map((item) => (
            <ItemThumb key={item.id} item={item} size={90} />
          ))}
        </ScrollView>
        {untagged.length > 0 && (
          <Text style={ui.error}>Some items have no category yet. Open them and set one first.</Text>
        )}
      </Section>

      <Section title="Then">
        <ChoiceRow options={Object.keys(FILLS) as FillMode[]} value={fill} onChange={setFill} label={(f) => FILLS[f]} />
      </Section>
      {fill === 'ALLOW_MISSING' && (
        <Section title="Items to buy, at most">
          <ChoiceRow options={MISSING} value={maxMissing} onChange={setMaxMissing} />
        </Section>
      )}
      {fill !== 'NONE' && (
        <TextInput style={ui.input} value={note} onChangeText={setNote} placeholder="Anything for this outfit? (optional)" maxLength={300} />
      )}

      <Button
        title={fill === 'NONE' ? 'Save outfit' : outfits.length ? 'Try again' : 'Build outfit'}
        onPress={() => build.mutate()}
        loading={build.isPending}
        disabled={picked.length === 0 || untagged.length > 0}
      />
      <ErrorText error={build.error} />

      <View style={styles.results}>
        {outfits.map((o) => (
          <OutfitCard key={o.id} outfit={o} onChange={(u) => setOutfits((list) => list.map((x) => (x.id === u.id ? u : x)))} />
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16, paddingBottom: 48 },
  row: { gap: 8 },
  results: { gap: 12 },
  hint: { color: colors.muted },
});
