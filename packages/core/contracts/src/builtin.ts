import { defineComponentContract } from './contract.js';
import { KIT_CONTRACTS } from './kit.js';

/*
 * Built-in contracts. Slot sets follow the existing Haus kit composition (packages/ui/src/primitives/kit
 * at the extraction commit), e.g. Button = press wrapper → pressable surface → leading icon/spinner →
 * label → GlassRim decoration. Focus and interaction feedback are surface states, not extra nodes.
 */

export const buttonContract = defineComponentContract({
  name: 'button',
  slots: ['root', 'surface', 'leading', 'label', 'decoration'],
  intents: {
    variant: ['plain', 'glass', 'filled'],
    tone: ['neutral', 'critical'],
    size: ['sm', 'md', 'lg'],
  },
  description: 'Pressable action. `decoration` paints above content and never receives input.',
});

export const cardContract = defineComponentContract({
  name: 'card',
  slots: ['surface', 'decoration'],
  intents: { variant: ['plain', 'glass'] },
});

export const inputContract = defineComponentContract({
  name: 'input',
  slots: ['field', 'placeholder', 'decoration'],
  intents: { size: ['sm', 'md', 'lg'] },
});

export const checkboxContract = defineComponentContract({
  name: 'checkbox',
  slots: ['box', 'indicator', 'label'],
  intents: { state: ['unchecked', 'checked', 'indeterminate'] },
});

export const switchContract = defineComponentContract({
  name: 'switch',
  slots: ['track', 'thumb', 'decoration'],
  intents: { state: ['off', 'on'] },
});

export const dialogContract = defineComponentContract({
  name: 'dialog',
  slots: ['backdrop', 'surface', 'title', 'decoration'],
  intents: { kind: ['modal', 'alert'] },
});

export const windowContract = defineComponentContract({
  name: 'window',
  intents: { action: ['minimize', 'maximize', 'restore', 'close'] },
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
  ...KIT_CONTRACTS,
] as const;
