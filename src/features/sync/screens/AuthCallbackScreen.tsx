import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator } from 'react-native';

import { errorCode } from '@/shared/lib/errors';
import { AppText, Banner, Button } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { useTheme } from '@/shared/ui/theme';

import { completeEmailLink } from '../services/authService';

/** Opened by the link in the sign-in email: sidecart://auth-callback?code=… */
export default function AuthCallbackScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ code?: string; error_description?: string }>();
  const [failure, setFailure] = useState<string | null>(null);
  const error = params.code ? failure : t('errors.codeInvalid');

  useEffect(() => {
    if (!params.code) return;
    completeEmailLink(params.code)
      .then(() => router.replace('/account'))
      .catch((e: unknown) => setFailure(t(`errors.${errorCode(e)}`)));
  }, [params.code, router, t]);

  return (
    <Screen testID="auth-callback-screen">
      {error ? (
        <>
          <Banner tone="red" icon="info" message={error} />
          <Button label={t('account.backToSignIn')} onPress={() => router.replace('/account')} />
        </>
      ) : (
        <>
          <ActivityIndicator color={colors.primary} />
          <AppText muted>{t('account.signingIn')}</AppText>
        </>
      )}
    </Screen>
  );
}
