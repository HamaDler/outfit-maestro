import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CATEGORIES, type Category, type Item, SEASONS, type Season, type StyleProfile } from '@wardrobe/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { deleteItem, fetchItem, fetchStyleProfile, queryKeys, retagItem, saveStyleProfile, updateItem } from '../../lib/api';
import { Button, Centered, Chip, ChoiceRow, colors, ErrorText, Section, styles as ui } from '../../lib/ui';

const LEVELS = [1, 2, 3, 4, 5] as const;
/** "navy, white" <-> ['navy', 'white'] for simple comma-separated inputs. */
const toList = (text: string) => text.split(',').map((s) => s.trim()).filter(Boolean);

/** The form's state: what the user is editing, before Save. */
interface Draft {
  category: Category | null;
  subcategory: string;
  colors: string;
  style: string;
  pattern: string;
  material: string;
  formality: number | null;
  warmth: number | null;
  seasons: Season[];
}
const toDraft = (item: Item): Draft => ({
  category: item.category,
  subcategory: item.subcategory ?? '',
  colors: item.colors.join(', '),
  style: item.style.join(', '),
  pattern: item.pattern ?? '',
  material: item.material ?? '',
  formality: item.formality,
  warmth: item.warmth,
  seasons: item.seasons,
});

export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const item = useQuery({
    queryKey: queryKeys.item(id),
    queryFn: () => fetchItem(id),
    refetchInterval: (q) => (q.state.data?.status === 'PROCESSING' ? 3000 : false),
  });
  const profile = useQuery({ queryKey: queryKeys.styleProfile, queryFn: fetchStyleProfile });
  const [draft, setDraft] = useState<Draft | null>(null);

  // Fill the form when the item loads (or finishes processing with new tags).
  useEffect(() => {
    if (item.data && item.data.status !== 'PROCESSING') setDraft(toDraft(item.data));
  }, [item.data]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.items });

  const save = useMutation({
    mutationFn: (d: Draft) =>
      updateItem(id, {
        category: d.category,
        subcategory: d.subcategory.trim() || null,
        colors: toList(d.colors).slice(0, 3),
        style: toList(d.style).slice(0, 6),
        pattern: d.pattern.trim() || null,
        material: d.material.trim() || null,
        formality: d.formality,
        warmth: d.warmth,
        seasons: d.seasons,
      }),
    onSuccess: refresh,
  });
  const retag = useMutation({ mutationFn: () => retagItem(id), onSuccess: refresh });
  const remove = useMutation({
    mutationFn: () => deleteItem(id),
    onSuccess: async () => {
      await refresh();
      router.back();
    },
  });
  const never = useMutation({
    mutationFn: ({ summary: _s, updatedAt: _u, ...current }: StyleProfile) => {
      const ids = current.neverItemIds.includes(id)
        ? current.neverItemIds.filter((x) => x !== id)
        : [...current.neverItemIds, id];
      return saveStyleProfile({ ...current, neverItemIds: ids });
    },
    onSuccess: (updated) => queryClient.setQueryData(queryKeys.styleProfile, updated),
  });

  if (item.isPending) return <ActivityIndicator style={{ marginTop: 40 }} />;
  if (item.error) return <Centered><ErrorText error={item.error} /></Centered>;
  const data = item.data;
  const isNever = profile.data?.neverItemIds.includes(id) ?? false;

  function confirmDelete() {
    Alert.alert('Delete this item?', 'It will also be removed from your outfits.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove.mutate() },
    ]);
  }

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: data.subcategory ?? 'Item' }} />
      <Image source={{ uri: data.imageUrl }} style={styles.image} resizeMode="contain" />

      {data.status === 'PROCESSING' && <Text style={ui.muted}>Removing the background and tagging...</Text>}
      {data.status === 'FAILED' && <Text style={ui.error}>Processing failed. Try again, or set the tags yourself.</Text>}
      {data.status !== 'PROCESSING' && (
        <Button title="Re-run tagging" variant="secondary" onPress={() => retag.mutate()} loading={retag.isPending} />
      )}
      <ErrorText error={retag.error} />

      {draft && (
        <>
          <Section title="Category">
            <ChoiceRow options={CATEGORIES} value={draft.category} onChange={(c) => set('category', c)} label={(c) => c.toLowerCase()} />
          </Section>
          <Field label="Type (e.g. t-shirt, jeans)" value={draft.subcategory} onChange={(v) => set('subcategory', v)} />
          <Field label="Colors (up to 3, comma-separated)" value={draft.colors} onChange={(v) => set('colors', v)} />
          <Field label="Style (comma-separated)" value={draft.style} onChange={(v) => set('style', v)} />
          <View style={styles.pair}>
            <Field label="Pattern" value={draft.pattern} onChange={(v) => set('pattern', v)} />
            <Field label="Material" value={draft.material} onChange={(v) => set('material', v)} />
          </View>
          <Section title="Formality (1 casual - 5 formal)">
            <ChoiceRow options={LEVELS} value={draft.formality} onChange={(v) => set('formality', v)} />
          </Section>
          <Section title="Warmth (1 light - 5 very warm)">
            <ChoiceRow options={LEVELS} value={draft.warmth} onChange={(v) => set('warmth', v)} />
          </Section>
          <Section title="Seasons">
            <View style={ui.wrapRow}>
              {SEASONS.map((s) => (
                <Chip
                  key={s}
                  label={s.toLowerCase()}
                  selected={draft.seasons.includes(s)}
                  onPress={() =>
                    set('seasons', draft.seasons.includes(s) ? draft.seasons.filter((x) => x !== s) : [...draft.seasons, s])
                  }
                />
              ))}
            </View>
          </Section>
          <Button title={save.isSuccess && !save.isPending ? 'Saved' : 'Save tags'} onPress={() => save.mutate(draft)} loading={save.isPending} />
          <ErrorText error={save.error} />
        </>
      )}

      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Never suggest this item</Text>
        <Switch
          value={isNever}
          disabled={!profile.data || never.isPending}
          onValueChange={() => profile.data && never.mutate(profile.data)}
        />
      </View>
      <ErrorText error={never.error} />

      <Button
        title="Build an outfit around this"
        variant="secondary"
        disabled={!data.category}
        onPress={() => router.push({ pathname: '/build', params: { ids: id } })}
      />
      <Button title="Delete item" variant="danger" onPress={confirmDelete} loading={remove.isPending} />
      <ErrorText error={remove.error} />
    </ScrollView>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <View style={styles.field}>
      <Text style={ui.sectionTitle}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} style={ui.input} autoCapitalize="none" />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16, paddingBottom: 48 },
  image: { width: '100%', aspectRatio: 1, borderRadius: 12, backgroundColor: colors.surface },
  pair: { flexDirection: 'row', gap: 12 },
  field: { flex: 1, gap: 6 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  switchLabel: { fontSize: 16, color: colors.primary },
});
