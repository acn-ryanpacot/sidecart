import { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';

import { Icon, type IconName } from './icons';
import { fonts, radius, spacing, TOUCH, type Tone, useTheme } from './theme';

type Variant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'caption';

const sizes: Record<Variant, { fontSize: number; fontFamily: string; lineHeight?: number }> = {
  display: { fontSize: 42, fontFamily: fonts.display, lineHeight: 48 },
  title: { fontSize: 28, fontFamily: fonts.display, lineHeight: 33 },
  heading: { fontSize: 20, fontFamily: fonts.display, lineHeight: 25 },
  body: { fontSize: 16, fontFamily: fonts.body },
  label: { fontSize: 15, fontFamily: fonts.bold },
  caption: { fontSize: 13, fontFamily: fonts.body },
};

export interface AppTextProps extends TextProps {
  variant?: Variant;
  muted?: boolean;
  color?: string;
  center?: boolean;
}

export function AppText({ variant = 'body', muted, color, center, style, ...rest }: AppTextProps) {
  const { colors } = useTheme();
  return (
    <Text
      {...rest}
      style={[
        sizes[variant],
        { color: color ?? (muted ? colors.textMuted : colors.text) },
        center && { textAlign: 'center' },
        style,
      ]}
    />
  );
}

export type ButtonVariant = 'primary' | 'go' | 'gold' | 'secondary' | 'danger' | 'ghost';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  icon?: IconName;
}

/** Chunky game button: a darker bottom edge makes it look pressable; pressing sinks it. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  accessibilityLabel,
  accessibilityHint,
  testID,
  style,
  icon,
}: ButtonProps) {
  const { colors } = useTheme();
  const look = {
    primary: {
      bg: colors.button,
      edge: colors.buttonEdge,
      fg: colors.onPrimary,
      border: undefined,
    },
    go: { bg: colors.go, edge: colors.goEdge, fg: '#FFFFFF', border: undefined },
    gold: { bg: colors.gold, edge: colors.goldEdge, fg: colors.onGold, border: undefined },
    danger: { bg: colors.danger, edge: colors.dangerEdge, fg: '#FFFFFF', border: undefined },
    secondary: {
      bg: colors.surface,
      edge: colors.borderStrong,
      fg: colors.primary,
      border: colors.borderStrong,
    },
    ghost: { bg: 'transparent', edge: 'transparent', fg: colors.primary, border: undefined },
  }[variant];
  const inactive = disabled || loading;
  const ghost = variant === 'ghost';
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: look.bg,
          borderBottomColor: look.edge,
          borderBottomWidth: ghost ? 0 : pressed ? 1 : 4,
          marginTop: ghost ? 0 : pressed ? 3 : 0,
          opacity: inactive ? 0.5 : 1,
        },
        look.border && {
          borderColor: look.border,
          borderWidth: 2,
          borderBottomWidth: pressed ? 2 : 4,
        },
        ghost && { minHeight: TOUCH, paddingHorizontal: spacing.sm },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={look.fg} />
      ) : (
        <View style={styles.buttonInner}>
          {icon ? <Icon name={icon} size={20} color={look.fg} /> : null}
          <Text
            style={[ghost ? styles.ghostText : styles.buttonText, { color: look.fg }]}
            numberOfLines={1}
          >
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function Card({
  children,
  style,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      testID={testID}
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, style]}
    >
      {children}
    </View>
  );
}

/**
 * Full-bleed blue band at the top of a screen, joined to the blue header.
 * Use as the first child of `Screen`.
 */
