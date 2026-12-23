# Renderer parity

Written by `pnpm parity`; do not edit. Scenes are specimens of the Studio gallery at 390 pixels
in dark and at 900 in light, at rest and with their first menu or dialog open. The browser
renderer is the reference. Compared with it are the React Native renderer over react-native-web,
and KGX Native: the engine itself, compiled to WebAssembly, with its own layout, text and shaders.

- Scenes: 1536. The same: 1485. Known to differ: 51. Broken: 0.
- Components of `@kgx/ui`: 823. Drawn by a scene: 818.

Differences are in `apps/parity/known.json` and components without a scene in
`apps/parity/exceptions.json`. Neither list is a pass.
