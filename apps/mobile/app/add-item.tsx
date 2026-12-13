import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CATEGORIES,
  type Category,
  createClothingItemSchema,
  SEASONS,
  type Season,
} from '@wardrobe/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { Button, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { createItem, ITEMS_QUERY_KEY } from '../lib/api';

type FieldErrors = Partial<Record<'name' | 'category' | 'color' | 'season', string>>;

export default function AddItemScreen() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Category | null>(null);
  const [color, setColor] = useState('');
  const [season, setSeason] = useState<Season | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const mutation = useMutation({
    mutationFn: createItem,
    onSuccess: async () => {
      // Mark the cached list as stale so it refetches and shows the new item.
      await queryClient.invalidateQueries({ queryKey: ITEMS_QUERY_KEY });
      router.back();
    },
  });

  function submit() {
    // Same schema the API validates with: catch mistakes before sending.
    // The API still validates too, since it can't trust any client.
    const result = createClothingItemSchema.safeParse({ name, category, color, season });
    if (!result.success) {
      const errors: FieldErrors = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0] as keyof FieldErrors;
        errors[field] ??= field === 'category' ? 'Pick a category' : issue.message;
      }
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    mutation.mutate(result.data);
  }

  return (
    <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
      <Text style={styles.label}>Name</Text>
      <TextInput
        style={styles.input}
        value={name}
        onChangeText={setName}
        placeholder="e.g. Navy oxford shirt"
      />
      {fieldErrors.name && <Text style={styles.error}>{fieldErrors.name}</Text>}

      <Text style={styles.label}>Category</Text>
      <Chips options={CATEGORIES} value={category} onChange={setCategory} />
      {fieldErrors.category && <Text style={styles.error}>{fieldErrors.category}</Text>}

      <Text style={styles.label}>Color</Text>
      <TextInput style={styles.input} value={color} onChangeText={setColor} placeholder="e.g. navy" />
      {fieldErrors.color && <Text style={styles.error}>{fieldErrors.color}</Text>}

      <Text style={styles.label}>Season (optional)</Text>
      {/* Tapping the selected season again clears it. */}
      <Chips options={SEASONS} value={season} onChange={(s) => setSeason(s === season ? null : s)} />

      {mutation.error && <Text style={styles.error}>{mutation.error.message}</Text>}

      <View style={styles.submit}>
        <Button
          title={mutation.isPending ? 'Saving…' : 'Save'}
          onPress={submit}
          disabled={mutation.isPending}
        />
      </View>
    </ScrollView>
  );
}

/** A row of tappable options; generic so it works for any string union. */
function Chips<T extends string>(props: {
  options: readonly T[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.chips}>
      {props.options.map((option) => {
        const selected = option === props.value;
        return (
          <Pressable
            key={option}
            onPress={() => props.onChange(option)}
            style={[styles.chip, selected && styles.chipSelected]}
          >
            <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
              {option.replace('_', ' ')}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { padding: 16, gap: 8 },
  label: { fontSize: 15, fontWeight: '600', marginTop: 8 },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  error: { color: 'crimson' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#ccc',
  },
  chipSelected: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  chipText: { textTransform: 'capitalize' },
  chipTextSelected: { color: 'white' },
  submit: { marginTop: 16 },
});
