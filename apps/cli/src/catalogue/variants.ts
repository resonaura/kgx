/* SPDX-License-Identifier: Apache-2.0. */
import type { ComponentVariant, Field, IdlType } from './schema.js';

function conditionalFields(
  common: readonly Field[],
  variants: readonly ComponentVariant[],
): Field[] {
  const result = [...common];
  const known = new Set(common.map((field) => field.name));
  const fields = new Map<string, Field[]>();
  for (const variant of variants)
    for (const field of variant.props) {
      if (known.has(field.name)) continue;
      const group = fields.get(field.name) ?? [];
      group.push(field);
      fields.set(field.name, group);
    }
  for (const group of fields.values()) {
    const first = group[0];
    if (!first) continue;
    const distinct = new Map<string, IdlType>();
    for (const field of group) distinct.set(JSON.stringify(field.type), field.type);
    const members = [...distinct.values()];
    const type: IdlType = members.length === 1 ? first.type : { kind: 'union', members };
    // Requiredness is conditional; the complete branch retains it in `variants`.
    result.push({ ...first, type, optional: true });
  }
  return result;
}

/** Add a useful flat compatibility view without erasing the complete alternative shapes. */
export function conditionalView(
  common: ComponentVariant,
  variants: readonly ComponentVariant[],
): ComponentVariant {
  const roles = new Map<string, Set<string>>();
  for (const variant of variants)
    for (const role of ['props', 'events', 'slots', 'typescriptOnly'] as const)
      for (const entry of variant[role]) {
        const found = roles.get(entry.name) ?? new Set<string>();
        found.add(role);
        roles.set(entry.name, found);
      }
  const singleRole = (name: string, role: string) => {
    const found = roles.get(name);
    return found?.size === 1 && found.has(role);
  };
  const eventSignatures = (name: string) =>
    new Set(
      variants.flatMap((variant) =>
        variant.events
          .filter((event) => event.name === name)
          .map((event) => JSON.stringify([event.payload, event.omitted])),
      ),
    );
  const compatible = {
    ...common,
    props: common.props.filter((entry) => singleRole(entry.name, 'props')),
    events: common.events.filter(
      (entry) => singleRole(entry.name, 'events') && eventSignatures(entry.name).size === 1,
    ),
    slots: common.slots.filter((entry) => singleRole(entry.name, 'slots')),
    typescriptOnly: common.typescriptOnly.filter((entry) =>
      singleRole(entry.name, 'typescriptOnly'),
    ),
  };
  const events = [...compatible.events];
  const eventNames = new Set(events.map((entry) => entry.name));
  const slots = [...compatible.slots];
  const slotNames = new Set(slots.map((entry) => entry.name));
  const typescriptOnly = [...compatible.typescriptOnly];
  const onlyNames = new Set(typescriptOnly.map((entry) => entry.name));
  for (const variant of variants) {
    for (const event of variant.events) {
      if (eventNames.has(event.name) || !singleRole(event.name, 'events')) continue;
      const signatures = eventSignatures(event.name);
      // Conflicting callback shapes are available in each complete variant, not guessed here.
      if (signatures.size !== 1) continue;
      events.push({ ...event, optional: true });
      eventNames.add(event.name);
    }
    for (const slot of variant.slots) {
      if (slotNames.has(slot.name) || !singleRole(slot.name, 'slots')) continue;
      slots.push({ ...slot, optional: true });
      slotNames.add(slot.name);
    }
    for (const entry of variant.typescriptOnly) {
      if (onlyNames.has(entry.name) || !singleRole(entry.name, 'typescriptOnly')) continue;
      typescriptOnly.push({ ...entry, optional: true });
      onlyNames.add(entry.name);
    }
  }
  return {
    ...common,
    props: conditionalFields(
      compatible.props,
      variants.map((variant) => ({
        ...variant,
        props: variant.props.filter((entry) => singleRole(entry.name, 'props')),
      })),
    ),
    events,
    slots,
    typescriptOnly,
    available: variants.every((variant) => variant.available),
  };
}
