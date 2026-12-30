/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { SystemDialogHost, SystemDialogSpec } from '@kgx/host';
import { insets, pct, px } from '@kgx/ir';
import {
  AlertDialog,
  Box,
  Button,
  Input,
  ScrollView,
  SecureField,
  Stack,
  SystemDialogHostProvider,
  Text,
  useKgxUi,
} from '@kgx/ui';
import type {
  ActiveSystemPrompt,
  SystemDialogsPort,
  SystemPromptAction,
  SystemPromptField,
} from '../core/system-dialogs.js';
import { useLocalize } from '../locale/i18n.js';
import { usePortSelector, useShell, useShellSelector } from './context.js';

interface FloatingEntry {
  readonly spec: SystemDialogSpec;
  readonly rank: number;
}

const EMPTY_ENTRIES: readonly FloatingEntry[] = [];
const NOOP_SUBSCRIBE = (): (() => void) => () => undefined;
const READ_EMPTY_ENTRIES = (): readonly FloatingEntry[] => EMPTY_ENTRIES;

class DesktopDialogStore {
  private readonly specs = new Map<string, SystemDialogSpec>();
  private insertionOrder: string[] = [];
  private stackOrder: string[] = [];
  private snapshot: readonly FloatingEntry[] = [];
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly state = (): readonly FloatingEntry[] => this.snapshot;

  readonly host: SystemDialogHost = {
    upsert: (spec) => {
      const isNew = !this.specs.has(spec.id);
      this.specs.set(spec.id, spec);
      if (isNew) {
        this.insertionOrder = [...this.insertionOrder, spec.id];
        this.stackOrder = [...this.stackOrder, spec.id];
      }
      this.emit();
    },
    remove: (id) => {
      if (!this.specs.delete(id)) return;
      this.insertionOrder = this.insertionOrder.filter((other) => other !== id);
      this.stackOrder = this.stackOrder.filter((other) => other !== id);
      this.emit();
    },
  };

  readonly raise = (id: string): void => {
    if (!this.specs.has(id) || this.stackOrder.at(-1) === id) return;
    this.stackOrder = [...this.stackOrder.filter((other) => other !== id), id];
    this.emit();
  };

  readonly topmost = (): SystemDialogSpec | undefined => {
    const id = this.stackOrder.at(-1);
    return id !== undefined ? this.specs.get(id) : undefined;
  };

  private emit(): void {
    const rankOf = new Map<string, number>();
    this.stackOrder.forEach((id, index) => rankOf.set(id, index + 1));
    this.snapshot = this.insertionOrder.flatMap((id) => {
      const spec = this.specs.get(id);
      return spec ? [{ spec, rank: rankOf.get(id) ?? 1 }] : [];
    });
    for (const listener of this.listeners) listener();
  }
}

const DesktopDialogStoreContext = React.createContext<DesktopDialogStore | null>(null);

/** Provides the top-level floating system dialog layer so app dialogs escape calling windows. */
export function DesktopSystemDialogProvider({
  children,
}: {
  readonly children: React.ReactNode;
}): React.ReactElement {
  const [store] = React.useState(() => new DesktopDialogStore());
  return (
    <DesktopDialogStoreContext.Provider value={store}>
      <SystemDialogHostProvider host={store.host}>{children}</SystemDialogHostProvider>
    </DesktopDialogStoreContext.Provider>
  );
}

/** Renders all active floating system dialogs above windows, Dock, and widgets on the desktop. */
export const DesktopDialogOutlet = React.memo(
  function DesktopDialogOutlet(): React.ReactElement | null {
    const store = React.useContext(DesktopDialogStoreContext);
    const { host, contentHost } = useKgxUi();
    const entries = React.useSyncExternalStore(
      store ? store.subscribe : NOOP_SUBSCRIBE,
      store ? store.state : READ_EMPTY_ENTRIES,
      store ? store.state : READ_EMPTY_ENTRIES,
    );
    const screen = useShellSelector(
      ({ desktop }) =>
        desktop.screens.find((s) => s.id === desktop.screen)?.frame ??
        desktop.screens[0]?.frame ?? { x: 0, y: 0, width: 1280, height: 800 },
      (a, b) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height,
    );

    React.useEffect(() => {
      if (!store || entries.length === 0) return undefined;
      return host.subscribeEscape?.(() => {
        const top = store.topmost();
        if (top?.dismissible) top.onClose();
      });
    }, [entries.length, host, store]);

    if (!store || entries.length === 0) return null;

    // Keep DOM order stable so raising a sibling dialog via zIndex never resets input focus.
    const ordered =
      contentHost === host && host.target === 'react-dom'
        ? entries
        : entries.toSorted((a, b) => a.rank - b.rank);

    return (
      <Box
        dataKind="system-dialog-layer"
        style={{
          layout: {
            position: 'absolute',
            inset: insets(0),
            zIndex: 8100,
            overflow: 'visible',
          },
          pointerEvents: 'none',
        }}
      >
        {ordered.map(({ spec, rank }) => (
          <Box
            key={spec.id}
            dataKind="system-dialog-slot"
            dataAttrs={{ 'data-dialog-id': spec.id }}
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(screen.x), top: px(screen.y) },
                width: px(screen.width),
                height: px(screen.height),
                zIndex: rank,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: insets(20),
                overflow: 'visible',
              },
              pointerEvents: 'none',
            }}
          >
            {spec.render({
              independent: false,
              raise: () => store.raise(spec.id),
            })}
          </Box>
        ))}
      </Box>
    );
  },
);

