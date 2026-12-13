import { useQuery } from '@tanstack/react-query';
import { CATEGORIES, type Category, type Item } from '@wardrobe/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
import { fetchItems, queryKeys } from '../../lib/api';
import { Button, Centered, Chip, colors, ErrorText, ItemThumb } from '../../lib/ui';

const LABELS: Record<Category, string> = {
  TOP: 'Tops',
  BOTTOM: 'Bottoms',
  DRESS: 'Dresses',
  OUTERWEAR: 'Outerwear',
  SHOES: 'Shoes',
  BAG: 'Bags',
  ACCESSORY: 'Accessories',
};

/**
 * The catalog. Tap an item to open it; long-press to start selecting items,
 * then build an outfit around them.
 */
export default function WardrobeScreen() {
  const [category, setCategory] = useState<Category | undefined>();
  const [selected, setSelected] = useState<string[]>([]);
  const selecting = selected.length > 0;

  const filters = { category };
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: queryKeys.itemList(filters),
    queryFn: () => fetchItems(filters),
    // While any photo is still being processed, check again every 3 s.
    // refetchInterval as a function decides from the latest data.
    refetchInterval: (query) => (query.state.data?.some((i) => i.status === 'PROCESSING') ? 3000 : false),
  });

  function toggle(item: Item) {
    setSelected((s) => (s.includes(item.id) ? s.filter((id) => id !== item.id) : [...s, item.id]));
  }

  return (
    <View style={styles.screen}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filters} contentContainerStyle={styles.filterRow}>
        <Chip label="All" selected={!category} onPress={() => setCategory(undefined)} />
        {CATEGORIES.map((c) => (
          <Chip key={c} label={LABELS[c]} selected={category === c} onPress={() => setCategory(category === c ? undefined : c)} />
        ))}
      </ScrollView>

      {isPending ? (
        <ActivityIndicator style={styles.loading} />
      ) : error ? (
        <Centered>
          <ErrorText error={error} />
          <Button title="Retry" onPress={() => refetch()} />
        </Centered>
      ) : (
        <FlatList
          data={data}
          keyExtractor={(item) => item.id}
          numColumns={3}
          renderItem={({ item }) => (
            <ItemThumb
              item={item}
              selected={selected.includes(item.id)}
              onPress={() =>
                selecting ? toggle(item) : router.push({ pathname: '/item/[id]', params: { id: item.id } })
              }
              onLongPress={() => toggle(item)}
            />
          )}
          refreshing={isFetching && !isPending}
          onRefresh={refetch}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {category ? 'Nothing in this category yet.' : 'No items yet. Photograph your first one.'}
            </Text>
          }
          ListFooterComponent={
            data && data.length > 0 && !selecting ? (
              <Text style={styles.hint}>Tip: long-press items to build an outfit around them.</Text>
            ) : undefined
          }
          contentContainerStyle={styles.grid}
          columnWrapperStyle={styles.gridRow}
        />
      )}

      <View style={styles.bottomBar}>
        {selecting ? (
          <>
            <Button title="Cancel" variant="secondary" onPress={() => setSelected([])} style={styles.flex} />
            <Button
              title={`Build outfit (${selected.length})`}
              onPress={() => {
                router.push({ pathname: '/build', params: { ids: selected.join(',') } });
                setSelected([]);
              }}
              style={styles.flex}
            />
          </>
        ) : (
          <Button title="+ Add items" onPress={() => router.push('/add-item')} style={styles.flex} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fafafa' },
  filters: { flexGrow: 0 },
  filterRow: { gap: 8, padding: 12 },
  loading: { marginTop: 40 },
  grid: { paddingHorizontal: 12, paddingBottom: 24, gap: 12 },
  gridRow: { gap: 12 },
  empty: { textAlign: 'center', color: colors.muted, marginTop: 32 },
  hint: { textAlign: 'center', color: colors.muted, marginTop: 16, fontSize: 13 },
  bottomBar: { flexDirection: 'row', gap: 12, padding: 12, borderTopWidth: 1, borderColor: colors.border, backgroundColor: '#fff' },
  flex: { flex: 1 },
});
