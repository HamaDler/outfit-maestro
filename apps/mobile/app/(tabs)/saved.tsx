import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, FlatList, StyleSheet, Text } from 'react-native';
import { fetchOutfits, queryKeys } from '../../lib/api';
import { OutfitCard } from '../../lib/outfit-card';
import { Button, Centered, colors, ErrorText } from '../../lib/ui';

export default function SavedScreen() {
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: queryKeys.outfitList(true),
    queryFn: () => fetchOutfits(true),
  });

  if (isPending) return <ActivityIndicator style={{ marginTop: 40 }} />;
  if (error)
    return (
      <Centered>
        <ErrorText error={error} />
        <Button title="Retry" onPress={() => refetch()} />
      </Centered>
    );

  return (
    <FlatList
      data={data}
      keyExtractor={(o) => o.id}
      renderItem={({ item }) => <OutfitCard outfit={item} />}
      refreshing={isFetching}
      onRefresh={refetch}
      contentContainerStyle={styles.list}
      ListEmptyComponent={
        <Text style={styles.empty}>No saved outfits yet. Save one from Suggest, or build one in Wardrobe.</Text>
      }
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12 },
  empty: { textAlign: 'center', color: colors.muted, marginTop: 32, paddingHorizontal: 24 },
});
