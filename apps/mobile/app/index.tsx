import { useQuery } from '@tanstack/react-query';
import type { Item } from '@wardrobe/shared';
import { Link } from 'expo-router';
import { ActivityIndicator, Button, FlatList, Image, StyleSheet, Text, View } from 'react-native';
import { fetchItems, ITEMS_QUERY_KEY } from '../lib/api';
import { authClient } from '../lib/auth-client';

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
        {/* Deletes the session on the server and in SecureStore. */}
        <Text style={styles.link} onPress={() => void authClient.signOut()}>
          Sign out
        </Text>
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
          renderItem={({ item }) => <ItemTile item={item} />}
          numColumns={3}
          // Pull down to refresh.
          refreshing={isFetching}
          onRefresh={refetch}
          ListEmptyComponent={<Text style={styles.empty}>No items yet. Photograph your first one.</Text>}
          contentContainerStyle={styles.grid}
          columnWrapperStyle={styles.row}
        />
      )}
    </View>
  );
}

function ItemTile({ item }: { item: Item }) {
  return (
    <View style={styles.tile}>
      {/* imageUrl is a signed URL that expires after an hour; the list
          query fetches fresh ones each time it reloads. */}
      <Image source={{ uri: item.imageUrl }} style={styles.image} />
      <Text style={styles.label} numberOfLines={1}>
        {item.status === 'PROCESSING'
          ? 'Not tagged yet'
          : item.status === 'FAILED'
            ? 'Tagging failed'
            : (item.subcategory ?? item.category ?? '')}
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
  grid: { paddingHorizontal: 12, paddingBottom: 24, gap: 12 },
  row: { gap: 12 },
  empty: { textAlign: 'center', color: '#666', marginTop: 32 },
  // flex: 1/3 per tile; maxWidth stops a lone last tile from stretching.
  tile: { flex: 1, maxWidth: '31%' },
  image: { aspectRatio: 3 / 4, borderRadius: 8, backgroundColor: '#eee' },
  label: { marginTop: 4, fontSize: 12, color: '#555' },
});
