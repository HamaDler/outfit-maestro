import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type Outfit, SLOT_FOR_CATEGORY, type Slot } from '@wardrobe/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { fetchItems, fetchOutfit, fetchTryOn, queryKeys, requestTryOn, swapOutfitItem, updateOutfit } from '../../lib/api';
import { Button, Centered, colors, ErrorText, ItemThumb, Section, styles as ui } from '../../lib/ui';

const SLOT_NAMES: Record<Slot, string> = {
  TOP: 'Top',
  BOTTOM: 'Bottom',
  ONE_PIECE: 'Dress',
  OUTER: 'Outerwear',
  SHOES: 'Shoes',
  ACCESSORY: 'Accessory',
};

export default function OutfitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [swapping, setSwapping] = useState<string | null>(null);

  const outfit = useQuery({ queryKey: queryKeys.outfit(id), queryFn: () => fetchOutfit(id) });
  const catalog = useQuery({ queryKey: queryKeys.itemList({}), queryFn: () => fetchItems(), enabled: swapping !== null });

  // Every change returns the updated outfit: put it straight in the cache,
  // and mark lists stale so they pick it up too.
  const applied = async (updated: Outfit) => {
    queryClient.setQueryData(queryKeys.outfit(id), updated);
    await queryClient.invalidateQueries({ queryKey: queryKeys.outfits });
  };
  const save = useMutation({ mutationFn: (saved: boolean) => updateOutfit(id, { saved }), onSuccess: applied });
  const wear = useMutation({
    mutationFn: () => updateOutfit(id, { worn: true, saved: true }),
    onSuccess: async (u) => {
      await applied(u);
      await queryClient.invalidateQueries({ queryKey: queryKeys.items }); // lastWornAt changed
    },
  });
  const swap = useMutation({
    mutationFn: (v: { itemId: string; replacementId: string }) => swapOutfitItem(id, v),
    onSuccess: async (u) => {
      setSwapping(null);
      await applied(u);
    },
  });

  if (outfit.isPending) return <ActivityIndicator style={{ marginTop: 40 }} />;
  if (outfit.error) return <Centered><ErrorText error={outfit.error} /></Centered>;
  const data = outfit.data;
  const inOutfit = new Set(data.items.map((i) => i.item.id));

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.reason}>{data.reason}</Text>

      {data.items.map(({ item, slot, pinned }) => (
        <View key={item.id} style={styles.itemBlock}>
          <View style={styles.itemRow}>
            <ItemThumb item={item} size={72} caption="" onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })} />
            <View style={styles.flex}>
              <Text style={ui.sectionTitle}>{SLOT_NAMES[slot]}{pinned ? ' · picked' : ''}</Text>
              <Text style={styles.itemName}>{[item.colors.join(' '), item.subcategory ?? item.category?.toLowerCase()].join(' ')}</Text>
            </View>
            <Text style={styles.link} onPress={() => setSwapping(swapping === item.id ? null : item.id)}>
              {swapping === item.id ? 'Close' : 'Swap'}
            </Text>
          </View>

          {swapping === item.id && (
            <ScrollView horizontal contentContainerStyle={styles.swapRow}>
              {catalog.isPending && <ActivityIndicator />}
              {catalog.data
                ?.filter((c) => c.status === 'READY' && c.category && SLOT_FOR_CATEGORY[c.category] === slot && !inOutfit.has(c.id))
                .map((c) => (
                  <ItemThumb key={c.id} item={c} size={80} onPress={() => swap.mutate({ itemId: item.id, replacementId: c.id })} />
                ))}
              {catalog.data && <Text style={[ui.muted, styles.swapHint]}>Tap one to swap it in.</Text>}
            </ScrollView>
          )}
        </View>
      ))}
      <ErrorText error={swap.error} />

      {data.missing.length > 0 && (
        <Section title="Pieces to buy">
          {data.missing.map((m) => (
            <Text key={m.id} style={styles.missing}>• {m.description} ({SLOT_NAMES[m.slot].toLowerCase()})</Text>
          ))}
        </Section>
      )}

      <View style={styles.buttons}>
        <Button
          title={data.saved ? '★ Saved' : '☆ Save'}
          variant="secondary"
          onPress={() => save.mutate(!data.saved)}
          loading={save.isPending}
          style={styles.flex}
        />
        <Button title="I wore this today" onPress={() => wear.mutate()} loading={wear.isPending} style={styles.flex} />
      </View>
      {data.wornOn && <Text style={ui.muted}>Last worn {new Date(data.wornOn).toLocaleDateString()}</Text>}
      <ErrorText error={save.error ?? wear.error} />

      <TryOnSection outfit={data} />
    </ScrollView>
  );
}

/** Virtual try-on: request it, then poll until the image is ready. */
function TryOnSection({ outfit }: { outfit: Outfit }) {
  const queryClient = useQueryClient();
  const start = useMutation({
    mutationFn: () => requestTryOn(outfit.id),
    onSuccess: (tryOn) => {
      queryClient.setQueryData(queryKeys.tryOn(tryOn.id), tryOn);
      queryClient.setQueryData(queryKeys.outfit(outfit.id), { ...outfit, tryOn });
    },
  });
  const current = outfit.tryOn;
  const status = useQuery({
    queryKey: queryKeys.tryOn(current?.id ?? 'none'),
    queryFn: () => fetchTryOn(current!.id),
    enabled: Boolean(current),
    initialData: current ?? undefined,
    // Image generation takes 10-30 s: check every 3 s until it's finished.
    refetchInterval: (q) => (q.state.data && ['QUEUED', 'RUNNING'].includes(q.state.data.status) ? 3000 : false),
  });
  const tryOn = status.data;

  return (
    <Section title="Try it on">
      {!tryOn || tryOn.status === 'FAILED' ? (
        <>
          {tryOn?.status === 'FAILED' && <Text style={ui.error}>The last try-on failed.</Text>}
          <Text style={ui.muted}>Shows this outfit on your default body photo (set it in Profile).</Text>
          <Button title={tryOn ? 'Try again' : 'Try it on'} variant="secondary" onPress={() => start.mutate()} loading={start.isPending} />
        </>
      ) : tryOn.status === 'DONE' && tryOn.imageUrl ? (
        <Image source={{ uri: tryOn.imageUrl }} style={styles.tryOn} resizeMode="contain" />
      ) : (
        <View style={styles.waiting}>
          <ActivityIndicator />
          <Text style={ui.muted}>Generating the image, usually 10-30 seconds...</Text>
        </View>
      )}
      <ErrorText error={start.error} />
    </Section>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16, paddingBottom: 48 },
  reason: { fontSize: 17, color: colors.primary },
  itemBlock: { gap: 8 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  itemName: { fontSize: 15, color: colors.primary },
  link: { color: colors.accent, fontWeight: '600', fontSize: 15 },
  swapRow: { gap: 8, alignItems: 'center' },
  swapHint: { width: 90 },
  missing: { fontSize: 15, color: colors.primary },
  buttons: { flexDirection: 'row', gap: 12 },
  flex: { flex: 1 },
  tryOn: { width: '100%', aspectRatio: 3 / 4, borderRadius: 12, backgroundColor: colors.surface },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
});
