import { useColorScheme } from 'react-native';

import type { BudgetLevel } from '../../domain/budget';
import { useSettings } from '../state/settingsStore';

export type Tone = 'green' | 'orange' | 'red' | 'blue' | 'gold' | 'grey';

/**
 * Game palette ("Quest blue"). Text colours meet WCAG 2.1 AA (4.5:1) on their
 * backgrounds; bright fills (bars, tiles, coins) never carry text on their own.
 */
export interface Palette {
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  borderStrong: string;
  /** Accent for text, links and icons on surfaces. */
  primary: string;
  /** Filled primary button. */
  button: string;
  buttonEdge: string;
  onPrimary: string;
  go: string;
  goEdge: string;
  danger: string;
  dangerEdge: string;
  gold: string;
  goldEdge: string;
  onGold: string;
  /** Header band behind titles and the dashboard hero. */
  hero: string;
  onHero: string;
  heroMuted: string;
  track: string;
  positive: string;
  negative: string;
  /** Bar and tile fills per budget level. */
  level: Record<BudgetLevel, string>;
  /** Text colour per budget level. */
  levelText: Record<BudgetLevel, string>;
  tint: Record<Tone, { bg: string; ink: string }>;
  accent: {
    blue: string;
    green: string;
    orange: string;
    red: string;
    pink: string;
    teal: string;
    gold: string;
    brown: string;
    grey: string;
  };
}

const accent = {
  blue: '#3550E6',
  green: '#1FAF6A',
  orange: '#FF7A21',
  red: '#E2304A',
  pink: '#D63C8C',
  teal: '#10A5B3',
  gold: '#E0A100',
  brown: '#8B5A2B',
  grey: '#8A8AA3',
};

const light: Palette = {
  background: '#F4F5FC',
  surface: '#FFFFFF',
  surfaceAlt: '#ECEEF8',
  text: '#1C1A33',
  textMuted: '#5A5873',
  border: '#E2E4F3',
  borderStrong: '#D5D8EE',
  primary: '#3550E6',
  button: '#3550E6',
  buttonEdge: '#2236B0',
  onPrimary: '#FFFFFF',
  go: '#128249',
  goEdge: '#0A5C33',
  danger: '#CF2741',
  dangerEdge: '#941A2D',
  gold: '#FFC531',
  goldEdge: '#D99A00',
  onGold: '#4A2F00',
  hero: '#3550E6',
  onHero: '#FFFFFF',
  heroMuted: '#D9DEFF',
  track: '#E4E6F5',
  positive: '#0E7A45',
  negative: '#B0172F',
  level: {
    ok: '#1FAF6A',
    caution: '#E0A100',
    warning: '#FF7A21',
    limit: '#E2304A',
    over: '#E2304A',
  },
  levelText: {
    ok: '#0E7A45',
    caution: '#7A4E00',
    warning: '#A84400',
    limit: '#B0172F',
    over: '#B0172F',
  },
  tint: {
    green: { bg: '#DDF7EA', ink: '#0B5E36' },
    orange: { bg: '#FFE9D9', ink: '#8A3800' },
    red: { bg: '#FFE3E7', ink: '#A3132B' },
    blue: { bg: '#E8EBFF', ink: '#22309A' },
    gold: { bg: '#FFF1C7', ink: '#5C3B00' },
    grey: { bg: '#ECEDF5', ink: '#47456A' },
  },
  accent,
};

const dark: Palette = {
  background: '#12112A',
  surface: '#1E1C3A',
  surfaceAlt: '#2A2850',
  text: '#F2F2FA',
  textMuted: '#B9B8D6',
  border: '#34325A',
  borderStrong: '#44426E',
  primary: '#A5B1FF',
  button: '#4257E8',
  buttonEdge: '#2A3BB0',
  onPrimary: '#FFFFFF',
  go: '#128249',
  goEdge: '#0A5C33',
  danger: '#CF2741',
  dangerEdge: '#941A2D',
  gold: '#FFC531',
  goldEdge: '#D99A00',
  onGold: '#4A2F00',
  hero: '#2A3299',
  onHero: '#FFFFFF',
  heroMuted: '#C9CFFF',
  track: '#34325A',
  positive: '#5EE0A0',
  negative: '#FF8A9A',
  level: {
    ok: '#1FAF6A',
    caution: '#E0A100',
    warning: '#FF7A21',
    limit: '#E2304A',
    over: '#E2304A',
  },
  levelText: {
    ok: '#5EE0A0',
    caution: '#FFD166',
    warning: '#FFA45C',
    limit: '#FF8A9A',
    over: '#FF8A9A',
  },
  tint: {
    green: { bg: '#133D2B', ink: '#7CF0B4' },
    orange: { bg: '#4A2A12', ink: '#FFB37A' },
    red: { bg: '#4A1622', ink: '#FF9AAA' },
    blue: { bg: '#232A66', ink: '#B4BEFF' },
    gold: { bg: '#45360F', ink: '#FFD976' },
    grey: { bg: '#2A2850', ink: '#C9C8E3' },
  },
  accent,
};

/** Font families loaded in the root layout; one family per weight so Android picks the right face. */
export const fonts = {
  display: 'Fredoka_600SemiBold',
  displayBold: 'Fredoka_700Bold',
  body: 'Nunito_600SemiBold',
  bold: 'Nunito_800ExtraBold',
  black: 'Nunito_900Black',
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 18, pill: 999 } as const;
/** Minimum touch target (dp). */
export const TOUCH = 48;

export function useTheme(): { colors: Palette; dark: boolean } {
  const system = useColorScheme();
  const { theme } = useSettings();
  const isDark = theme === 'dark' || (theme === 'system' && system === 'dark');
  return { colors: isDark ? dark : light, dark: isDark };
}
