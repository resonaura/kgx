// The app's name, ids, version, icon and document types come from kgx.json; app.json holds the
// rest of the Expo config.
import { expoConfig, parseIdentity } from '@kgx/identity';
import type { ConfigContext, ExpoConfig } from 'expo/config';
import identity from './kgx.json';
import pkg from './package.json';

export default ({ config }: ConfigContext): ExpoConfig => {
  const own = expoConfig(parseIdentity(identity, pkg), './assets/icon.png');
  return {
    ...config,
    ...own,
    ios: { ...config.ios, ...own.ios },
    android: { ...config.android, ...own.android },
  };
};
