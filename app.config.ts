import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Expo app config. Secrets never live here: read them from environment
 * variables (see .env.example) when later phases need them.
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'SideCart',
  slug: 'sidecart',
  scheme: 'sidecart',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.sqd.sidecart',
  },
  android: {
    package: 'com.sqd.sidecart',
    adaptiveIcon: {
      backgroundColor: '#E6F4FE',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    favicon: './assets/favicon.png',
  },
  plugins: [
    'expo-router',
    'expo-sqlite',
    'expo-localization',
    'expo-font',
    [
      'expo-camera',
      {
        cameraPermission: 'SideCart uses the camera to scan product barcodes.',
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
});
