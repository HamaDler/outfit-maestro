import { Link } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Button, StyleSheet, Text, TextInput, View } from 'react-native';
import { authClient } from '../../lib/auth-client';

type Mode = 'sign-in' | 'sign-up';

export default function SignInScreen() {
  const [mode, setMode] = useState<Mode>('sign-in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    setSubmitting(true);
    setError(null);
    // Better Auth's client returns { data, error } instead of throwing. On
    // success it stores the session; useSession() in _layout.tsx updates,
    // and Stack.Protected swaps this screen for the wardrobe.
    const { error } =
      mode === 'sign-up'
        ? await authClient.signUp.email({ name: name.trim(), email: email.trim(), password })
        : await authClient.signIn.email({ email: email.trim(), password });
    setSubmitting(false);
    if (error) setError(error.message ?? 'Something went wrong');
  }

  return (
    <View style={styles.screen}>
      {mode === 'sign-up' && (
        <TextInput style={styles.input} placeholder="Name" value={name} onChangeText={setName} autoComplete="name" />
      )}
      <TextInput
        style={styles.input}
        placeholder="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
      />
      <TextInput
        style={styles.input}
        placeholder="Password (8+ characters)"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
      />

      {error && <Text style={styles.error}>{error}</Text>}

      {submitting ? (
        <ActivityIndicator />
      ) : (
        <Button title={mode === 'sign-up' ? 'Create account' : 'Sign in'} onPress={submit} />
      )}

      <Text style={styles.switch} onPress={() => setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}>
        {mode === 'sign-in' ? 'No account? Create one' : 'Have an account? Sign in'}
      </Text>

      <Link href="/health" style={styles.switch}>
        API status
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 12, justifyContent: 'center' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 12, fontSize: 16 },
  error: { color: 'crimson' },
  switch: { color: '#2563eb', textAlign: 'center', marginTop: 8, fontSize: 16 },
});
