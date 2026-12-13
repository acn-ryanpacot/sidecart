import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, ScrollView, View } from 'react-native';

import { useStores } from '@/features/settings/hooks/useSettingsActions';
import { formatMonth } from '@/shared/format';
import { errorCode } from '@/shared/lib/errors';
import { useSettings } from '@/shared/state/settingsStore';
import { AppText, Button, Chip, Divider, Row } from '@/shared/ui/primitives';
import { spacing, useTheme } from '@/shared/ui/theme';

import { RunRow } from '../components/RunRow';
import { useHistory, useHistoryMonths } from '../hooks/useHistory';

export default function HistoryScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const { locale } = useSettings();
  const [storeId, setStoreId] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const stores = useStores();
  const months = useHistoryMonths();
  const { rows, loading, error, hasMore, loadMore } = useHistory(storeId, month);

  return (
    <FlatList
      testID="history-list"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm }}
      contentInsetAdjustmentBehavior="automatic"
      data={rows}
      keyExtractor={(r) => r.id}
      ItemSeparatorComponent={Divider}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={
        <View style={{ gap: spacing.sm, marginBottom: spacing.sm }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Row>
              <Chip
                label={t('history.allStores')}
                selected={storeId === null}
                onPress={() => setStoreId(null)}
              />
              {(stores.data ?? []).map((s) => (
                <Chip
                  key={s.id}
                  icon="pin"
                  label={s.name}
                  selected={storeId === s.id}
                  onPress={() => setStoreId(s.id)}
                />
              ))}
            </Row>
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Row>
              <Chip
                label={t('history.allMonths')}
                selected={month === null}
                onPress={() => setMonth(null)}
              />
              {(months.data ?? []).map((m) => (
                <Chip
                  key={m}
                  icon="calendar"
                  label={formatMonth(m, locale)}
                  selected={month === m}
                  onPress={() => setMonth(m)}
                />
              ))}
            </Row>
          </ScrollView>
        </View>
      }
      ListEmptyComponent={
        loading ? undefined : (
          <AppText muted>{error ? t(`errors.${errorCode(error)}`) : t('history.empty')}</AppText>
        )
      }
      ListFooterComponent={
        loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : hasMore && rows.length > 0 ? (
          <Button variant="ghost" label={t('history.loadMore')} onPress={loadMore} />
        ) : undefined
      }
      renderItem={({ item }) => (
        <RunRow
          run={item}
          onPress={() => router.push({ pathname: '/history/[runId]', params: { runId: item.id } })}
        />
      )}
    />
  );
}
