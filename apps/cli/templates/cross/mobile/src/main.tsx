import { REACT_NATIVE_CONTENT_HOST } from '@kgx/renderer-mobile';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { App } from '__KGX_NAME__-app';

/** The app on iOS and Android: KazumiGX draws with React Native views, inside the safe area. */
export function Main() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1 }}>
        <App contentHost={REACT_NATIVE_CONTENT_HOST} />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
