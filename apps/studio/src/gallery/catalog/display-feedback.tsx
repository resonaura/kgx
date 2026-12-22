/* SPDX-License-Identifier: Apache-2.0. */
import { useState } from 'react';
import { px } from '@kgx/ir';
import {
  ActionBar,
  Alert,
  AlertDialog,
  Avatar,
  AvatarGroup,
  Badge,
  Button,
  Chip,
  EmptyState,
  HoverCard,
  ItemCard,
  Kbd,
  KgxIcon,
  ListView,
  Meter,
  NumberValue,
  PressableFeedback,
  ProgressCircle,
  Rating,
  Row,
  ScrollShadow,
  Separator,
  Skeleton,
  Stack,
  Text,
  TrendChip,
} from '@kgx/ui';
import type { Category } from '../types.js';
import { extraDisplaySpecimens } from './display-extra.js';

function AlertDialogSpecimen() {
  const [open, setOpen] = useState(false);
  return (
    <Row gapPx={12} align="center">
      <Button size="sm" variant="danger-soft" onPress={() => setOpen(true)}>
        Revoke access token
      </Button>
      <AlertDialog isOpen={open} onOpenChange={setOpen}>
        <AlertDialog.Backdrop>
          <AlertDialog.Container>
            <AlertDialog.Icon status="danger" />
            <AlertDialog.Header>
              <AlertDialog.Heading>Revoke API token?</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <Text size={13.5} tone="secondary">
                Active integrations using this token will lose access immediately.
              </Text>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button size="sm" variant="ghost" onPress={() => setOpen(false)}>
                Cancel
              </Button>
              <Button size="sm" variant="danger" onPress={() => setOpen(false)}>
                Revoke
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
    </Row>
  );
}

