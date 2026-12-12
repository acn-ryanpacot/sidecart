import { useColorScheme } from 'react-native';

import type { BudgetLevel } from '../../domain/budget';
import { useSettings } from '../state/settingsStore';

/** Palettes chosen to meet WCAG 2.1 AA (4.5:1) for text on their backgrounds. */
export interface Palette {
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  primary: string;
  onPrimary: string;
  positive: string;
  negative: string;
  level: Record<BudgetLevel, string>;
  onLevel: string;
}

const light: Palette = {
  background: '#F6F7F9',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF1F5',
  text: '#14181F',
  textMuted: '#4A5260',
  border: '#D3D8E0',
  primary: '#0B5FD6',
  onPrimary: '#FFFFFF',
  positive: '#137333',
  negative: '#B3261E',
  level: {
    ok: '#137333',
    caution: '#8A5A00',
    warning: '#B04A00',
    limit: '#B3261E',
    over: '#B3261E',
  },
  onLevel: '#FFFFFF',
};

const dark: Palette = {
  background: '#0E1116',
  surface: '#171B22',
  surfaceAlt: '#222833',
  text: '#F1F3F6',
  textMuted: '#B4BCC8',
  border: '#343C48',
  primary: '#7FB0FF',
  onPrimary: '#0A1A33',
  positive: '#6DD58C',
  negative: '#FF8A80',
  level: {
    ok: '#6DD58C',
    caution: '#F2C14E',
    warning: '#FFA057',
    limit: '#FF8A80',
    over: '#FF8A80',
  },
  onLevel: '#0E1116',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16 } as const;
/** Minimum touch target (dp). */
export const TOUCH = 48;

export function useTheme(): { colors: Palette; dark: boolean } {
  const system = useColorScheme();
  const { theme } = useSettings();
  const isDark = theme === 'dark' || (theme === 'system' && system === 'dark');
  return { colors: isDark ? dark : light, dark: isDark };
}
