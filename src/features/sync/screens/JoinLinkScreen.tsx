import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator } from 'react-native';

import { Screen } from '@/shared/ui/Screen';
import { useTheme } from '@/shared/ui/theme';

import { householdActions } from '../hooks/useAccount';

/** Opened by an invite link (sidecart://join?code=…): keeps the code, then shows the account screen. */
export default function JoinLinkScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { code } = useLocalSearchParams<{ code?: string }>();
  useEffect(() => {
    const go = () => router.replace('/account');
    if (code) void householdActions.setPendingInvite(code).then(go, go);
    else go();
  }, [code, router]);
  return (
    <Screen>
      <ActivityIndicator color={colors.primary} />
    </Screen>
  );
}
