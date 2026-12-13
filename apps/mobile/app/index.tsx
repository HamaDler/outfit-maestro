import { useQuery } from '@tanstack/react-query';
import type { ClothingItem } from '@wardrobe/shared';
import { Link } from 'expo-router';
import { ActivityIndicator, Button, FlatList, StyleSheet, Text, View } from 'react-native';
import { fetchItems, ITEMS_QUERY_KEY } from '../lib/api';

export default function ItemsScreen() {
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ITEMS_QUERY_KEY,
    queryFn: fetchItems,
  });

  return (
    <View style={styles.screen}>
      <View style={styles.toolbar}>
        <Link href="/add-item" asChild>
          <Button title="+ Add item" />
        </Link>
        <Link href="/health" style={styles.link}>
          API status
        </Link>
      </View>

      {isPending ? (
        <ActivityIndicator style={styles.center} />
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error.message}</Text>
          <Button title="Retry" onPress={() => refetch()} />
        </View>
      ) : (
        <FlatList
          data={data}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <ItemRow item={item} />}
          // Pull down to refresh.
          refreshing={isFetching}
          onRefresh={refetch}
          ListEmptyComponent={<Text style={styles.empty}>No items yet. Add your first one.</Text>}
          contentContainerStyle={styles.list}
        />
      )}
    </View>
  );
}

function ItemRow({ item }: { item: ClothingItem }) {
  return (
    <View style={styles.row}>
      <Text style={styles.name}>{item.name}</Text>
      <Text style={styles.meta}>
        {item.category} · {item.color}
        {item.season ? ` · ${item.season.replace('_', ' ')}` : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
  },
  link: { color: '#2563eb', fontSize: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  error: { color: 'crimson', textAlign: 'center' },
  list: { paddingHorizontal: 16, paddingBottom: 24, gap: 8 },
  empty: { textAlign: 'center', color: '#666', marginTop: 32 },
  row: { padding: 14, borderRadius: 10, backgroundColor: '#f2f2f2' },
  name: { fontSize: 17, fontWeight: '600' },
  meta: { marginTop: 4, color: '#555', textTransform: 'capitalize' },
});
