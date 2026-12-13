import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Button, Image, StyleSheet, Text, View } from 'react-native';
import { addItemFromPhoto, ITEMS_QUERY_KEY, type PickedPhoto } from '../lib/api';

// Shared picker options. quality < 1 re-encodes the photo as a JPEG, which
// also shrinks a 10 MB camera photo to a fraction of that.
const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7 };

export default function AddItemScreen() {
  const queryClient = useQueryClient();
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);

  const upload = useMutation({
    mutationFn: addItemFromPhoto,
    onSuccess: async () => {
      // Mark the items list as stale so it refetches with the new item.
      await queryClient.invalidateQueries({ queryKey: ITEMS_QUERY_KEY });
      router.back();
    },
  });

  async function takePhoto() {
    // The camera needs runtime permission; the photo library picker doesn't
    // on current Android/iOS (the OS shows its own picker).
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setPickError('Camera permission is needed to take a photo.');
      return;
    }
    handleResult(await ImagePicker.launchCameraAsync(PICKER_OPTIONS));
  }

  async function chooseFromLibrary() {
    handleResult(await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS));
  }

  function handleResult(result: ImagePicker.ImagePickerResult) {
    setPickError(null);
    if (result.canceled) return;
    const asset = result.assets[0];
    setPhoto({ uri: asset.uri, mimeType: asset.mimeType });
  }

  return (
    <View style={styles.screen}>
      {photo ? (
        <Image source={{ uri: photo.uri }} style={styles.preview} />
      ) : (
        <View style={[styles.preview, styles.placeholder]}>
          <Text style={styles.hint}>Photograph one item, on a plain background if you can.</Text>
        </View>
      )}

      <View style={styles.buttons}>
        <Button title="Take photo" onPress={takePhoto} disabled={upload.isPending} />
        <Button title="Choose from library" onPress={chooseFromLibrary} disabled={upload.isPending} />
      </View>

      {pickError && <Text style={styles.error}>{pickError}</Text>}
      {upload.error && <Text style={styles.error}>{upload.error.message}</Text>}

      {upload.isPending ? (
        <ActivityIndicator />
      ) : (
        <Button title="Save item" onPress={() => photo && upload.mutate(photo)} disabled={!photo} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 16 },
  preview: { width: '100%', aspectRatio: 3 / 4, borderRadius: 12, backgroundColor: '#eee' },
  placeholder: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  hint: { color: '#666', textAlign: 'center' },
  buttons: { flexDirection: 'row', justifyContent: 'space-around' },
  error: { color: 'crimson' },
});
