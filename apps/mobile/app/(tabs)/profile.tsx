import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FITS, type Fit, type StyleProfile } from '@wardrobe/shared';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  addBodyPhoto,
  deleteBodyPhoto,
  fetchBodyPhotos,
  fetchMe,
  fetchStyleProfile,
  makeDefaultBodyPhoto,
  queryKeys,
  saveStyleProfile,
  updateMe,
} from '../../lib/api';
import { authClient } from '../../lib/auth-client';
import { Button, ChoiceRow, colors, ErrorText, Section, styles as ui } from '../../lib/ui';

const LEVELS = [1, 2, 3, 4, 5] as const;
const toList = (text: string) => text.split(',').map((s) => s.trim()).filter(Boolean);

export default function ProfileScreen() {
  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <CitySection />
      <StyleSection />
      <BodyPhotosSection />
      <View style={styles.footer}>
        <Text style={styles.link} onPress={() => router.push('/health')}>
          API status
        </Text>
        {/* Deletes the session on the server and in SecureStore. */}
        <Text style={styles.link} onPress={() => void authClient.signOut()}>
          Sign out
        </Text>
      </View>
    </ScrollView>
  );
}

function CitySection() {
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: queryKeys.me, queryFn: fetchMe });
  const [city, setCity] = useState('');
  useEffect(() => setCity(me.data?.city ?? ''), [me.data?.city]);
  const save = useMutation({
    mutationFn: () => updateMe({ city: city.trim() || null }),
    onSuccess: (updated) => queryClient.setQueryData(queryKeys.me, updated),
  });

  return (
    <Section title={me.data ? `Signed in as ${me.data.email}` : 'Account'}>
      <Text style={ui.muted}>Your city, for the weather when location is off.</Text>
      <View style={styles.inline}>
        <TextInput style={[ui.input, styles.flex]} value={city} onChangeText={setCity} placeholder="e.g. Stockholm" />
        <Button title="Save" onPress={() => save.mutate()} loading={save.isPending} disabled={city.trim() === (me.data?.city ?? '')} />
      </View>
      <ErrorText error={save.error} />
    </Section>
  );
}

type Draft = Omit<StyleProfile, 'summary' | 'updatedAt' | 'avoidColors' | 'favColors'> & {
  avoidColors: string;
  favColors: string;
};

function StyleSection() {
  const queryClient = useQueryClient();
  const profile = useQuery({ queryKey: queryKeys.styleProfile, queryFn: fetchStyleProfile });
  const [draft, setDraft] = useState<Draft | null>(null);
  useEffect(() => {
    if (!profile.data) return;
    const { summary: _s, updatedAt: _u, ...p } = profile.data;
    setDraft({ ...p, avoidColors: p.avoidColors.join(', '), favColors: p.favColors.join(', ') });
  }, [profile.data]);

  const save = useMutation({
    mutationFn: (d: Draft) =>
      saveStyleProfile({ ...d, avoidColors: toList(d.avoidColors), favColors: toList(d.favColors) }),
    onSuccess: (updated) => queryClient.setQueryData(queryKeys.styleProfile, updated),
  });

  if (!draft) return <ActivityIndicator />;
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft({ ...draft, [key]: value });
  // Tapping the selected chip again clears the choice.
  const toggle = <T,>(current: T | null, value: T) => (current === value ? null : value);

  return (
    <Section title="Your style">
      <TextInput
        style={[ui.input, styles.multiline]}
        value={draft.rawText}
        onChangeText={(v) => set('rawText', v)}
        placeholder="Describe your style in your own words: what you like, what you never wear, where you usually go..."
        multiline
        maxLength={2000}
      />
      {profile.data?.summary && <Text style={ui.muted}>How the stylist reads it: {profile.data.summary}</Text>}

      <Text style={ui.sectionTitle}>Favorite colors</Text>
      <TextInput style={ui.input} value={draft.favColors} onChangeText={(v) => set('favColors', v)} placeholder="navy, white" autoCapitalize="none" />
      <Text style={ui.sectionTitle}>Never these colors</Text>
      <TextInput style={ui.input} value={draft.avoidColors} onChangeText={(v) => set('avoidColors', v)} placeholder="orange" autoCapitalize="none" />

      <Text style={ui.sectionTitle}>Fit</Text>
      <ChoiceRow options={FITS} value={draft.fit} onChange={(f: Fit) => set('fit', toggle(draft.fit, f))} />
      <Text style={ui.sectionTitle}>Formality range (1 casual - 5 formal)</Text>
      <View style={styles.inline}>
        <Text style={ui.muted}>From</Text>
        <ChoiceRow options={LEVELS} value={draft.minFormality} onChange={(v) => set('minFormality', toggle(draft.minFormality, v))} />
      </View>
      <View style={styles.inline}>
        <Text style={ui.muted}>To   </Text>
        <ChoiceRow options={LEVELS} value={draft.maxFormality} onChange={(v) => set('maxFormality', toggle(draft.maxFormality, v))} />
      </View>
      {draft.neverItemIds.length > 0 && (
        <Text style={ui.muted}>{draft.neverItemIds.length} item(s) are never suggested (change it on each item).</Text>
      )}

      <Button title="Save style" onPress={() => save.mutate(draft)} loading={save.isPending} />
      <ErrorText error={save.error} />
    </Section>
  );
}

function BodyPhotosSection() {
  const queryClient = useQueryClient();
  const photos = useQuery({ queryKey: queryKeys.bodyPhotos, queryFn: fetchBodyPhotos });
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.bodyPhotos });
  const add = useMutation({ mutationFn: addBodyPhoto, onSuccess: refresh });
  const makeDefault = useMutation({ mutationFn: makeDefaultBodyPhoto, onSuccess: refresh });
  const remove = useMutation({ mutationFn: deleteBodyPhoto, onSuccess: refresh });

  async function pick() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (!result.canceled) add.mutate({ uri: result.assets[0].uri, mimeType: result.assets[0].mimeType });
  }

  function options(id: string) {
    Alert.alert('Body photo', undefined, [
      { text: 'Use for try-on', onPress: () => makeDefault.mutate(id) },
      { text: 'Delete', style: 'destructive', onPress: () => remove.mutate(id) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  return (
    <Section title="Body photos (for try-on)">
      <Text style={ui.muted}>A full-body photo, standing, facing the camera, in fitted clothes. Only you can see it.</Text>
      <ScrollView horizontal contentContainerStyle={styles.photoRow}>
        {photos.data?.map((p) => (
          <Pressable key={p.id} onPress={() => options(p.id)}>
            <Image source={{ uri: p.imageUrl }} style={[styles.photo, p.isDefault && styles.photoDefault]} />
            {p.isDefault && <Text style={styles.defaultTag}>Default</Text>}
          </Pressable>
        ))}
      </ScrollView>
      <Button title="Add body photo" variant="secondary" onPress={pick} loading={add.isPending} />
      <ErrorText error={photos.error ?? add.error ?? makeDefault.error ?? remove.error} />
    </Section>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 28, paddingBottom: 48 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  multiline: { minHeight: 100, textAlignVertical: 'top' },
  photoRow: { gap: 10 },
  photo: { width: 90, aspectRatio: 3 / 4, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 2, borderColor: 'transparent' },
  photoDefault: { borderColor: colors.accent },
  defaultTag: { fontSize: 12, color: colors.accent, textAlign: 'center', marginTop: 4 },
  footer: { flexDirection: 'row', justifyContent: 'space-between' },
  link: { color: colors.accent, fontSize: 16 },
});
