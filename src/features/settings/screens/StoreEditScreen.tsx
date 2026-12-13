import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert } from 'react-native';

import { errorCode } from '@/shared/lib/errors';
import { logger } from '@/shared/lib/logger';
import { useSettings } from '@/shared/state/settingsStore';
import { Button, Row } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { useTheme } from '@/shared/ui/theme';

import { StoreForm, useStoreForm, type StoreFormValue } from '../components/StoreForm';
import { useSettingsActions, useStore } from '../hooks/useSettingsActions';

function Editor({
  storeId,
  initial,
  isDefault,
}: {
  storeId: string | null;
  initial: StoreFormValue;
  isDefault: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const actions = useSettingsActions();
  const form = useStoreForm(initial);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const value = form.submit();
    if (!value) return;
    setBusy(true);
    try {
      if (storeId) await actions.updateStore(storeId, value);
      else await actions.createStore(value);
      router.back();
    } catch (e) {
      logger.error('Save store failed', e);
      Alert.alert(t(`errors.${errorCode(e)}`));
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    if (!storeId) return;
    Alert.alert(t('common.delete'), t('store.deleteConfirm', { name: initial.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () =>
          actions
            .deleteStore(storeId)
            .then(() => router.back())
            .catch((e: unknown) => Alert.alert(t(`errors.${errorCode(e)}`))),
      },
    ]);
  };

  return (
    <Screen
      footer={
        <>
          <Button
            testID="store-save"
            variant="go"
            icon="check"
            label={t('common.save')}
            loading={busy}
            onPress={() => void save()}
          />
          {storeId ? (
            <Row>
              {!isDefault ? (
                <Button
                  variant="secondary"
                  icon="crown"
                  label={t('store.makeDefault')}
                  style={{ flex: 1 }}
                  onPress={() => void actions.setDefaultStore(storeId).then(() => router.back())}
                />
              ) : null}
              <Button
                variant="ghost"
                icon="trash"
                label={t('common.delete')}
                style={{ flex: 1 }}
                onPress={remove}
              />
            </Row>
          ) : null}
        </>
      }
    >
      <Stack.Screen options={{ title: storeId ? t('store.editStore') : t('store.addStore') }} />
      <StoreForm form={form} />
    </Screen>
  );
}

export default function StoreEditScreen() {
  const { storeId } = useLocalSearchParams<{ storeId?: string }>();
  const { colors } = useTheme();
  const { currency } = useSettings();
  const store = useStore(storeId ?? null);

  if (storeId && !store.data) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }
  const isPhp = currency === 'PHP';
  const initial: StoreFormValue = store.data
    ? {
        name: store.data.name,
        taxRateBps: store.data.taxRateBps,
        taxIncluded: store.data.taxIncluded,
      }
    : { name: '', taxRateBps: isPhp ? 1200 : 0, taxIncluded: isPhp };
  return (
    <Editor
      storeId={storeId ?? null}
      initial={initial}
      isDefault={store.data?.isDefault ?? false}
    />
  );
}
