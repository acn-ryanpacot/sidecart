import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator } from 'react-native';

import { useDashboard } from '@/features/dashboard/hooks/useDashboard';
import { useRunDetail } from '@/features/history/hooks/useHistory';
import { useMoney } from '@/shared/hooks/useMoney';
import { AppText, Button, Card } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { useTheme } from '@/shared/ui/theme';

/** Checkout result. Reads from the database, so it survives a reload. */
export default function ResultScreen() {
  const { runId } = useLocalSearchParams<{ runId: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const detail = useRunDetail(runId);
  const dash = useDashboard();
  const money = useMoney(detail.data?.run.currency);

  if (!detail.data || !dash.data) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }

  const { run } = detail.data;
  const savings = run.savingsMinor ?? 0;
  const credited = run.creditedSavingsMinor ?? 0;
  const under = savings >= 0;
  const lifetime = dash.data.lifetimeMinor;

  return (
    <Screen
      testID="result-screen"
      footer={
        <Button
          testID="result-home"
          label={t('result.home')}
          onPress={() => router.dismissTo('/')}
        />
      }
    >
      <Card>
        <AppText variant="label" muted>
          {under ? t('result.saved') : t('result.over')}
        </AppText>
        <AppText
          testID="result-savings"
          variant="display"
          color={under ? colors.positive : colors.negative}
          adjustsFontSizeToFit
          numberOfLines={1}
        >
          {under ? '▲ ' : '▼ '}
          {money(Math.abs(savings))}
        </AppText>
        <AppText>{under ? t('result.underBudget') : t('result.overBudget')}</AppText>
        {credited < savings ? (
          <AppText variant="caption" muted>
            {t('result.capped', { amount: money(credited) })}
          </AppText>
        ) : null}
      </Card>
      <Card>
        <AppText variant="label" muted>
          {t('result.lifetime')}
        </AppText>
        <AppText
          testID="result-lifetime"
          variant="title"
          color={lifetime < 0 ? colors.negative : colors.text}
        >
          {money(lifetime)}
        </AppText>
        <AppText variant="caption" muted>
          {t('result.lifetimeChange', { amount: money(lifetime - credited) })}
        </AppText>
      </Card>
    </Screen>
  );
}
