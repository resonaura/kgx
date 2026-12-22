# Renderer parity

Written by `pnpm parity`; do not edit. Scenes are specimens of the Studio gallery at 390 pixels
in dark and at 900 in light, at rest and with their first menu or dialog open. The browser
renderer is the reference. The other side is the React Native renderer over react-native-web.

- Scenes: 754. The same: 736. Known to differ: 18. Broken: 0.
- Components of `@kgx/ui`: 822. Drawn by a scene: 817.

Differences are in `apps/parity/known.json` and components without a scene in
`apps/parity/exceptions.json`. Neither list is a pass.