export function Hero({
  children,
  style,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      testID={testID}
      style={[
        {
          backgroundColor: colors.hero,
          marginHorizontal: -spacing.lg,
          marginTop: -spacing.lg,
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.sm,
          paddingBottom: spacing.xl,
          borderBottomLeftRadius: radius.lg + 6,
          borderBottomRightRadius: radius.lg + 6,
          gap: spacing.sm,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export interface ProgressBarProps {
  /** 0–10000+ bps; clamped to 100% visually. */
  valueBps: number;
  color: string;
  accessibilityLabel: string;
  height?: number;
  trackColor?: string;
}

/** Thick rounded bar with a glossy highlight, like a health or XP bar. */
export function ProgressBar({
  valueBps,
  color,
  accessibilityLabel,
  height = 14,
  trackColor,
}: ProgressBarProps) {
  const { colors } = useTheme();
  const pct = Math.max(0, Math.min(valueBps, 10_000)) / 100;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
      style={{
        height,
        borderRadius: height / 2,
        overflow: 'hidden',
        backgroundColor: trackColor ?? colors.track,
      }}
    >
      <View
        style={{
          width: `${pct}%`,
          height: '100%',
          borderRadius: height / 2,
          backgroundColor: color,
          overflow: 'hidden',
        }}
      >
        <View
          style={{
            position: 'absolute',
            left: height / 3,
            right: height / 3,
            top: height * 0.18,
            height: height * 0.28,
            borderRadius: height,
            backgroundColor: 'rgba(255,255,255,0.4)',
          }}
        />
      </View>
    </View>
  );
}

/** Small rounded label, e.g. "+₱386.40" or "54% used". */
export function Pill({
  label,
  tone = 'grey',
  icon,
  testID,
  style,
}: {
  label: string;
  tone?: Tone;
  icon?: IconName | ReactNode;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const t = colors.tint[tone];
  return (
    <View testID={testID} style={[styles.pill, { backgroundColor: t.bg }, style]}>
      {typeof icon === 'string' ? (
        <Icon name={icon as IconName} size={12} color={t.ink} strokeWidth={3} />
      ) : (
        icon
      )}
      <Text style={[styles.pillText, { color: t.ink }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export interface FieldProps extends TextInputProps {
  label: string;
  error?: string | null;
  hint?: string;
}

export function Field({ label, error, hint, style, ...rest }: FieldProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <AppText variant="caption" muted style={{ fontFamily: fonts.black }}>
        {label}
      </AppText>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={hint}
        placeholderTextColor={colors.textMuted}
        {...rest}
        style={[
          styles.input,
          {
            color: colors.text,
            backgroundColor: colors.surface,
            borderColor: error ? colors.negative : colors.borderStrong,
          },
          style,
        ]}
      />
      {hint && !error ? (
        <AppText variant="caption" muted>
          {hint}
        </AppText>
      ) : null}
      {error ? (
        <AppText variant="caption" color={colors.negative} accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

export function ToggleRow({
  label,
  value,
  onChange,
  hint,
  testID,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1 }}>
        <AppText variant="label">{label}</AppText>
        {hint ? (
          <AppText variant="caption" muted>
            {hint}
          </AppText>
        ) : null}
      </View>
      <Switch
        testID={testID}
        value={value}
        onValueChange={onChange}
        accessibilityLabel={label}
        trackColor={{ true: colors.go, false: colors.borderStrong }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  accessibilityLabel: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.segmented,
        { backgroundColor: colors.surface, borderColor: colors.borderStrong },
      ]}
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={o.label}
            style={[styles.segment, selected && { backgroundColor: colors.button }]}
          >
            <AppText variant="label" color={selected ? colors.onPrimary : colors.text}>
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({
  label,
  onPress,
  selected,
  accessibilityLabel,
  icon,
  testID,
}: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  accessibilityLabel?: string;
  icon?: IconName;
  testID?: string;
}) {
  const { colors } = useTheme();
  const fg = selected ? colors.onPrimary : colors.text;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: !!selected }}
      style={[
        styles.chip,
        {
          borderColor: selected ? colors.button : colors.borderStrong,
          backgroundColor: selected ? colors.button : colors.surface,
        },
      ]}
    >
      {icon ? <Icon name={icon} size={16} color={fg} /> : null}
      <AppText variant="label" color={fg}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** Tinted notice with an icon. */
export function Banner({
  message,
  tone,
  icon = 'bolt',
  testID,
}: {
  message: string;
  tone: Tone;
  icon?: IconName;
  testID?: string;
}) {
  const { colors } = useTheme();
  const t = colors.tint[tone];
  return (
    <View
      testID={testID}
      accessibilityLiveRegion="assertive"
      accessibilityRole="alert"
      style={[styles.banner, { backgroundColor: t.bg }]}
    >
      <Icon name={icon} size={18} color={t.ink} />
      <AppText variant="label" color={t.ink} style={{ flex: 1 }}>
        {message}
      </AppText>
    </View>
  );
}

export function Snackbar({
  message,
  actionLabel,
  onAction,
}: {
  message: string;
  actionLabel: string;
  onAction: () => void;
}) {
  const { colors, dark } = useTheme();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.snackbar, { backgroundColor: dark ? colors.surfaceAlt : '#1C1A33' }]}
    >
      <AppText variant="label" style={{ flex: 1 }} color="#FFFFFF">
        {message}
      </AppText>
      <Pressable
        onPress={onAction}
        accessibilityRole="button"
        accessibilityLabel={actionLabel}
        style={styles.snackAction}
      >
        <Icon name="undo" size={18} color={colors.gold} />
        <AppText variant="label" color={colors.gold}>
          {actionLabel}
        </AppText>
      </Pressable>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Divider() {
  const { colors } = useTheme();
  return <View style={{ height: 2, backgroundColor: colors.border }} />;
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH + 4,
    borderRadius: radius.md + 2,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  buttonText: { fontSize: 18, fontFamily: fonts.display },
  ghostText: { fontSize: 15, fontFamily: fonts.bold },
  card: {
    borderRadius: radius.lg,
    borderWidth: 2,
    borderBottomWidth: 5,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radius.pill,
    alignSelf: 'flex-start',
  },
  pillText: { fontSize: 12, fontFamily: fonts.black },
  field: { gap: spacing.xs },
  input: {
    minHeight: TOUCH + 2,
    borderWidth: 2,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md + 2,
    fontSize: 16,
    fontFamily: fonts.bold,
  },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: TOUCH },
  segmented: {
    flexDirection: 'row',
    borderRadius: radius.md,
    borderWidth: 2,
    padding: 3,
    gap: 3,
  },
  segment: {
    flex: 1,
    minHeight: TOUCH - 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  chip: {
    minHeight: TOUCH,
    paddingHorizontal: spacing.md + 2,
    borderRadius: radius.pill,
    borderWidth: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  snackbar: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: 140,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  snackAction: {
    minHeight: TOUCH,
    minWidth: TOUCH,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
});
