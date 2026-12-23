# @kgx/watch

KazumiGX on a wrist. Neither watchOS nor Wear OS runs JavaScript, so this is the design of the kit
in SwiftUI and in Compose, with the tokens of a KGX theme. Both have the same controls, with the
same names, the same order of what a person hears and the same rules.

| Control      | What it does                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------- |
| `WatchTile`  | A thing and how it is. A tap acts, and `more` is a button of its own beside it                    |
| `WatchDial`  | A value for the crown and the bezel. It is told once, when the crown is still                     |
| `WatchPage`  | A list that the crown scrolls, within the edge of a round display                                 |
| `WatchAge`   | Says that what is shown is old                                                                    |
| `WatchAsk`   | A question before something that matters. The answer that changes nothing comes first             |
| `WatchNote`  | What became of the last tap: working, done or trouble, with a sign and words, never only a colour |
| `WatchTheme` | The colours. `standard` is the base theme of KGX                                                  |

In the ambient mode a tile is an outline. Everything a finger hits is at least 44 points or dp.

## Apple Watch

`apple` is a Swift package for watchOS 10 and newer, and has a podspec for projects with CocoaPods.

```swift
import KgxWatch

WatchPage(title: "Kitchen") {
  WatchTile(symbol: "lightbulb", title: "Lamp", detail: "On, 60%", on: true, press: toggle, more: open)
}
.environment(\.watchTheme, .standard)
```

## Wear OS

`android` is a Gradle module for Wear OS 3 and newer. Include it from your own build:

```kotlin
// settings.gradle.kts
include(":kgx-watch")
project(":kgx-watch").projectDir = file("node_modules/@kgx/watch/android")
```

```kotlin
WatchThemed(ambient = ambient) {
  WatchPage("Kitchen") {
    item { WatchTile(painterResource(R.drawable.lamp), "Lamp", "On, 60%", on = true, onPress = ::toggle) }
  }
}
```

## A theme of your own

```ts
import { exportThemeData, resolveTheme } from '@kgx/theme';
import { kotlinTokens, swiftTokens, watchTokens } from '@kgx/watch';

const tokens = watchTokens(exportThemeData(resolveTheme(mine, { appearance: 'dark' })));
```

`swiftTokens(tokens)` and `kotlinTokens(tokens)` are the files. The ones in this package are written
by `WRITE_TOKENS=1 npx vitest run packages/renderers/watch`, and a test fails when the theme has
moved on without them.

## What has been checked

The tokens and their contrast on black. The parts for Wear OS compile in `watch.yml`, and those for
watchOS compile inside the watch app of Haus. Nothing has run on a watch or in a simulator yet.
