# __KGX_TITLE__

A KazumiGX app for iOS and Android: Expo and React Native, drawn by the KGX mobile renderer,
themed with Mizu.

```sh
pnpm install
pnpm dev        # start Expo; open the app in Expo Go or a simulator
pnpm build      # typecheck and export the iOS and Android bundles into dist/
```

The UI lives in `src/app.tsx`; `src/main.tsx` hosts it. KGX packages come from the KazumiGX
registry (see `.npmrc`).

## Native packages

The template runs in Expo Go, which contains only the native modules bundled with it. After adding
or updating a package with native code (for example `react-native-mmkv`), build and install your own
development client; reloading Metro does not add native code:

```sh
pnpm exec expo install expo-dev-client
pnpm exec expo run:ios       # or run:android
```

Local iOS builds need Xcode and Android builds need JDK 17 or newer and the Android SDK. Without
them, build in the cloud with EAS.
