import { useMutation } from '@tanstack/react-query';
import { type GenerateOutfitsInput, type GenerateOutfitsResponse, MAX_MISSING_LIMIT, type Outfit } from '@wardrobe/shared';
import * as Location from 'expo-location';
import { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { generateOutfits } from '../../lib/api';
import { localDate, OutfitCard } from '../../lib/outfit-card';
import { Button, ChoiceRow, colors, ErrorText, Section, styles as ui } from '../../lib/ui';

const MODES = ['TODAY', 'PROMPT'] as const;
const DAYS = [0, 1, 2, 3, 4, 5, 6] as const;
const MISSING = Array.from({ length: MAX_MISSING_LIMIT + 1 }, (_, i) => i);

function dayLabel(offset: number): string {
  if (offset === 0) return 'Today';
  if (offset === 1) return 'Tomorrow';
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toLocaleDateString(undefined, { weekday: 'short' });
}

/**
 * Phone location for the forecast, if the user allows it. Returns undefined
 * otherwise, and the API then uses the city from the profile.
 */
async function currentLocation(): Promise<GenerateOutfitsInput['location']> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) return undefined;
  // A recent cached fix is instant and good enough for weather.
  const position =
    (await Location.getLastKnownPositionAsync({ maxAge: 60 * 60 * 1000 })) ??
    (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }));
  return { latitude: position.coords.latitude, longitude: position.coords.longitude };
}

export default function SuggestScreen() {
  const [mode, setMode] = useState<(typeof MODES)[number]>('TODAY');
  const [prompt, setPrompt] = useState('');
  const [note, setNote] = useState('');
  const [day, setDay] = useState(0);
  const [maxMissing, setMaxMissing] = useState(0);
  const [useLocation, setUseLocation] = useState(true);
  const [result, setResult] = useState<GenerateOutfitsResponse | null>(null);

  const generate = useMutation({
    mutationFn: async (better: boolean) =>
      generateOutfits({
        mode,
        prompt: mode === 'PROMPT' ? prompt.trim() : undefined,
        note: note.trim() || undefined,
        targetDate: localDate(day),
        maxMissing,
        better,
        location: useLocation ? await currentLocation().catch(() => undefined) : undefined,
      }),
    onSuccess: setResult,
  });

  const replace = (updated: Outfit) =>
    setResult((r) => (r ? { ...r, outfits: r.outfits.map((o) => (o.id === updated.id ? updated : o)) } : r));
  const canGenerate = mode === 'TODAY' || prompt.trim().length > 0;

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ChoiceRow
        options={MODES}
        value={mode}
        onChange={setMode}
        label={(m) => (m === 'TODAY' ? 'What to wear' : 'For an occasion')}
      />
      {mode === 'PROMPT' && (
        <TextInput
          style={ui.input}
          value={prompt}
          onChangeText={setPrompt}
          placeholder="e.g. business meeting, beach wedding, first date"
          maxLength={500}
        />
      )}

      <Section title="When">
        <ChoiceRow options={DAYS} value={day} onChange={setDay} label={dayLabel} />
      </Section>

      <Section title="Items you don't own (to buy)">
        <ChoiceRow options={MISSING} value={maxMissing} onChange={setMaxMissing} label={(n) => (n === 0 ? 'None' : `Up to ${n}`)} />
      </Section>

      <TextInput
        style={ui.input}
        value={note}
        onChangeText={setNote}
        placeholder="Anything for this time? (optional, e.g. something bold)"
        maxLength={300}
      />

      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Use my location for weather</Text>
        <Switch value={useLocation} onValueChange={setUseLocation} />
      </View>

      <Button
        title={result ? 'Try again' : 'Suggest outfits'}
        onPress={() => generate.mutate(false)}
        loading={generate.isPending && !generate.variables}
        disabled={!canGenerate || generate.isPending}
      />
      {result?.usedModel && (
        <Button
          title="Try again, better (slower, costs more)"
          variant="secondary"
          onPress={() => generate.mutate(true)}
          loading={generate.isPending && generate.variables === true}
          disabled={generate.isPending}
        />
      )}
      <ErrorText error={generate.error} />

      {result && (
        <View style={styles.results}>
          <Text style={ui.muted}>
            {result.weather
              ? `${result.weather.place ?? 'Weather'}: ${result.weather.tempMinC}° to ${result.weather.tempMaxC}°C, ${result.weather.description}`
              : 'No forecast for this day: set your city in Profile, or allow location.'}
          </Text>
          {result.outfits.map((o) => (
            <OutfitCard key={o.id} outfit={o} onChange={replace} />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16, paddingBottom: 48 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  switchLabel: { fontSize: 15, color: colors.primary },
  results: { gap: 12, marginTop: 8 },
});
