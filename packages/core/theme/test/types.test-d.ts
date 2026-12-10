import { expectTypeOf, test } from 'vitest';
import { defineTheme, defineTokens, extendTheme, resolveTheme } from '../src/index.js';

const palettes = {
  p: {
    id: 'p',
    name: 'P',
    neutral: { hue: 0, chroma: 0 },
    accent: { mode: 'monochrome' as const },
  },
};
const theme = defineTheme({
  id: 't',
  palettes,
  tokens: defineTokens({ radius: { card: 8 }, font: { body: 'Inter' } }),
});

test('token paths are inferred per theme and leaves are widened', () => {
  const r = resolveTheme(theme);
  expectTypeOf(r.token('radius.card')).toEqualTypeOf<number>();
  expectTypeOf(r.token('font.body')).toEqualTypeOf<string>();
  // @ts-expect-error unknown token path
  r.token('radius.panel');
  // @ts-expect-error a group is not a leaf path
  r.token('radius');
});

test('extensions are checked against the parent token types', () => {
  extendTheme(theme, { id: 'u', tokens: { radius: { card: 12 } } });
  // @ts-expect-error wrong leaf type
  extendTheme(theme, { id: 'v', tokens: { radius: { card: 'large' } } });
});
