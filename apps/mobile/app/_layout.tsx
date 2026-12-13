import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';

export default function RootLayout() {
  // useState keeps one QueryClient (the cache) for the app's lifetime,
  // even if this component re-renders.
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      {/* Each Stack.Screen's name is a file in app/ (index.tsx -> "index"). */}
      <Stack>
        <Stack.Screen name="index" options={{ title: 'Wardrobe' }} />
        <Stack.Screen name="add-item" options={{ title: 'Add item', presentation: 'modal' }} />
        <Stack.Screen name="health" options={{ title: 'API status' }} />
      </Stack>
    </QueryClientProvider>
  );
}
