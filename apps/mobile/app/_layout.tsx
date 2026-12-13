import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';

export default function RootLayout() {
  // useState keeps one QueryClient (the cache) for the app's lifetime,
  // even if this component re-renders.
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <Stack screenOptions={{ title: 'Wardrobe' }} />
    </QueryClientProvider>
  );
}
