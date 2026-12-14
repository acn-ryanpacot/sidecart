jest.mock('expo-crypto', () => ({
  // jest.mock factories can't use imports; require is the documented pattern.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  randomUUID: () => (require('node:crypto') as typeof import('node:crypto')).randomUUID(),
}));

jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
}));

// The swipeable row runs native worklets; under Jest render it as a plain container.
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native') as typeof import('react-native');
  return { __esModule: true, default: View };
});

// Supabase's session storage. Jest can't load expo-sqlite's native key-value store, and no
// test talks to Supabase (sync tests use the fake server), so an in-memory map stands in.
jest.mock('expo-sqlite/kv-store', () => {
  const data = new Map<string, string>();
  const store = {
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => void data.set(key, value),
    removeItem: async (key: string) => void data.delete(key),
  };
  return { __esModule: true, default: store, Storage: store };
});
