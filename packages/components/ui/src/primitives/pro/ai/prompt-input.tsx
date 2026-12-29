/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  type BorderSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { Box, Pressable, Row, Stack, Text } from '../../elements.js';
import { KgxPopover, KgxTextArea } from '../../feedback.js';
import { KgxIcon } from '../../icons/lucide.js';
import { Button } from '../../kit/button.js';
import { Input } from '../../kit/input.js';
import { Chip } from '../../display/badge-chip.js';
import { useSay } from '../../provider/language.js';

function hairline(): BorderSpec {
  return { width: 1, style: 'solid', color: colorToken('border') };
}

export interface ModelOption {
  readonly id: string;
  readonly name: string;
  readonly provider?: string;
  readonly description?: string;
  readonly badge?: string;
  readonly disabled?: boolean;
}

const ModelSelectorContext = React.createContext<{
  readonly selectedId: string;
  readonly query: string;
  readonly setQuery: (q: string) => void;
  readonly selectModel: (id: string) => void;
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly selectedModel?: ModelOption;
}>({
  selectedId: '',
  query: '',
  setQuery: () => {},
  selectModel: () => {},
  open: false,
  setOpen: () => {},
});

function ModelSelectorRoot({
  models = [],
  value,
  defaultValue = '',
  onValueChange,
  showSearch = true,
  className,
  style,
  children,
}: {
  readonly models?: readonly ModelOption[];
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (id: string) => void;
  readonly showSearch?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const [internal, setInternal] = React.useState(defaultValue || models[0]?.id || '');
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const selectedId = value ?? internal;
  const selectedModel = models.find((m) => m.id === selectedId);
  const filtered = query
    ? models.filter(
        (m) =>
          m.name.toLowerCase().includes(query.toLowerCase()) ||
          (m.provider ?? '').toLowerCase().includes(query.toLowerCase()),
      )
    : models;

  const selectModel = React.useCallback(
    (id: string) => {
      if (value === undefined) setInternal(id);
      onValueChange?.(id);
      setOpen(false);
    },
    [value, onValueChange],
  );

  return (
    <ModelSelectorContext.Provider
      value={{ selectedId, query, setQuery, selectModel, open, setOpen, selectedModel }}
    >
      <Box className={className} style={style}>
        <KgxPopover
          open={open}
          placement="bottom"
          onOpenChange={setOpen}
          trigger={children ?? <ModelSelectorTrigger />}
        >
          <Stack gapPx={6} style={{ layout: { minWidth: px(240), padding: insets(8) } }}>
            {showSearch && <ModelSelectorSearch />}
            {filtered.map((m) => (
              <ModelSelectorItem key={m.id} model={m} />
            ))}
          </Stack>
        </KgxPopover>
      </Box>
    </ModelSelectorContext.Provider>
  );
}

function ModelSelectorTrigger({ label }: { readonly label?: string }): React.ReactElement {
  const t = useSay();
  const { selectedModel, open, setOpen } = React.useContext(ModelSelectorContext);
  return (
    <Button size="sm" variant="outline" onPress={() => setOpen(!open)}>
      <Row gapPx={6} align="center">
        <Text size={13}>{label ?? selectedModel?.name ?? t('Select model')}</Text>
        <KgxIcon name="chevron-down" size={13} />
      </Row>
    </Button>
  );
}

function ModelSelectorSearch(): React.ReactElement {
  const t = useSay();
  const { query, setQuery } = React.useContext(ModelSelectorContext);
  return <Input value={query} placeholder={t('Filter models...')} onChange={setQuery} />;
}

function ModelSelectorGroup({
  title,
  children,
}: {
  readonly title: string;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack gapPx={4}>
      <Text size={11} weight={600} tone="muted">
        {title}
      </Text>
      {children}
    </Stack>
  );
}

function ModelSelectorItem({ model }: { readonly model: ModelOption }): React.ReactElement {
  const { selectedId, selectModel } = React.useContext(ModelSelectorContext);
  const selected = model.id === selectedId;
  return (
    <Pressable
      disabled={model.disabled}
      onActivate={() => selectModel(model.id)}
      style={{
        layout: { width: pct(100), padding: insets(6, 8) },
        material: selected ? new SolidMaterial(colorToken('surfaceSecondary')) : undefined,
        corners: corners(6),
      }}
    >
      <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
        <Stack gapPx={1}>
          <Row gapPx={6} align="center">
            <Text size={13} weight={selected ? 600 : 500}>
              {model.name}
            </Text>
            {model.badge && (
              <Chip size="sm" variant="soft">
                {model.badge}
              </Chip>
            )}
          </Row>
          {model.description && (
            <Text size={11.5} tone="muted">
              {model.description}
            </Text>
          )}
        </Stack>
        {selected && (
          <Box style={{ typography: { color: colorToken('accent') } }}>
            <KgxIcon name="check" size={14} />
          </Box>
        )}
      </Row>
    </Pressable>
  );
}

export const ModelSelector = Object.assign(ModelSelectorRoot, {
  Trigger: ModelSelectorTrigger,
  Content: Stack,
  Group: ModelSelectorGroup,
  Item: ModelSelectorItem,
  Search: ModelSelectorSearch,
});

export function usePromptInputTokens(text: string): number {
  return React.useMemo(() => (text.trim() ? Math.max(1, Math.ceil(text.length / 4)) : 0), [text]);
}

const PromptInputContext = React.createContext<{
  readonly value: string;
  readonly setValue: (v: string) => void;
  readonly submit: () => void;
  readonly status: 'idle' | 'submitted' | 'streaming' | 'error';
  readonly onStop?: () => void;
  readonly placeholder: string;
  readonly disabled: boolean;
}>({
  value: '',
  setValue: () => {},
  submit: () => {},
  status: 'idle',
  placeholder: 'Message...',
  disabled: false,
});

function PromptInputRoot({
  value: controlledValue,
  defaultValue = '',
  onValueChange,
  onSubmit,
  onStop,
  status = 'idle',
  placeholder: ownPlaceholder,
  isDisabled = false,
  className,
  style,
  children,
}: {
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (v: string) => void;
  readonly onSubmit?: (value: string) => void;
  readonly onStop?: () => void;
  readonly status?: 'idle' | 'submitted' | 'streaming' | 'error';
  readonly placeholder?: string;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const placeholder = ownPlaceholder ?? t('Ask anything...');
  const [internal, setInternal] = React.useState(defaultValue);
  const value = controlledValue ?? internal;
  const tokenCount = usePromptInputTokens(value);

  const setValue = React.useCallback(
    (next: string) => {
      if (controlledValue === undefined) setInternal(next);
      onValueChange?.(next);
    },
    [controlledValue, onValueChange],
  );

  const submit = React.useCallback(() => {
    const trimmed = value.trim();
    if (!trimmed || isDisabled) return;
    onSubmit?.(trimmed);
    if (controlledValue === undefined) setInternal('');
  }, [value, isDisabled, onSubmit, controlledValue]);

  return (
    <PromptInputContext.Provider
      value={{ value, setValue, submit, status, onStop, placeholder, disabled: isDisabled }}
    >
      <Box
        className={className}
        dataKind="prompt-input"
        style={composeStyles(
          {
            layout: {
              width: pct(100),
              padding: insets(10),
              display: 'flex',
              direction: 'column',
              gap: px(8),
            },
            material: new SolidMaterial(colorToken('surface')),
            corners: corners(14),
            border: hairline(),
          },
          style,
        )}
      >
        {children ?? (
          <>
            <PromptInputTextarea />
            <PromptInputFooter>
              <Text size={11.5} tone="muted">
                {t('{tokenCount} tokens', { tokenCount })}
              </Text>
              <PromptInputSubmit />
            </PromptInputFooter>
          </>
        )}
      </Box>
    </PromptInputContext.Provider>
  );
}

function PromptInputHeader({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row gapPx={6} align="center" wrap>
      {children}
    </Row>
  );
}

function PromptInputBody({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <Stack gapPx={6}>{children}</Stack>;
}

function PromptInputFooter({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
      {children}
    </Row>
  );
}

function PromptInputTextarea({
  placeholder: propPlaceholder,
  rows = 3,
}: {
  readonly placeholder?: string;
  readonly rows?: number;
}): React.ReactElement {
  const ctx = React.useContext(PromptInputContext);
  return (
    <KgxTextArea
      value={ctx.value}
      placeholder={propPlaceholder ?? ctx.placeholder}
      disabled={ctx.disabled}
      rows={rows}
      onChange={ctx.setValue}
    />
  );
}

function PromptInputSubmit(): React.ReactElement {
  const t = useSay();
  const ctx = React.useContext(PromptInputContext);
  if (ctx.status === 'streaming' && ctx.onStop) {
    return (
      <Button
        size="sm"
        variant="danger"
        icon={<KgxIcon name="stop" size={13} />}
        onPress={ctx.onStop}
      >
        {t('Stop')}
      </Button>
    );
  }
  return (
    <Button
      size="sm"
      variant="primary"
      icon={<KgxIcon name="arrow-up" size={14} />}
      isDisabled={ctx.disabled || !ctx.value.trim()}
      isPending={ctx.status === 'submitted'}
      onPress={ctx.submit}
    >
      {t('Send')}
    </Button>
  );
}

function PromptInputTools({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row gapPx={4} align="center">
      {children}
    </Row>
  );
}

export const PromptInput = Object.assign(PromptInputRoot, {
  Header: PromptInputHeader,
  Body: PromptInputBody,
  Footer: PromptInputFooter,
  Textarea: PromptInputTextarea,
  Submit: PromptInputSubmit,
  Tools: PromptInputTools,
  Tool: Button,
  Attachments: PromptInputHeader,
});