function PromptInput({
  field: { id, label, placeholder, kind },
  ...rest
}: {
  readonly field: SystemPromptField;
  readonly value: string;
  readonly autoFocus: boolean;
  readonly onChange: (value: string) => void;
  readonly onSubmit: () => void;
}): React.ReactElement {
  const localize = useLocalize();
  const shared = {
    'aria-label': localize(label ?? placeholder ?? id),
    ...(placeholder === undefined ? {} : { placeholder: localize(placeholder) }),
    ...rest,
  };
  return kind === 'password' ? <SecureField {...shared} /> : <Input fullWidth {...shared} />;
}

const DEFAULT_ACTIONS: readonly SystemPromptAction[] = [
  { id: 'ok', label: 'OK', variant: 'primary' },
];

function mapActionVariant(
  variant: SystemPromptAction['variant'],
): 'primary' | 'secondary' | 'danger' {
  if (variant === 'destructive') return 'danger';
  if (variant === 'secondary') return 'secondary';
  return 'primary';
}

function SystemPromptCard({
  prompt,
  dialogs,
}: {
  readonly prompt: ActiveSystemPrompt;
  readonly dialogs: SystemDialogsPort;
}): React.ReactElement {
  const localize = useLocalize();
  const fields = prompt.fields ?? [];
  const actions = prompt.actions && prompt.actions.length > 0 ? prompt.actions : DEFAULT_ACTIONS;
  const [values, setValues] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((field) => [field.id, field.defaultValue ?? ''])),
  );
  const submitAction =
    actions.find((a) => a.variant === 'primary') ??
    actions[actions.length - 1] ??
    DEFAULT_ACTIONS[0]!;

  const submit = (actionId: string): void => {
    dialogs.respond(prompt.id, { action: actionId, values: { ...values } });
  };

  return (
    <AlertDialog
      id={prompt.id}
      open
      title={localize(prompt.title)}
      description={prompt.description && localize(prompt.description)}
      dismissible={prompt.dismissible ?? true}
      onOpenChange={(open) => {
        if (!open) dialogs.dismiss(prompt.id);
      }}
      actions={
        <>
          {actions.map((action) => (
            <Button
              key={action.id}
              variant={mapActionVariant(action.variant)}
              onPress={() => submit(action.id)}
            >
              {localize(action.label)}
            </Button>
          ))}
        </>
      }
    >
      {prompt.choices && prompt.choices.length > 0 && (
        <ScrollView style={{ layout: { width: pct(100), maxHeight: px(280) } }}>
          <Stack gapPx={6}>
            {prompt.choices.map(({ id, label }) => (
              <Button key={id} fullWidth variant="secondary" onPress={() => submit(id)}>
                {label}
              </Button>
            ))}
          </Stack>
        </ScrollView>
      )}
      {fields.length > 0 && (
        <Stack gapPx={8}>
          {fields.map((field, index) => (
            <Stack key={field.id} gapPx={4}>
              {field.label !== undefined && (
                <Text size={12} tone="secondary">
                  {localize(field.label)}
                </Text>
              )}
              <PromptInput
                field={field}
                autoFocus={index === 0}
                value={values[field.id] ?? ''}
                onChange={(next) => setValues((prev) => ({ ...prev, [field.id]: next }))}
                onSubmit={() => submit(submitAction.id)}
              />
            </Stack>
          ))}
        </Stack>
      )}
    </AlertDialog>
  );
}

function ActivePrompts({
  dialogs,
}: {
  readonly dialogs: SystemDialogsPort;
}): React.ReactElement | null {
  const list = usePortSelector(dialogs, (state) => state);
  if (list.length === 0) return null;
  return (
    <>
      {list.map((prompt) => (
        <SystemPromptCard key={prompt.id} prompt={prompt} dialogs={dialogs} />
      ))}
    </>
  );
}

/** Renders imperative `ports.systemDialogs` requests on the floating desktop dialog layer. */
export const ActiveSystemPrompts = React.memo(
  function ActiveSystemPrompts(): React.ReactElement | null {
    const { systemDialogs } = useShell().ports;
    if (!systemDialogs) return null;
    return <ActivePrompts dialogs={systemDialogs} />;
  },
);
