import { collectGarbageWhenIdle, render } from '@kgx/react';
import { KGX_CONTENT_HOST } from '@kgx/renderer-native';
import { App } from '__KGX_NAME__-app';
import identity from '../../kgx.json';

// Bun frees native engine handles only when it collects garbage; collect while the app is idle.
collectGarbageWhenIdle();

// Opens a native window drawn by the KazumiGX engine. Under `bun --hot`, edits remount in place.
render(<App contentHost={KGX_CONTENT_HOST} />, {
  title: identity.name,
  width: 960,
  height: 640,
  minWidth: 480,
  minHeight: 360,
});
