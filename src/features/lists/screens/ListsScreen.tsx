import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { FeatureGate } from '@/features/levels/components/FeatureGate';
import { useStartRunContext } from '@/features/run/hooks/useStartRun';
import { errorCode } from '@/shared/lib/errors';
import { Icon, Tile } from '@/shared/ui/icons';
import { AppText, Button, Card, Chip, Field, Row } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { radius, spacing, TOUCH, useTheme } from '@/shared/ui/theme';

import { useListActions, useLists } from '../hooks/useLists';

export default function ListsScreen() {
  return (
    <FeatureGate feature="shoppingLists">
      <Lists />
    </FeatureGate>
  );
}

function Lists() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const lists = useLists();
  const stores = useStartRunContext();
  const actions = useListActions();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [storeId, setStoreId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!lists.data) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }
  const pickedStore = storeId ?? stores.data?.defaultStoreId ?? null;

  const create = async () => {
    setBusy(true);
    try {
      const id = await actions.createList(name, pickedStore);
      setCreating(false);
      setName('');
      router.push({ pathname: '/lists/[listId]', params: { listId: id } });
    } catch (e) {
      setError(t(`errors.${errorCode(e)}`));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      testID="lists"
      footer={
        !creating ? (
          <Button
            testID="new-list"
            variant="go"
            icon="plus"
            label={t('lists.new')}
            onPress={() => setCreating(true)}
          />
        ) : null
      }
    >
      {creating ? (
        <Card>
          <AppText variant="heading" accessibilityRole="header">
            {t('lists.new')}
          </AppText>
          <Field
            testID="list-name-input"
            label={t('lists.name')}
            placeholder={t('lists.namePlaceholder')}
            value={name}
            onChangeText={(v) => {
              setName(v);
              setError(null);
            }}
            maxLength={60}
            error={error}
            autoFocus
          />
          <AppText variant="caption" muted>
            {t('lists.store')}
          </AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Row>
              {(stores.data?.stores ?? []).map((s) => (
                <Chip
                  key={s.id}
                  icon="pin"
                  label={s.name}
                  selected={s.id === pickedStore}
                  onPress={() => setStoreId(s.id)}
                />
              ))}
            </Row>
          </ScrollView>
          <Button
            testID="list-create"
            label={t('lists.save')}
            loading={busy}
            onPress={() => void create()}
          />
          <Button variant="ghost" label={t('goals.cancel')} onPress={() => setCreating(false)} />
        </Card>
      ) : null}

      {lists.data.length === 0 && !creating ? (
        <Card style={{ alignItems: 'center' }}>
          <Tile name="list" color={colors.accent.blue} size={56} />
          <AppText muted center>
            {t('lists.empty')}
          </AppText>
        </Card>
      ) : null}

      {lists.data.map((l) => (
        <Pressable
          key={l.id}
          testID={`list-${l.id}`}
          onPress={() => router.push({ pathname: '/lists/[listId]', params: { listId: l.id } })}
          accessibilityRole="button"
          accessibilityLabel={`${l.name}. ${t('lists.items', { count: l.itemCount })}${
            l.storeName ? `. ${l.storeName}` : ''
          }`}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.md,
            minHeight: TOUCH + 8,
            padding: spacing.md,
            borderRadius: radius.lg,
            borderWidth: 2,
            borderBottomWidth: pressed ? 2 : 4,
            marginTop: pressed ? 2 : 0,
            borderColor: colors.border,
            backgroundColor: colors.surface,
          })}
        >
          <Tile name="list" color={colors.accent.blue} size={40} />
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="label" numberOfLines={1}>
              {l.name}
            </AppText>
            <AppText variant="caption" muted numberOfLines={1}>
              {t('lists.items', { count: l.itemCount })}
              {l.storeName ? ` · ${l.storeName}` : ''}
            </AppText>
          </View>
          <Icon name="chev" size={20} color={colors.textMuted} />
        </Pressable>
      ))}
    </Screen>
  );
}
