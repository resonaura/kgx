# @kgx/glass

Native views of KazumiGX for iOS and Android, as one Expo module:

- `SheetView` (Android 12 and later): blurs what is behind it, also inside the page it lies in. Since Android 13 it bends the picture at its edge like thick glass.
- `ProgressiveView`: a blur that grows from nothing towards one edge.
- `FadeView`: lets the list around it fade towards an end that has more behind it.
- `SourceView` (Android): the page that the other two see.

An app adds this package to its own dependencies, where Expo looks for native code, and registers the views once, before its first screen:

```ts
import { registerGlassPorts } from '@kgx/renderer-mobile/glass';

registerGlassPorts();
```

This also registers what `@kgx/renderer-mobile/expo` offers. The app needs a build of its own: Expo Go does not have this module, and there everything looks as with `registerExpoPorts()`.
