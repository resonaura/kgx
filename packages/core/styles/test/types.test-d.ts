import { expectTypeOf, test } from 'vitest';
import { defineRecipe, defineStyles, px } from '../src/index.js';

test('recipe selections are typed by the declared variants', () => {
  const r = defineRecipe({
    variants: {
      size: { sm: {}, md: { layout: { height: px(36) } } },
      tone: { a: {}, b: { opacity: 0.5 } },
    },
    defaultVariants: { size: 'md' },
  });
  expectTypeOf(r.resolve)
    .parameter(0)
    .toEqualTypeOf<{ readonly size?: 'sm' | 'md'; readonly tone?: 'a' | 'b' } | undefined>();
  // @ts-expect-error unknown option
  r.resolve({ size: 'xl' });
  // @ts-expect-error unknown axis
  r.resolve({ color: 'red' });
});

test('invalid declarations are compile errors', () => {
  defineRecipe({
    // @ts-expect-error misspelled nested layout property
    variants: { size: { sm: { layout: { heigth: px(1) } } } },
  });
  defineRecipe({
    // @ts-expect-error unknown top-level style property
    variants: { size: { sm: { opacity: 1, glow: true } } },
  });
  defineRecipe({
    variants: { size: { sm: {} } },
    // @ts-expect-error default must be a declared option
    defaultVariants: { size: 'lg' },
  });
  defineRecipe({
    variants: { size: { sm: {} } },
    // @ts-expect-error compound conditions must reference declared options
    compoundVariants: [{ when: { size: 'lg' }, style: {} }],
  });
  // @ts-expect-error invalid enum value
  defineStyles({ root: { layout: { direction: 'diagonal' } } });
  // @ts-expect-error unknown property
  defineStyles({ root: { colour: 'red' } });
  expectTypeOf(defineStyles({ a: {}, b: {} })).toHaveProperty('b');
});
