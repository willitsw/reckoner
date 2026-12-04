const osModule = require('os');

// Metro calls os.availableParallelism() (Node >= 18.14). IDE/shells sometimes
// start Expo with an older Node, or an interop-wrapped `os` without that API.
const os =
  osModule && osModule.__esModule && osModule.default ? osModule.default : osModule;
if (typeof os.availableParallelism !== 'function') {
  os.availableParallelism = () => Math.max(1, os.cpus().length);
}

const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Expo strips the `react-native` export condition on web. PowerSync's web package
// needs `react-native-web` so Metro does not pick the Vite/webpack default that
// builds workers from `import.meta.url` (Invalid base URL under Expo web).
// https://docs.powersync.com/client-sdk-references/react-native-and-expo/react-native-web-support
config.resolver.unstable_enablePackageExports = true;
config.resolver.unstable_conditionsByPlatform =
  config.resolver.unstable_conditionsByPlatform ?? {};
config.resolver.unstable_conditionsByPlatform.web =
  config.resolver.unstable_conditionsByPlatform.web ?? [];
if (!config.resolver.unstable_conditionsByPlatform.web.includes('react-native-web')) {
  config.resolver.unstable_conditionsByPlatform.web.push('react-native-web');
}

const previousResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web') {
    // Web path uses `@powersync/web`; keep the RN package out of the graph.
    if (moduleName === '@powersync/react-native') {
      return { type: 'empty' };
    }
  } else if (moduleName === '@powersync/web') {
    // Native path uses `@powersync/react-native` (+ op-sqlite).
    return { type: 'empty' };
  }

  if (previousResolveRequest) {
    return previousResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

// PowerSync RN SDK breaks with Metro inlineRequires (Super expression must either be null…).
const previousGetTransformOptions = config.transformer?.getTransformOptions;
config.transformer = {
  ...config.transformer,
  getTransformOptions: async () => {
    const prior = previousGetTransformOptions ? await previousGetTransformOptions() : {};
    return {
      ...prior,
      transform: {
        ...prior.transform,
        inlineRequires: {
          ...(typeof prior.transform?.inlineRequires === 'object'
            ? prior.transform.inlineRequires
            : {}),
          blockList: {
            ...(typeof prior.transform?.inlineRequires === 'object'
              ? prior.transform.inlineRequires.blockList
              : {}),
            [require.resolve('@powersync/react-native')]: true,
          },
        },
      },
    };
  },
};

module.exports = config;
