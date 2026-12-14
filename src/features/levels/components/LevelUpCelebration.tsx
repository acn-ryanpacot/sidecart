import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, Animated, Easing, Modal, ScrollView, View } from 'react-native';

import { updateSettings } from '@/features/settings/services/settingsService';
import { haptics } from '@/shared/lib/haptics';
import { logger } from '@/shared/lib/logger';
import { useSettings } from '@/shared/state/settingsStore';
import { LevelShield, Tile } from '@/shared/ui/icons';
import { AppText, Button } from '@/shared/ui/primitives';
import { radius, spacing, useTheme } from '@/shared/ui/theme';

import { FEATURES } from '../features';
import { useEngagement } from '../hooks/useEngagement';
import { LEVELS } from '../levels.config';

const CONFETTI = 18;

/**
 * Shows once per level reached: the highest recorded level above `celebratedLevel`.
 * Closing it, or tapping "Try it", records the level so it never shows again.
 * Only the focused screen shows it, so two mounted screens can't both open it.
 */
export function LevelUpCelebration() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const focused = useIsFocused();
  const { celebratedLevel } = useSettings();
  const { data } = useEngagement();
  const [closing, setClosing] = useState(false);

  const level = data?.recordedLevel ?? 1;
  const visible = focused && !closing && !!data && level > celebratedLevel;

  // Everything unlocked since the last celebration, in case several levels came at once.
  const unlocked = useMemo(
    () =>
      FEATURES.filter((f) =>
        LEVELS.some(
          (l) => l.level > celebratedLevel && l.level <= level && l.unlocks.includes(f.id),
        ),
      ),
    [celebratedLevel, level],
  );

  useEffect(() => {
    if (!visible) return;
    haptics.success();
    const name = t(`levels.names.${LEVELS[level - 1]?.nameKey ?? 'wanderer'}`);
    AccessibilityInfo.announceForAccessibility(t('celebrate.a11y', { level, name }));
  }, [visible, level, t]);

  const close = async (then?: () => void) => {
    setClosing(true);
    try {
      await updateSettings({ celebratedLevel: level });
    } catch (e) {
      logger.error('Could not save celebrated level', e);
    } finally {
      setClosing(false);
    }
    then?.();
  };

  if (!visible) return null;
  const def = LEVELS[level - 1];
  const name = t(`levels.names.${def?.nameKey ?? 'wanderer'}`);

  return (
    <Modal transparent animationType="fade" onRequestClose={() => void close()} visible>
      <View
        testID="level-up"
        style={{
          flex: 1,
          justifyContent: 'center',
          padding: spacing.lg,
          backgroundColor: 'rgba(10,12,40,0.6)',
        }}
      >
        <Confetti />
        <View
          accessibilityViewIsModal
          style={{
            maxHeight: '90%',
            borderRadius: radius.lg + 4,
            borderWidth: 3,
            borderBottomWidth: 7,
            borderColor: colors.goldEdge,
            backgroundColor: colors.surface,
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              alignItems: 'center',
              gap: spacing.sm,
              padding: spacing.lg,
              backgroundColor: colors.hero,
            }}
          >
            <AppText variant="label" color={colors.gold}>
              {t('celebrate.levelUp')}
            </AppText>
            <LevelShield level={level} size={88} tone="gold" />
            <AppText testID="level-up-title" variant="title" color={colors.onHero} center>
              {t('levels.card', { level, name })}
            </AppText>
          </View>
          <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}>
            {unlocked.length > 0 ? (
              <AppText variant="heading" accessibilityRole="header">
                {t('celebrate.unlocked', { count: unlocked.length })}
              </AppText>
            ) : null}
            {unlocked.map((f) => (
              <View
                key={f.id}
                testID={`unlocked-${f.id}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
              >
                <Tile name={f.icon} color={colors.accent[f.color]} size={40} />
                <View style={{ flex: 1 }}>
                  <AppText variant="label">{t(`features.names.${f.id}`)}</AppText>
                  {!f.route ? (
                    <AppText variant="caption" muted>
                      {f.usedAt ? t('features.usedAt.checkout') : t('celebrate.soon')}
                    </AppText>
                  ) : null}
                </View>
                {f.route ? (
                  <Button
                    testID={`try-${f.id}`}
                    variant="secondary"
                    label={t('celebrate.tryIt')}
                    accessibilityLabel={t('celebrate.tryItA11y', {
                      name: t(`features.names.${f.id}`),
                    })}
                    onPress={() => {
                      const route = f.route;
                      void close(() => route && router.push(route));
                    }}
                  />
                ) : null}
              </View>
            ))}
            <Button
              testID="level-up-continue"
              variant="gold"
              label={t('celebrate.continue')}
              onPress={() => void close()}
            />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Falling paper. A short fade only when the user asked for reduced motion. */
function Confetti() {
  const { colors } = useTheme();
  const [progress] = useState(() => new Animated.Value(0));
  const [reduce, setReduce] = useState(true);
  const pieces = useMemo(
    () =>
      Array.from({ length: CONFETTI }, (_, i) => ({
        left: `${(i * 53) % 100}%` as const,
        delay: (i % 6) * 0.08,
        size: 8 + (i % 3) * 3,
        turn: i % 2 === 0 ? 1 : -1,
        color: [
          colors.accent.gold,
          colors.accent.pink,
          colors.accent.green,
          colors.accent.blue,
          colors.accent.orange,
        ][i % 5],
      })),
    [colors],
  );

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((r) => {
        if (alive) setReduce(r);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (reduce) return;
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: 2200,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [reduce, progress]);

  if (reduce) return null;
  return (
    <View
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
    >
      {pieces.map((p, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            top: -20,
            left: p.left,
            width: p.size,
            height: p.size * 1.6,
            borderRadius: 2,
            backgroundColor: p.color,
            opacity: progress.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
            transform: [
              {
                translateY: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, 700 + p.delay * 400],
                }),
              },
              {
                rotate: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['0deg', `${p.turn * 540}deg`],
                }),
              },
            ],
          }}
        />
      ))}
    </View>
  );
}
