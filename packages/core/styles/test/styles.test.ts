import { describe, expect, it } from 'vitest';
import { StyleRecipe, mergeStyleSpecs } from '@kazumigx/ir';
import { defineRecipe, defineStyles, px } from '../src/index.js';

const button = defineRecipe({
  base: { layout: { alignItems: 'center', justifyContent: 'center', gap: px(8) } },
  variants: {
    size: {
      sm: { layout: { height: px(28) } },
      md: { layout: { height: px(36) } },
      lg: { layout: { height: px(44) } },
    },
    tone: { plain: {}, quiet: { opacity: 0.7 } },
  },
  defaultVariants: { size: 'md' },
  compoundVariants: [{ when: { size: 'sm', tone: 'quiet' }, style: { opacity: 0.5 } }],
});

describe('defineRecipe', () => {
  it('applies defaults, variants, compounds, and overrides in a fixed order', () => {
    expect(button.resolve().layout?.height).toEqual(px(36));
    expect(button.resolve({ size: 'lg' }).layout).toEqual({
      alignItems: 'center',
      justifyContent: 'center',
      gap: px(8),
      height: px(44),
    });
    expect(button.resolve({ size: 'sm', tone: 'quiet' }).opacity).toBe(0.5);
    expect(button.resolve({ size: 'md', tone: 'quiet' }).opacity).toBe(0.7);
    expect(button.resolve({ size: 'sm' }, { opacity: 0.2 }).opacity).toBe(0.2);
  });

  it('matches the IR StyleRecipe merge semantics for non-compound recipes', () => {
    const plain = defineRecipe({
      base: { opacity: 1, layout: { gap: px(4) } },
      variants: {
        size: { sm: { layout: { height: px(20) } }, lg: { layout: { height: px(40) } } },
      },
      defaultVariants: { size: 'sm' },
    });
    const legacy: StyleRecipe = plain.toStyleRecipe('plain');
    expect(plain.resolve({ size: 'lg' })).toEqual(legacy.resolve({ size: 'lg' }));
    expect(plain.resolve()).toEqual(
      mergeStyleSpecs({ opacity: 1, layout: { gap: px(4) } }, { layout: { height: px(20) } }),
    );
  });

  it('caches static resolutions by canonical selection', () => {
    expect(button.resolve({ size: 'md' })).toBe(button.resolve());
  });

  it('rejects untyped runtime options instead of ignoring them', () => {
    expect(() => button.resolve({ size: 'xl' } as never)).toThrow(/Unknown option "xl"/);
  });

  it('refuses to lower compound recipes into StyleRecipe silently', () => {
    expect(() => button.toStyleRecipe('button')).toThrow(/compound/);
  });
});

describe('defineStyles', () => {
  it('keeps names and freezes values for identity interning', () => {
    const styles = defineStyles({
      root: { layout: { direction: 'column', gap: px(12) } },
      header: { layout: { direction: 'row' } },
    });
    expect(Object.isFrozen(styles.root)).toBe(true);
    expect(styles.header.layout?.direction).toBe('row');
  });
});
