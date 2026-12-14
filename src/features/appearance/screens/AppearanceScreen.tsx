import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, View } from 'react-native';

import { useFeatureAccess } from '@/features/levels/hooks/useEngagement';
import { errorCode } from '@/shared/lib/errors';
import { haptics } from '@/shared/lib/haptics';
import {
  APP_ICONS,
  COLOR_THEMES,
  useSettings,
  type AppIconName,
  type ColorTheme,
  ThemePreference,
} from '@/shared/state/settingsStore';
import { Coin, Icon, LevelShield } from '@/shared/ui/icons';
import { AppText, Card, Pill, Segmented } from '@/shared/ui/primitives';
import { Screen } from '@/shared/ui/Screen';
import { paletteFor, radius, spacing, TOUCH, useTheme } from '@/shared/ui/theme';
import { updateSettings } from '@/features/settings/services/settingsService';

import { appIconsSupported, setAppIcon, setColorTheme } from '../services/appearanceService';

const ICON_LOOK: Record<AppIconName, { bg: string; fg: string }> = {
  classic: { bg: '#3550E6', fg: '#FFFFFF' },
  market: { bg: '#0D7A48', fg: '#FFFFFF' },
  night: { bg: '#1C1A33', fg: '#FFC531' },
};

/**
 * Look and feel: light/dark mode for everyone; the extra colour themes and
 * app icons are the level 5 (Champion) reward.
 */
export default function AppearanceScreen() {
  const { t } = useTranslation();
  const { colors, dark } = useTheme();
  const settings = useSettings();
  const access = useFeatureAccess('themes');
  const unlocked = access?.unlocked === true;
  const [busy, setBusy] = useState(false);
  const iconsOk = appIconsSupported();

  const run = (fn: () => Promise<void>) => {
    setBusy(true);
    fn()
      .then(() => haptics.light())
      .catch((e: unknown) => Alert.alert(t(`errors.${errorCode(e)}`)))
      .finally(() => setBusy(false));
  };

  const themeName = (c: ColorTheme) =>
    c === 'quest'
      ? t(dark ? 'appearance.themes.night' : 'appearance.themes.quest')
      : t(`appearance.themes.${c}`);

  return (
    <Screen testID="appearance-screen">
      <Card>
        <AppText variant="label">{t('settings.theme')}</AppText>
        <Segmented<ThemePreference>
          accessibilityLabel={t('settings.theme')}
          value={settings.theme}
          onChange={(theme) => run(() => updateSettings({ theme }).then(() => undefined))}
          options={[
            { value: 'system', label: t('settings.themeSystem') },
            { value: 'light', label: t('settings.themeLight') },
            { value: 'dark', label: t('settings.themeDark') },
          ]}
        />
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <AppText variant="heading" style={{ flex: 1 }}>
            {t('appearance.colors')}
          </AppText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <LevelShield level={5} size={22} tone={unlocked ? 'gold' : 'locked'} />
            <AppText variant="caption" muted>
              {t('appearance.reward')}
            </AppText>
          </View>
        </View>
        {COLOR_THEMES.map((c) => {
          const p = paletteFor(c, dark);
          const locked = c !== 'quest' && !unlocked;
          const selected = settings.colorTheme === c;
          return (
            <Pressable
              key={c}
              testID={`theme-${c}`}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled: locked || busy }}
              accessibilityLabel={
                locked ? t('appearance.lockedA11y', { name: themeName(c) }) : themeName(c)
              }
              disabled={locked || busy}
              onPress={() => run(() => setColorTheme(c))}
              style={{
                minHeight: TOUCH,
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.md,
                padding: spacing.sm,
                borderRadius: radius.md,
                borderWidth: 2,
                borderColor: selected ? colors.primary : colors.border,
                opacity: locked ? 0.55 : 1,
              }}
            >
              <View style={{ flexDirection: 'row' }}>
                {[p.hero, p.button, p.background].map((swatch, i) => (
                  <View
                    key={i}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 11,
                      marginLeft: i === 0 ? 0 : -6,
                      backgroundColor: swatch,
                      borderWidth: 2,
                      borderColor: colors.surface,
                    }}
                  />
                ))}
              </View>
              <AppText variant="label" style={{ flex: 1 }}>
                {themeName(c)}
              </AppText>
              {locked ? (
                <Icon name="lock" size={18} color={colors.textMuted} />
              ) : selected ? (
                <Icon name="check" size={20} color={colors.primary} />
              ) : null}
            </Pressable>
          );
        })}
      </Card>

      <Card>
        <AppText variant="heading">{t('appearance.icon')}</AppText>
        {!iconsOk ? <Pill tone="grey" icon="info" label={t('appearance.iconNeedsApp')} /> : null}
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          {APP_ICONS.map((name) => {
            const locked = name !== 'classic' && !unlocked;
            const selected = settings.appIcon === name;
            const look = ICON_LOOK[name];
            return (
              <Pressable
                key={name}
                testID={`icon-${name}`}
                accessibilityRole="radio"
                accessibilityState={{ selected, disabled: locked || !iconsOk || busy }}
                accessibilityLabel={t(`appearance.icons.${name}`)}
                disabled={locked || !iconsOk || busy}
                onPress={() => run(() => setAppIcon(name))}
                style={{ alignItems: 'center', gap: 6, flex: 1, opacity: locked ? 0.55 : 1 }}
              >
                <View
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: 18,
                    backgroundColor: look.bg,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: 3,
                    borderColor: selected ? colors.primary : 'transparent',
                  }}
                >
                  {/* Same drawing as the icon files: the cart with a coin dropping in. */}
                  <Icon name="cart" size={36} color={look.fg} />
                  <View style={{ position: 'absolute', top: 8, right: 14 }}>
                    <Coin size={16} />
                  </View>
                </View>
                <AppText variant="caption">{t(`appearance.icons.${name}`)}</AppText>
                {locked ? <Icon name="lock" size={14} color={colors.textMuted} /> : null}
              </Pressable>
            );
          })}
        </View>
      </Card>
    </Screen>
  );
}
