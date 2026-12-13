import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { ApiError } from '../lib/api';
import { authClient } from '../lib/auth-client';

export default function RootLayout() {
  // useState keeps one QueryClient (the cache) for the app's lifetime,
  // even if this component re-renders.
  const [queryClient] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({
          // The stored session can go stale (expired, or deleted on the
          // server). Any 401 from our API means "not signed in anymore", so
          // clear the local session, which sends the user to sign-in.
          onError: (error) => {
            if (error instanceof ApiError && error.status === 401) void authClient.signOut();
          },
        }),
      }),
  );

  // Reads the session saved in SecureStore, then confirms it with the server.
  const { data: session, isPending } = authClient.useSession();

  if (isPending) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  const signedIn = Boolean(session);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Each Stack.Screen's name is a file in app/ (index.tsx -> "index"). */}
      <Stack>
        {/* Stack.Protected: these screens only exist while `guard` is true.
            When it flips (sign-in / sign-out), the router moves to the first
            screen that is allowed. This is UX only; the real protection is
            the API's AuthGuard, which a modified app can't bypass. */}
        <Stack.Protected guard={signedIn}>
          {/* The tab bar is one screen of this stack; detail screens push over it. */}
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="add-item" options={{ title: 'Add items', presentation: 'modal' }} />
          <Stack.Screen name="item/[id]" options={{ title: 'Item' }} />
          <Stack.Screen name="outfit/[id]" options={{ title: 'Outfit' }} />
          <Stack.Screen name="build" options={{ title: 'Build an outfit' }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          {/* In a group so it sorts before "health": signed out, the router falls back to the
              first unguarded screen in sort order, and groups sort first. */}
          <Stack.Screen name="(auth)/sign-in" options={{ title: 'Sign in' }} />
        </Stack.Protected>
        <Stack.Screen name="health" options={{ title: 'API status' }} />
      </Stack>
    </QueryClientProvider>
  );
}
