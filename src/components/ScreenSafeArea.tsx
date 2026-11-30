import type { ComponentProps } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';

type ScreenSafeAreaProps = ComponentProps<typeof SafeAreaView>;

export function ScreenSafeArea(props: ScreenSafeAreaProps) {
  return <SafeAreaView {...props} />;
}