export const displayFeedbackCategory: Category = {
  id: 'display-feedback',
  title: 'Display & Feedback',
  specimens: [
    {
      name: 'Alert',
      description: 'Status callouts with accent, success, warning, and critical tones.',
      wide: true,
      render: () => (
        <Stack gapPx={10}>
          <Alert status="accent">
            <Alert.Title>Theme tokens synced</Alert.Title>
            <Alert.Description>
              Changes propagate immediately to DOM and Canvas surfaces.
            </Alert.Description>
          </Alert>
          <Alert status="success">
            <Alert.Title>All verification gates passing</Alert.Title>
            <Alert.Description>
              Architecture boundaries and lint checks reported zero issues.
            </Alert.Description>
          </Alert>
        </Stack>
      ),
    },
    {
      name: 'AlertDialog',
      contract: 'dialog',
      description: 'Destructive or high-impact confirmation dialog with status icon and actions.',
      render: () => <AlertDialogSpecimen />,
    },
    {
      name: 'Avatar',
      description:
        'Circular profile avatar supporting image fallback, initials, and status colors.',
      render: () => (
        <Row gapPx={12} align="center">
          <Avatar size="sm">
            <Avatar.Fallback>AV</Avatar.Fallback>
          </Avatar>
          <Avatar size="md" color="accent">
            <Avatar.Fallback>MK</Avatar.Fallback>
          </Avatar>
          <Avatar size="lg" color="success" variant="soft">
            <Avatar.Fallback>KG</Avatar.Fallback>
          </Avatar>
        </Row>
      ),
    },
    {
      name: 'AvatarGroup',
      description:
        'Overlapping avatar stack clipping excess contributors behind an overflow counter.',
      render: () => (
        <AvatarGroup>
          <Avatar>
            <Avatar.Fallback>AV</Avatar.Fallback>
          </Avatar>
          <Avatar color="accent">
            <Avatar.Fallback>MK</Avatar.Fallback>
          </Avatar>
          <Avatar color="success">
            <Avatar.Fallback>LT</Avatar.Fallback>
          </Avatar>
          <Avatar color="warning">
            <Avatar.Fallback>ZR</Avatar.Fallback>
          </Avatar>
        </AvatarGroup>
      ),
    },
    {
      name: 'Badge',
      description:
        'Notification count or status indicator anchored onto avatars, chips, or buttons.',
      render: () => (
        <Row gapPx={16} align="center">
          <Badge.Anchor>
            <Chip color="accent" variant="soft">
              Inbox
            </Chip>
            <Badge color="danger" size="sm">
              12
            </Badge>
          </Badge.Anchor>
          <Badge.Anchor>
            <Button size="sm" variant="secondary">
              Updates
            </Button>
            <Badge color="success" size="sm">
              3
            </Badge>
          </Badge.Anchor>
        </Row>
      ),
    },
    {
      name: 'Chip',
      description: 'Compact label pills across primary, secondary, tertiary, and soft variants.',
      render: () => (
        <Row gapPx={8} wrap>
          <Chip variant="primary" color="accent">
            Primary
          </Chip>
          <Chip variant="soft" color="success">
            Verified
          </Chip>
          <Chip variant="soft" color="warning">
            Queued
          </Chip>
          <Chip variant="soft" color="danger">
            Blocked
          </Chip>
          <Chip variant="secondary">Neutral</Chip>
        </Row>
      ),
    },
    {
      name: 'Kbd',
      description: 'Keyboard shortcut cap badges using standard macOS/Windows key glyphs.',
      render: () => (
        <Row gapPx={8} align="center">
          <Kbd>
            <Kbd.Abbr keyValue="command" />
            <Kbd.Key>K</Kbd.Key>
          </Kbd>
          <Kbd>
            <Kbd.Abbr keyValue="command" />
            <Kbd.Abbr keyValue="shift" />
            <Kbd.Key>P</Kbd.Key>
          </Kbd>
          <Kbd>
            <Kbd.Abbr keyValue="option" />
            <Kbd.Abbr keyValue="enter" />
          </Kbd>
        </Row>
      ),
    },
    {
      name: 'Meter',
      description: 'Bounded capacity gauge showing storage, quota, or memory consumption.',
      render: () => (
        <Stack gapPx={10}>
          <Meter aria-label="Disk usage" value={72} color="accent">
            <Row justify="between">
              <Text size={12.5} weight={500}>
                Disk Space
              </Text>
              <Meter.Output />
            </Row>
            <Meter.Track>
              <Meter.Fill />
            </Meter.Track>
          </Meter>
          <Meter aria-label="Memory headroom" value={88} color="warning">
            <Row justify="between">
              <Text size={12.5} weight={500}>
                Memory Allocation
              </Text>
              <Meter.Output />
            </Row>
            <Meter.Track>
              <Meter.Fill />
            </Meter.Track>
          </Meter>
        </Stack>
      ),
    },
    {
      name: 'ProgressCircle',
      description: 'Circular determinate or indeterminate progress indicator.',
      render: () => (
        <Row gapPx={16} align="center">
          <ProgressCircle value={25} size="sm" aria-label="Quarter" />
          <ProgressCircle value={76} size="md" aria-label="Three quarters" />
          <ProgressCircle isIndeterminate size="lg" aria-label="Syncing" />
        </Row>
      ),
    },
    {
      name: 'ScrollShadow',
      description: 'Overflow container indicating clipped content softly along scroll edges.',
      render: () => (
        <ScrollShadow
          variant="blur"
          edges={['top']}
          size={34}
          style={{ layout: { maxHeight: px(96) } }}
        >
          <Stack gapPx={6}>
            {Array.from({ length: 6 }, (_, idx) => (
              <Text key={idx} size={13} tone="secondary">
                {`Layer ${idx + 1}: Theme tokens resolve cleanly across light and dark modes.`}
              </Text>
            ))}
          </Stack>
        </ScrollShadow>
      ),
    },
    {
      name: 'Separator',
      description:
        'Hairline horizontal or vertical divider preserving semantic accessibility roles.',
      render: () => (
        <Stack gapPx={12}>
          <Text size={13}>Above divider</Text>
          <Separator />
          <Row gapPx={12} align="center" style={{ layout: { height: px(20) } }}>
            <Text size={13}>Overview</Text>
            <Separator orientation="vertical" />
            <Text size={13}>Contracts</Text>
            <Separator orientation="vertical" />
            <Text size={13}>Telemetry</Text>
          </Row>
        </Stack>
      ),
    },
    {
      name: 'Skeleton',
      description: 'Animated shimmer or pulse placeholder respecting reduced-motion settings.',
      render: () => (
        <Stack gapPx={8}>
          <Row gapPx={10} align="center">
            <Skeleton style={{ layout: { width: px(36), height: px(36) } }} />
            <Stack gapPx={6}>
              <Skeleton style={{ layout: { width: px(160), height: px(14) } }} />
              <Skeleton style={{ layout: { width: px(110), height: px(12) } }} />
            </Stack>
          </Row>
          <Skeleton animationType="pulse" style={{ layout: { width: px(260), height: px(42) } }} />
        </Stack>
      ),
    },
    {
      name: 'NumberValue',
      description: 'Intl-formatted currency, percentage, and compact metric readouts.',
      render: () => (
        <Row gapPx={20} align="center" wrap>
          <NumberValue value={148920} formatStyle="currency" currency="USD" />
          <NumberValue value={942000} notation="compact" />
          <NumberValue value={0.184} formatStyle="percent" minimumFractionDigits={1} />
        </Row>
      ),
    },
    {
      name: 'TrendChip',
      description: 'Semantic directional chip for growth, neutral, or regression deltas.',
      render: () => (
        <Row gapPx={10} align="center">
          <TrendChip trend="up">+14.2%</TrendChip>
          <TrendChip trend="neutral">0.0%</TrendChip>
          <TrendChip trend="down">-3.8%</TrendChip>
        </Row>
      ),
    },
    {
      name: 'Rating',
      description:
        'Interactive five-star rating widget supporting readonly and half-star displays.',
      render: () => <Rating defaultValue={4} />,
    },
    {
      name: 'PressableFeedback',
      description: 'Tactile press-scale surface wrapper for cards, pills, and tiles.',
      render: () => (
        <PressableFeedback>
          <Chip color="accent" variant="primary">
            Press and hold me
          </Chip>
        </PressableFeedback>
      ),
    },
    {
      name: 'ActionBar',
      description: 'Contextual floating toolbar activated when items in a collection are selected.',
      wide: true,
      render: () => (
        <ActionBar isOpen>
          <ActionBar.Prefix>
            <Row gapPx={6} align="center">
              <KgxIcon name="success" size={15} />
              <Text size={13} weight={600}>
                3 items selected
              </Text>
            </Row>
          </ActionBar.Prefix>
          <ActionBar.Content>
            <Button size="sm" variant="secondary" icon={<KgxIcon name="archive" size={13} />}>
              Archive
            </Button>
            <Button size="sm" variant="danger-soft" icon={<KgxIcon name="trash" size={13} />}>
              Delete
            </Button>
          </ActionBar.Content>
        </ActionBar>
      ),
    },
    {
      name: 'EmptyState',
      description:
        'Structured empty placeholder with icon, heading, description, and recovery action.',
      wide: true,
      render: () => (
        <EmptyState>
          <EmptyState.Media>
            <KgxIcon name="layers" size={24} />
          </EmptyState.Media>
          <EmptyState.Header>
            <EmptyState.Title>No active alerts</EmptyState.Title>
            <EmptyState.Description>
              All connected clusters report nominal latency and zero faults.
            </EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content>
            <Button size="sm" variant="secondary">
              Refresh status
            </Button>
          </EmptyState.Content>
        </EmptyState>
      ),
    },
    {
      name: 'ItemCard',
      description:
        'Clean horizontal item row with leading icon, title, subtitle, and trailing control.',
      render: () => (
        <ItemCard>
          <ItemCard.Icon>
            <KgxIcon name="palette" size={16} />
          </ItemCard.Icon>
          <ItemCard.Content>
            <ItemCard.Title>Theme Tokens</ItemCard.Title>
            <ItemCard.Description>
              Coordinated theme families including Mizu, Aero, and Luna
            </ItemCard.Description>
          </ItemCard.Content>
          <ItemCard.Action>
            <Button size="sm" variant="ghost">
              Inspect
            </Button>
          </ItemCard.Action>
        </ItemCard>
      ),
    },
    {
      name: 'ListView',
      description: 'Selectable stacked list built from ItemCard entries.',
      wide: true,
      render: () => (
        <ListView>
          <ItemCard>
            <ItemCard.Icon>
              <KgxIcon name="shield-check" size={16} />
            </ItemCard.Icon>
            <ItemCard.Content>
              <ItemCard.Title>Contract Boundary Audit</ItemCard.Title>
              <ItemCard.Description>Zero cross-layer violations detected</ItemCard.Description>
            </ItemCard.Content>
          </ItemCard>
          <ItemCard>
            <ItemCard.Icon>
              <KgxIcon name="layers" size={16} />
            </ItemCard.Icon>
            <ItemCard.Content>
              <ItemCard.Title>Shader Pipeline</ItemCard.Title>
              <ItemCard.Description>Liquid Glass & rim reflections active</ItemCard.Description>
            </ItemCard.Content>
          </ItemCard>
        </ListView>
      ),
    },
    {
      name: 'HoverCard',
      description: 'Delayed hover preview popover for rich links, profiles, and metadata.',
      render: () => (
        <HoverCard>
          <HoverCard.Trigger>
            <Chip variant="soft" color="accent">
              Hover for card summary
            </Chip>
          </HoverCard.Trigger>
          <HoverCard.Content>
            <Stack gapPx={4}>
              <Text size={13} weight={600}>
                @kgx/theme-mizu
              </Text>
              <Text size={12} tone="muted">
                Continuous superellipse corners, liquid glass refraction, soft elevation.
              </Text>
            </Stack>
          </HoverCard.Content>
        </HoverCard>
      ),
    },
    ...extraDisplaySpecimens,
  ],
};
