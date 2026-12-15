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
      backgroundColor: '#3550E6',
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
    [
      // The cart-and-coin mark from the app icon, on the hero colour of each theme mode.
      // The images are the adaptive-icon foregrounds, so the mark sits inside Android 12+'s
      // round splash-icon mask.
      'expo-splash-screen',
      {
        image: './assets/android-icon-foreground.png',
        imageWidth: 240,
        resizeMode: 'contain',
        backgroundColor: '#3550E6',
        dark: {
          image: './assets/icons/android-foreground-night.png',
          backgroundColor: '#12112A',
        },
      },
    ],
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
    [
      'expo-image-picker',
      {
        cameraPermission: 'SideCart uses the camera to scan barcodes and receipts.',
        photosPermission: 'SideCart reads the total from a receipt photo you choose.',
        microphonePermission: false,
      },
    ],
    [
      'expo-notifications',
      {
        icon: './assets/notification-icon.png',
        color: '#3550E6',
      },
    ],
    [
      // Level 5 alternate icons (D6). Names must match NATIVE_ICON in appearanceService.
      'expo-alternate-app-icons',
      [
        {
          name: 'Market',
          ios: './assets/icons/icon-market.png',
          android: {
            foregroundImage: './assets/android-icon-foreground.png',
            backgroundColor: '#0D7A48',
          },
        },
        {
          name: 'Night',
          ios: './assets/icons/icon-night.png',
          android: {
            foregroundImage: './assets/icons/android-foreground-night.png',
            backgroundColor: '#1C1A33',
          },
        },
      ],
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
});
