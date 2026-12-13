import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { parseMoneyInput } from '@/domain/money';
import { formatDate } from '@/shared/format';
import { useMoney } from '@/shared/hooks/useMoney';
import { deviceTimeZone } from '@/shared/lib/clock';
import { errorCode } from '@/shared/lib/errors';
import { haptics } from '@/shared/lib/haptics';
import { useSettings } from '@/shared/state/settingsStore';
import { Tile } from '@/shared/ui/icons';
import { AppText, Button, Card, Divider, Field, Pill, ProgressBar } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { spacing, useTheme } from '@/shared/ui/theme';

import { FeatureGate } from '../components/FeatureGate';
import { goalActions, useEngagement, useGoalHistory } from '../hooks/useEngagement';

export default function GoalsScreen() {
  return (
    <FeatureGate feature="savingsGoals">
      <Goals />
    </FeatureGate>
  );
}

function Goals() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const money = useMoney();
  const { currency, locale } = useSettings();
  const engagement = useEngagement();
  const history = useGoalHistory();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!engagement.data) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }
  const goal = engagement.data.goal;
  const showForm = editing || !goal;

  const save = async () => {
    const parsed = parseMoneyInput(target, currency);
    if (!parsed.ok) {
      setError(t(`money.${parsed.error}`));
      return;
    }
    setBusy(true);
    try {
      await goalActions.createGoal(name, parsed.value);
      haptics.success();
      setEditing(false);
      setName('');
      setTarget('');
      setError(null);
    } catch (e) {
      setError(t(`errors.${errorCode(e)}`));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen testID="goals">
      <AppText muted>{t('goals.intro')}</AppText>
      {goal ? (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <Tile name="target" color={colors.accent.green} size={44} />
            <View style={{ flex: 1 }}>
              <AppText variant="caption" muted>
                {t('goals.active')}
              </AppText>
              <AppText testID="goal-name" variant="heading">
                {goal.name}
              </AppText>
            </View>
          </View>
          <ProgressBar
            valueBps={goal.progress.progressBps}
            color={colors.accent.green}
            height={18}
            accessibilityLabel={t('goals.progress', {
              saved: money(goal.progress.savedMinor),
              target: money(goal.targetMinor),
            })}
          />
          <AppText testID="goal-progress" variant="label">
            {t('goals.progress', {
              saved: money(goal.progress.savedMinor),
              target: money(goal.targetMinor),
            })}
          </AppText>
          <AppText variant="caption" muted>
            {t('goals.toGo', {
              amount: money(Math.max(0, goal.targetMinor - goal.progress.savedMinor)),
            })}
            {' · '}
            {t('goals.runsSince', { count: goal.runsSince })}
          </AppText>
          {!editing ? (
            <Button
              testID="goal-replace"
              variant="secondary"
              label={t('goals.replace')}
              onPress={() => setEditing(true)}
            />
          ) : null}
        </Card>
      ) : (
        <AppText muted>{t('goals.empty')}</AppText>
      )}

      {showForm ? (
        <Card>
          <AppText variant="heading" accessibilityRole="header">
            {goal ? t('goals.replace') : t('goals.new')}
          </AppText>
          {goal ? (
            <AppText variant="caption" muted>
              {t('goals.replaceNote')}
            </AppText>
          ) : null}
          <Field
            testID="goal-name-input"
            label={t('goals.name')}
            placeholder={t('goals.namePlaceholder')}
            value={name}
            onChangeText={(v) => {
              setName(v);
              setError(null);
            }}
            maxLength={60}
          />
          <Field
            testID="goal-target-input"
            label={t('goals.target')}
            placeholder={money(200_000)}
            value={target}
            onChangeText={(v) => {
              setTarget(v);
              setError(null);
            }}
            keyboardType="decimal-pad"
            error={error}
          />
          <Button
            testID="goal-save"
            variant="go"
            icon="target"
            label={t('goals.save')}
            loading={busy}
            onPress={() => void save()}
          />
          {goal ? (
            <Button variant="ghost" label={t('goals.cancel')} onPress={() => setEditing(false)} />
          ) : null}
        </Card>
      ) : null}

      {history.data && history.data.length > 0 ? (
        <Card>
          <AppText variant="heading" accessibilityRole="header">
            {t('goals.history')}
          </AppText>
          {history.data.map((g, i) => (
            <View key={g.id} style={{ gap: spacing.sm }}>
              {i > 0 ? <Divider /> : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                <View style={{ flex: 1 }}>
                  <AppText variant="label">{g.name}</AppText>
                  <AppText variant="caption" muted>
                    {money(g.targetMinor)}
                  </AppText>
                </View>
                {g.completedAt ? (
                  <Pill
                    tone="green"
                    icon="check"
                    label={t('goals.reached', {
                      date: formatDate(g.completedAt, deviceTimeZone(), locale),
                    })}
                  />
                ) : (
                  <Pill tone="grey" label={t('goals.setAside')} />
                )}
              </View>
            </View>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
