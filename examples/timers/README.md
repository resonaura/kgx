# Timers

Kitchen timers for a phone, a tablet, a TV and a watch. The example shows how one product can have
one set of rules and a screen that fits each place, and it uses nothing but KazumiGX.

| Part                                        | Where                                                                |
| ------------------------------------------- | -------------------------------------------------------------------- |
| Rules, state and orders, without a platform | `src/timers.ts`                                                      |
| Finger, mouse and keyboard, at any width    | `src/touch.tsx`                                                      |
| Remote                                      | `src/tv.tsx`                                                         |
| Which of the two                            | `src/app.tsx`, by the adaptive environment                           |
| Watch                                       | `watch/watchos` in SwiftUI, `watch/wear` in Compose, on `@kgx/watch` |

Screens share a `Timers` and send it orders such as `{ id: 'tea', want: 'run' }`. An order says what
somebody wants. It is never a toggle, so one that arrives twice changes nothing.

A watch runs no JavaScript. It gets a `glance()`, shows it with the same rules in its own language,
and sends orders back, which the phone reads with `readOrder()`. `watch/vectors.json` holds the three
languages to the same answers: `WRITE_VECTORS=1 npx vitest run examples/timers` writes it from
TypeScript, and the tests of the Swift package and of the Gradle module read it.

## Run it

```tsx
import { KgxUiProvider } from '@kgx/ui';
import { REACT_NATIVE_CONTENT_HOST } from '@kgx/renderer-mobile';
import { SAMPLE, Timers, TimersApp } from '@kgx/example-timers';

const timers = new Timers(SAMPLE);

export const Main = () => (
  <KgxUiProvider contentHost={REACT_NATIVE_CONTENT_HOST}>
    <TimersApp timers={timers} />
  </KgxUiProvider>
);
```

Leave `contentHost` out in a browser. `kgx create my-timers --template mobile` makes an Expo app to put it
into.

The TypeScript part is tested in a browser's DOM and through React Native Web. The Swift and Kotlin
sources have not been compiled or run yet.
