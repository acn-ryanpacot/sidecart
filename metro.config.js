const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Drizzle migrations are bundled as .sql strings.
config.resolver.sourceExts.push('sql');
// Web only: expo-sqlite ships its engine as WebAssembly.
config.resolver.assetExts.push('wasm');

module.exports = config;
