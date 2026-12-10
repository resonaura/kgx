/*
 * Lets Node's type stripping run workspace sources that use `./x.js` specifiers for `.ts` files
 * (the NodeNext convention used by every package). Same hook Haus uses in compile-ui-system.ts.
 * Usage: node --import ./tooling/node/ts-resolve.ts <script.ts>
 */

import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && specifier.endsWith('.js')) {
      try {
        return nextResolve(specifier, context);
      } catch {
        return nextResolve(specifier.replace(/\.js$/, '.ts'), context);
      }
    }
    return nextResolve(specifier, context);
  },
});
