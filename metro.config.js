const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// Add sql to sourceExts for Drizzle SQL migration imports
if (!config.resolver.sourceExts.includes('sql')) {
  config.resolver.sourceExts.push('sql');
}

// Ensure wasm is treated as an asset for expo-sqlite web support (wa-sqlite)
config.resolver.sourceExts = config.resolver.sourceExts.filter((ext) => ext !== 'wasm');
if (!config.resolver.assetExts.includes('wasm')) {
  config.resolver.assetExts.push('wasm');
}

// Add Cross-Origin isolation headers required by SharedArrayBuffer in wa-sqlite web worker
config.server = config.server || {};
config.server.enhanceMiddleware = (middleware) => {
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    return middleware(req, res, next);
  };
};

module.exports = withNativeWind(config, { input: './src/global.css' });
