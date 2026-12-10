import { defineComponentContract } from './contract.js';

/*
 * Built-in contracts. Slot sets follow the existing Haus kit composition (packages/ui/src/primitives/kit
 * at the extraction commit), e.g. Button = press wrapper → pressable surface → leading icon/spinner →
 * label → GlassRim decoration. Focus and interaction feedback are surface states, not extra nodes.
 */

export const buttonContract = defineComponentContract({
  name: 'button',
  slots: ['root', 'surface', 'leading', 'label', 'decoration'],
  description: 'Pressable action. `decoration` paints above content and never receives input.',
});

export const cardContract = defineComponentContract({
  name: 'card',
  slots: ['surface', 'decoration'],
});

export const inputContract = defineComponentContract({
  name: 'input',
  slots: ['field', 'placeholder', 'decoration'],
});

export const checkboxContract = defineComponentContract({
  name: 'checkbox',
  slots: ['box', 'indicator', 'label'],
});

export const switchContract = defineComponentContract({
  name: 'switch',
  slots: ['track', 'thumb', 'decoration'],
});

export const dialogContract = defineComponentContract({
  name: 'dialog',
  slots: ['backdrop', 'surface', 'title', 'decoration'],
});

export const windowContract = defineComponentContract({
  name: 'window',
  slots: ['frame', 'titlebar', 'caption', 'controls', 'decoration'],
  description: 'Custom window chrome. Optional: apps may keep native decorations.',
});

export const BUILTIN_CONTRACTS = [
  buttonContract,
  cardContract,
  inputContract,
  checkboxContract,
  switchContract,
  dialogContract,
  windowContract,
] as const;
