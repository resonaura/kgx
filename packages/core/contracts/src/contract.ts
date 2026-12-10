/**
 * A component contract names the visual slots a component exposes. Contracts are open: any
 * library or application can declare its own (Haus declares its device tiles this way) and themes
 * get typed slot keys for it. Slot order documents the default paint order, back to front.
 */
export interface ComponentContract<N extends string = string, S extends string = string> {
  readonly name: N;
  readonly slots: readonly S[];
  /**
   * Intent axes a component exposes to themes (e.g. button `variant: plain | glass | filled`). A
   * theme maps intents onto its own recipe options; unmapped intents pass through by name.
   */
  readonly intents?: Readonly<Record<string, readonly string[]>>;
  readonly description?: string;
}

export type SlotOf<C> = C extends ComponentContract<string, infer S> ? S : never;

const NAME = /^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)*$/;

export function defineComponentContract<const N extends string, const S extends string>(
  contract: ComponentContract<N, S>,
): ComponentContract<N, S> {
  if (!NAME.test(contract.name))
    throw new Error(
      `Component name "${contract.name}" must be lowercase kebab-case, optionally dot-namespaced`,
    );
  const unique = new Set(contract.slots);
  if (unique.size !== contract.slots.length)
    throw new Error(`Component "${contract.name}" declares a slot twice`);
  for (const [axis, options] of Object.entries(contract.intents ?? {})) {
    if (new Set(options).size !== options.length || options.length === 0)
      throw new Error(`Component "${contract.name}" intent "${axis}" needs distinct options`);
  }
  return Object.freeze({ ...contract, slots: Object.freeze([...contract.slots]) });
}
