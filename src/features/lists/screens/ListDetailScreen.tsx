import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';

import { FeatureGate } from '@/features/levels/components/FeatureGate';
import { useStartRunContext } from '@/features/run/hooks/useStartRun';
import { useMoney } from '@/shared/hooks/useMoney';
import { errorCode } from '@/shared/lib/errors';
import { logger } from '@/shared/lib/logger';
import { Coin, Icon } from '@/shared/ui/icons';
import { AppText, Banner, Button, Card, Divider, Field } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { spacing, TOUCH, useTheme } from '@/shared/ui/theme';

import { useListActions, useListDetail } from '../hooks/useLists';
import { MAX_LIST_QUANTITY } from '../services/listsService';

export default function ListDetailScreen() {
  return (
    <FeatureGate feature="shoppingLists">
      <ListDetail />
    </FeatureGate>
  );
}

function IconButton({
  icon,
  label,
  onPress,
  disabled,
  testID,
}: {
  icon: 'plus' | 'minus' | 'trash' | 'up' | 'down';
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={{
        minWidth: TOUCH,
        minHeight: TOUCH,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Icon name={icon} size={22} color={icon === 'trash' ? colors.negative : colors.text} />
    </Pressable>
  );
}

function ListDetail() {
  const { listId } = useLocalSearchParams<{ listId: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const money = useMoney();
  const detail = useListDetail(listId);
  const ctx = useStartRunContext();
  const actions = useListActions();
  const [newItem, setNewItem] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);

  const run = (p: Promise<unknown>) =>
    p.catch((e: unknown) => {
      logger.error('List change failed', e);
      Alert.alert(t(`errors.${errorCode(e)}`));
    });

  if (!detail.data) {
    return (
      <Screen>
        {detail.loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <Banner tone="red" icon="info" message={t(`errors.${errorCode(detail.error)}`)} />
        )}
      </Screen>
    );
  }
  const list = detail.data;
  const activeRunId = ctx.data?.activeRunId ?? null;

  const add = async () => {
    try {
      await actions.addItem(list.id, newItem);
      setNewItem('');
      setError(null);
    } catch (e) {
      setError(t(`errors.${errorCode(e)}`));
    }
  };

  const remove = () =>
    Alert.alert(t('lists.delete'), t('lists.deleteConfirm'), [
      { text: t('goals.cancel'), style: 'cancel' },
      {
        text: t('lists.delete'),
        style: 'destructive',
        onPress: () => void run(actions.deleteList(list.id).then(() => router.back())),
      },
    ]);

  return (
    <Screen
      testID="list-detail"
      footer={
        !activeRunId && list.items.length > 0 ? (
          <Button
            testID="list-start-run"
            variant="go"
            icon="flag"
            label={t('lists.startRun')}
            onPress={() => router.push({ pathname: '/run/new', params: { listId: list.id } })}
          />
        ) : null
      }
    >
      <Stack.Screen options={{ title: list.name }} />
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Coin size={30} />
          <AppText
            testID="list-estimate"
            variant="title"
            accessibilityLabel={t('lists.estimateA11y', { amount: money(list.estimatedMinor) })}
            style={{ flex: 1 }}
          >
            {t('lists.estimate', { amount: money(list.estimatedMinor) })}
          </AppText>
        </View>
        <AppText variant="caption" muted>
          {list.storeName ?? t('lists.noStoreNote')}
          {' · '}
          {t('lists.items', { count: list.items.length })}
        </AppText>
        {list.storeName && list.unpricedCount > 0 ? (
          <AppText testID="list-unpriced" variant="caption" color={colors.tint.orange.ink}>
            {t('lists.unpriced', { count: list.unpricedCount })}
          </AppText>
        ) : null}
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Field
              testID="list-add-input"
              label={t('lists.addItem')}
              placeholder={t('lists.addPlaceholder')}
              value={newItem}
              onChangeText={(v) => {
                setNewItem(v);
                setError(null);
              }}
              onSubmitEditing={() => void add()}
              returnKeyType="done"
              maxLength={80}
              error={error}
            />
          </View>
        </View>
        <Button
          testID="list-add"
          variant="secondary"
          icon="plus"
          label={t('lists.add')}
          onPress={() => void add()}
        />
        {list.items.length > 1 ? (
          <Button
            testID="list-reorder"
            variant="ghost"
            icon={reordering ? 'check' : 'list'}
            label={reordering ? t('lists.reorderDone') : t('lists.reorder')}
            onPress={() => setReordering((r) => !r)}
          />
        ) : null}
        {list.items.map((item, i) => (
          <View key={item.id} style={{ gap: spacing.xs }}>
            {i > 0 ? <Divider /> : null}
            <View
              testID={`list-item-${i}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}
            >
              <View style={{ flex: 1 }}>
                <AppText variant="label" numberOfLines={2}>
                  {item.quantity > 1 ? `${item.quantity} × ` : ''}
                  {item.name}
                </AppText>
                <AppText variant="caption" muted>
                  {item.unitPriceMinor !== null
                    ? money(item.unitPriceMinor * item.quantity)
                    : item.byWeight
                      ? t('lists.byWeight')
                      : t('lists.noPrice')}
                </AppText>
              </View>
              {reordering ? (
                <>
                  <IconButton
                    testID={`list-up-${i}`}
                    icon="up"
                    label={t('lists.moveUp', { name: item.name })}
                    disabled={i === 0}
                    onPress={() => void run(actions.moveItem(item.id, -1))}
                  />
                  <IconButton
                    testID={`list-down-${i}`}
                    icon="down"
                    label={t('lists.moveDown', { name: item.name })}
                    disabled={i === list.items.length - 1}
                    onPress={() => void run(actions.moveItem(item.id, 1))}
                  />
                </>
              ) : (
                <>
                  <IconButton
                    icon="minus"
                    label={t('lists.decrease', { name: item.name })}
                    disabled={item.quantity <= 1}
                    onPress={() => void run(actions.setQuantity(item.id, item.quantity - 1))}
                  />
                  <IconButton
                    icon="plus"
                    label={t('lists.increase', { name: item.name })}
                    disabled={item.quantity >= MAX_LIST_QUANTITY}
                    onPress={() => void run(actions.setQuantity(item.id, item.quantity + 1))}
                  />
                  <IconButton
                    icon="trash"
                    label={t('lists.remove', { name: item.name })}
                    onPress={() => void run(actions.removeItem(item.id))}
                  />
                </>
              )}
            </View>
          </View>
        ))}
      </Card>

      <Button testID="list-delete" variant="ghost" label={t('lists.delete')} onPress={remove} />
    </Screen>
  );
}
