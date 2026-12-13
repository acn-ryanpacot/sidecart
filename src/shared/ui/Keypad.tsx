import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Icon } from './icons';
import { AppText } from './primitives';
import { radius, spacing, TOUCH, useTheme } from './theme';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'] as const;

/**
 * Large numeric keypad for amounts. Edits a plain string ("1234.5"); parsing to
 * minor units happens in the domain layer.
 */
export function Keypad({
  value,
  onChange,
  decimals,
  maxLength = 11,
}: {
  value: string;
  onChange: (next: string) => void;
  decimals: number;
  maxLength?: number;
}) {
  const { colors } = useTheme();
  const { t } = useTranslation();

  const press = (key: (typeof KEYS)[number]) => {
    if (key === '⌫') {
      onChange(value.slice(0, -1));
      return;
    }
    if (key === '.') {
      if (decimals === 0 || value.includes('.')) return;
      onChange(value === '' ? '0.' : `${value}.`);
      return;
    }
    const [, frac] = value.split('.');
    if (frac !== undefined && frac.length >= decimals) return;
    if (value.replace('.', '').length >= maxLength) return;
    onChange(value === '0' ? key : value + key);
  };

  return (
    <View style={styles.grid}>
      {KEYS.map((k) => (
        <Pressable
          key={k}
          testID={`key-${k === '⌫' ? 'back' : k === '.' ? 'dot' : k}`}
          onPress={() => press(k)}
          accessibilityRole="button"
          accessibilityLabel={k === '⌫' ? t('common.back') : k === '.' ? 'decimal point' : k}
          disabled={k === '.' && decimals === 0}
          style={({ pressed }) => [
            styles.key,
            {
              backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
              borderColor: colors.borderStrong,
              borderBottomWidth: pressed ? 2 : 4,
              marginTop: pressed ? 2 : 0,
            },
          ]}
        >
          {k === '⌫' ? (
            <Icon name="back" size={26} color={colors.text} />
          ) : (
            <AppText variant="title">{k}</AppText>
          )}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  key: {
    flexBasis: '31%',
    flexGrow: 1,
    minHeight: TOUCH + 8,
    borderRadius: radius.lg - 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
