import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';
import { colors } from '../../lib/ui';

type IconName = ComponentProps<typeof Ionicons>['name'];
// The tab bar passes its tint colors, which are strings here; React Native's
// wider ColorValue type also allows numbers, which the icon doesn't accept.
const icon =
  (name: IconName) =>
  ({ color, size }: { color: ColorValue; size: number }) => <Ionicons name={name} color={color as string} size={size} />;

/** The bottom tab bar. Each Tabs.Screen is a file in this folder. */
export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: colors.primary }}>
      <Tabs.Screen name="index" options={{ title: 'Wardrobe', tabBarIcon: icon('shirt-outline') }} />
      <Tabs.Screen name="suggest" options={{ title: 'Suggest', tabBarIcon: icon('sparkles-outline') }} />
      <Tabs.Screen name="saved" options={{ title: 'Saved', tabBarIcon: icon('star-outline') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('person-outline') }} />
    </Tabs>
  );
}
