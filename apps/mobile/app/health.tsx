import { useQuery } from '@tanstack/react-query';
import type { HealthIndicatorResult } from '@wardrobe/shared';
import { router } from 'expo-router';
import { ActivityIndicator, Button, StyleSheet, Text, View } from 'react-native';
import { fetchReadiness } from '../lib/api';

export default function HealthScreen() {
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ['health', 'ready'],
    queryFn: fetchReadiness,
  });

  if (isPending) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
        <Text>Checking API…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>API unreachable</Text>
        <Text style={styles.down}>{error.message}</Text>
        <Button title="Retry" onPress={() => refetch()} disabled={isFetching} />
      </View>
    );
  }

  // The "database" check appears in `details` whether it is up or down.
  const db: HealthIndicatorResult | undefined = data.details.database;

  return (
    <View style={styles.center}>
      <Text style={styles.title}>API: reachable</Text>
      <Text style={data.status === 'ok' ? styles.up : styles.down}>Overall: {data.status}</Text>
      <Text style={db?.status === 'up' ? styles.up : styles.down}>
        Database: {db?.status ?? 'unknown'}
      </Text>
      {typeof db?.message === 'string' && <Text style={styles.down}>{db.message}</Text>}
      <Button title={isFetching ? 'Refreshing…' : 'Refresh'} onPress={() => refetch()} disabled={isFetching} />
      {/* "/(tabs)/index" is the wardrobe tab when signed in; signed out, the router's guard sends it to sign-in. */}
      <Button title="Continue to app" onPress={() => router.replace('/(tabs)/index')} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  title: { fontSize: 20, fontWeight: '600' },
  up: { color: 'green', fontSize: 16 },
  down: { color: 'crimson', fontSize: 16, textAlign: 'center' },
});
