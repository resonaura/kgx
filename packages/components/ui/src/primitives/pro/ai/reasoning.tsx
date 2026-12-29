/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  type BorderSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { useKgxUi } from '../../context.js';
import { Box, Pressable, Row, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { Chip } from '../../display/badge-chip.js';
import { Link } from '../../navigation/breadcrumbs.js';
import { useSay } from '../../provider/language.js';

function borderBox(): BorderSpec {
  return { width: 1, style: 'solid', color: colorToken('borderSubtle') };
}

export interface ChainOfThoughtStepData {
  readonly id?: string;
  readonly title: string;
  readonly description?: string;
  readonly status?: 'complete' | 'active' | 'pending';
}

const CollapsibleContext = React.createContext<{
  readonly isOpen: boolean;
  readonly toggle: () => void;
}>({ isOpen: false, toggle: () => {} });

function ChainOfThoughtRoot({
  title: ownTitle,
  steps = [],
  defaultOpen = false,
  isOpen: controlledOpen,
  onOpenChange,
  className,
  style,
  children,
}: {
  readonly title?: string;
  readonly steps?: readonly ChainOfThoughtStepData[];
  readonly defaultOpen?: boolean;
  readonly isOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const title = ownTitle ?? t('Chain of thought');
  const { theme } = useKgxUi();
  const [internal, setInternal] = React.useState(defaultOpen);
  const isOpen = controlledOpen ?? internal;
  const toggle = () => {
    const next = !isOpen;
    if (controlledOpen === undefined) setInternal(next);
    onOpenChange?.(next);
  };

  return (
    <CollapsibleContext.Provider value={{ isOpen, toggle }}>
      <Box
        className={className}
        dataKind="chain-of-thought"
        style={composeStyles(
          {
            layout: {
              width: pct(100),
              padding: insets(12, 14),
              display: 'flex',
              direction: 'column',
              gap: px(10),
            },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            corners: corners(theme.palette.radii.card),
            border: borderBox(),
          },
          style,
        )}
      >
        {children ?? (
          <>
            <ChainOfThoughtTrigger>{title}</ChainOfThoughtTrigger>
            <ChainOfThoughtContent>
              {steps.map((s, idx) => (
                <ChainOfThoughtStep key={s.id ?? idx} {...s} />
              ))}
            </ChainOfThoughtContent>
          </>
        )}
      </Box>
    </CollapsibleContext.Provider>
  );
}

function ChainOfThoughtTrigger({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const { isOpen, toggle } = React.useContext(CollapsibleContext);
  return (
    <Pressable onActivate={toggle} style={{ layout: { width: pct(100) }, cursor: 'pointer' }}>
      <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
        <Row gapPx={8} align="center">
          <Box style={{ typography: { color: colorToken('accent') } }}>
            <KgxIcon name="sparkles" size={14} />
          </Box>
          <Text size={13} weight={600}>
            {children ?? t('Thought process')}
          </Text>
        </Row>
        <Box style={{ typography: { color: colorToken('textMuted') } }}>
          <KgxIcon name={isOpen ? 'chevron-down' : 'chevron-right'} size={14} />
        </Box>
      </Row>
    </Pressable>
  );
}

function ChainOfThoughtContent({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const { isOpen } = React.useContext(CollapsibleContext);
  if (!isOpen) return null;
  return <Stack gapPx={8}>{children}</Stack>;
}

function ChainOfThoughtStep({
  title,
  description,
  status = 'complete',
  children,
}: {
  readonly title: string;
  readonly description?: string;
  readonly status?: 'complete' | 'active' | 'pending';
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row gapPx={8} align="start">
      <Box
        style={{ typography: { color: colorToken(status === 'complete' ? 'success' : 'accent') } }}
      >
        {status === 'complete' ? (
          <KgxIcon name="success" size={14} />
        ) : (
          <KgxIcon name={status === 'active' ? 'loader' : 'circle'} size={14} />
        )}
      </Box>
      <Stack gapPx={3}>
        <Text size={13} weight={500}>
          {title}
        </Text>
        {description && (
          <Text size={12} tone="muted">
            {description}
          </Text>
        )}
        {children}
      </Stack>
    </Row>
  );
}

function ChainOfThoughtSearchResult({
  title,
  url,
}: {
  readonly title: string;
  readonly url?: string;
}): React.ReactElement {
  if (url) return <Link href={url}>{title}</Link>;
  return (
    <Chip size="sm" variant="soft">
      {title}
    </Chip>
  );
}

export const ChainOfThought = Object.assign(ChainOfThoughtRoot, {
  Trigger: ChainOfThoughtTrigger,
  Content: ChainOfThoughtContent,
  Step: ChainOfThoughtStep,
  SearchResults: Row,
  SearchResult: ChainOfThoughtSearchResult,
});

function ReasoningRoot({
  isStreaming = false,
  duration,
  defaultOpen = false,
  isOpen: controlledOpen,
  onOpenChange,
  title,
  className,
  style,
  children,
}: {
  readonly isStreaming?: boolean;
  readonly duration?: number;
  readonly defaultOpen?: boolean;
  readonly isOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly title?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const [internal, setInternal] = React.useState(defaultOpen || isStreaming);
  const isOpen = controlledOpen ?? internal;
  const toggle = () => {
    const next = !isOpen;
    if (controlledOpen === undefined) setInternal(next);
    onOpenChange?.(next);
  };
  const label =
    title ?? (isStreaming ? 'Thinking...' : duration ? `Thought for ${duration}s` : 'Reasoning');

  return (
    <CollapsibleContext.Provider value={{ isOpen, toggle }}>
      <Box
        className={className}
        dataKind="reasoning"
        style={composeStyles(
          {
            layout: {
              width: pct(100),
              padding: insets(10, 14),
              display: 'flex',
              direction: 'column',
              gap: px(8),
            },
            material: new SolidMaterial(rgba(128, 128, 140, 0.05)),
            corners: corners(theme.palette.radii.card),
            border: borderBox(),
          },
          style,
        )}
      >
        {typeof children === 'string' ? (
          <>
            <ChainOfThoughtTrigger>{label}</ChainOfThoughtTrigger>
            <ChainOfThoughtContent>
              <Text size={12.5} tone="muted">
                {children}
              </Text>
            </ChainOfThoughtContent>
          </>
        ) : (
          children
        )}
      </Box>
    </CollapsibleContext.Provider>
  );
}

export const Reasoning = Object.assign(ReasoningRoot, {
  Trigger: ChainOfThoughtTrigger,
  Content: ChainOfThoughtContent,
  Text,
});
