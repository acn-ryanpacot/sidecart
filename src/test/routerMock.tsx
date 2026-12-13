/**
 * Minimal expo-router mock for screen component tests. Tests set params via
 * `setParams` and assert navigation on `mockRouter`.
 */
export const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  dismissTo: jest.fn(),
};

let params: Record<string, string> = {};

export function setParams(next: Record<string, string>): void {
  params = next;
}

export function resetRouter(): void {
  params = {};
  Object.values(mockRouter).forEach((fn) => fn.mockReset());
}

export const routerModule = {
  useRouter: () => mockRouter,
  useLocalSearchParams: () => params,
  Redirect: ({ href }: { href: string }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require('react-native') as typeof import('react-native');
    return <Text testID="redirect">{href}</Text>;
  },
  Stack: { Screen: () => null },
  useIsFocused: () => true,
  // Runs the callback once on mount, like a screen gaining focus.
  useFocusEffect: (cb: () => void | (() => void)) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require('react') as typeof import('react');
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(cb, []);
  },
  Link: () => null,
};
