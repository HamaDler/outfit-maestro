import { useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Image, StyleSheet, Text, View } from 'react-native';
import { addItemFromPhoto, type PickedPhoto, queryKeys } from '../lib/api';
import { Button, colors, ErrorText } from '../lib/ui';

// quality < 1 re-encodes each photo as a JPEG, which also shrinks a 10 MB
// camera photo to a fraction of that.
const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7 };
const MAX_BATCH = 20;

type Status = 'waiting' | 'uploading' | 'done' | 'failed';
interface Entry extends PickedPhoto {
  status: Status;
  error?: string;
}

/**
 * Pick one or many photos, then upload them one after another. Each photo
 * becomes an item that processes in the background (background removal +
 * tagging), so the catalog shows them right away with a spinner.
 */
export default function AddItemsScreen() {
  const queryClient = useQueryClient();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [pickError, setPickError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  async function takePhoto() {
    // The camera needs runtime permission; the library picker doesn't on
    // current Android/iOS (the OS shows its own picker).
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setPickError('Camera permission is needed to take a photo.');
      return;
    }
    add(await ImagePicker.launchCameraAsync(PICKER_OPTIONS));
  }

  async function chooseFromLibrary() {
    add(
      await ImagePicker.launchImageLibraryAsync({
        ...PICKER_OPTIONS,
        allowsMultipleSelection: true,
        selectionLimit: MAX_BATCH,
      }),
    );
  }

  function add(result: ImagePicker.ImagePickerResult) {
    setPickError(null);
    if (result.canceled) return;
    const picked = result.assets.map((a) => ({ uri: a.uri, mimeType: a.mimeType, status: 'waiting' as const }));
    setEntries((current) => [...current, ...picked].slice(0, MAX_BATCH));
  }

  function setStatus(index: number, status: Status, error?: string) {
    setEntries((current) => current.map((e, i) => (i === index ? { ...e, status, error } : e)));
  }

  async function uploadAll() {
    setRunning(true);
    // One at a time: phones on mobile data do better with sequential uploads,
    // and the server processes them one at a time anyway.
    for (const [index, entry] of entries.entries()) {
      if (entry.status === 'done') continue;
      setStatus(index, 'uploading');
      try {
        await addItemFromPhoto(entry);
        setStatus(index, 'done');
      } catch (error) {
        setStatus(index, 'failed', error instanceof Error ? error.message : String(error));
      }
    }
    setRunning(false);
    await queryClient.invalidateQueries({ queryKey: queryKeys.items });
  }

  const pending = entries.filter((e) => e.status !== 'done').length;
  const allDone = entries.length > 0 && pending === 0;

  return (
    <View style={styles.screen}>
      <FlatList
        data={entries}
        keyExtractor={(e) => e.uri}
        numColumns={3}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.grid}
        ListEmptyComponent={
          <Text style={styles.hint}>
            Photograph one item per photo, on a plain background if you can. You can pick up to {MAX_BATCH} at once.
          </Text>
        }
        renderItem={({ item }) => (
          <View style={styles.tile}>
            <Image source={{ uri: item.uri }} style={styles.image} />
            <Text style={[styles.status, item.status === 'failed' && { color: colors.danger }]} numberOfLines={2}>
              {item.status === 'waiting' ? '' : item.status === 'uploading' ? 'Uploading...' : item.status === 'done' ? 'Added' : item.error}
            </Text>
          </View>
        )}
      />

      <View style={styles.footer}>
        <ErrorText error={pickError} />
        <View style={styles.buttons}>
          <Button title="Take photo" variant="secondary" onPress={takePhoto} disabled={running} style={styles.flex} />
          <Button title="From library" variant="secondary" onPress={chooseFromLibrary} disabled={running} style={styles.flex} />
        </View>
        {allDone ? (
          <Button title="Done" onPress={() => router.back()} />
        ) : (
          <Button
            title={entries.length ? `Add ${pending} item${pending === 1 ? '' : 's'}` : 'Add items'}
            onPress={uploadAll}
            loading={running}
            disabled={pending === 0}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  grid: { padding: 12, gap: 12 },
  row: { gap: 12 },
  tile: { flex: 1, maxWidth: '31%' },
  image: { aspectRatio: 3 / 4, borderRadius: 10, backgroundColor: colors.surface },
  status: { fontSize: 12, color: colors.muted, marginTop: 4 },
  hint: { color: colors.muted, textAlign: 'center', marginTop: 40, paddingHorizontal: 24 },
  footer: { padding: 12, gap: 12, borderTopWidth: 1, borderColor: colors.border },
  buttons: { flexDirection: 'row', gap: 12 },
  flex: { flex: 1 },
});
