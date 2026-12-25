/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { px } from '@kgx/ir';
import {
  ActionBar,
  Alert,
  Avatar,
  AvatarGroup,
  Badge,
  BadgeBlueprint,
  Box,
  Button,
  Card,
  Carousel,
  EmojiReactionButton,
  GlassLayer,
  HoloCard,
  ItemCard,
  ItemCardGroup,
  KeyframeAnimator,
  KgxDivider,
  KgxIcon,
  KgxNodeView,
  KeyStyleScope,
  KgxUiThemeScope,
  ListView,
  Mirror,
  NumberValue,
  PressableFeedback,
  ProgressBar,
  ProgressCircle,
  Row,
  SafeAreaTaken,
  Spinner,
  Shortcut,
  Stack,
  Surface,
  Text,
  TextCaret,
  Toolbar,
  ToolbarTitle,
  TouchBarProvider,
  TypingField,
  TrendChip,
  Typography,
  useKgxUi,
  VideoSurface,
} from '@kgx/ui';
import type { Specimen } from '../../../studio/src/gallery/types.js';

const nothing = () => undefined;
const PICTURE = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#4b7bec"/><circle cx="160" cy="90" r="50" fill="#fed330"/></svg>',
)}`;

/** A tree without components, as other languages build it. */
function BuiltBadge() {
  const { theme } = useKgxUi();
  return <KgxNodeView node={new BadgeBlueprint().build({ label: 'Built' }, theme)} />;
}

export const display: readonly Specimen[] = [
  {
    name: 'Card parts',
    render: () => (
      <Card>
        <Card.Header>
          <Card.Title>Boiler</Card.Title>
          <Card.Description>In the basement</Card.Description>
        </Card.Header>
        <Card.Content>
          <Text>62 °C, heating</Text>
        </Card.Content>
        <Card.Footer>
          <Button size="sm">Details</Button>
        </Card.Footer>
      </Card>
    ),
  },
  {
    name: 'Alert and Badge parts',
    render: () => (
      <Stack gapPx={12} align="start">
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Low battery</Alert.Title>
            <Alert.Description>The sensor of the front door.</Alert.Description>
          </Alert.Content>
        </Alert>
        <Badge>
          <Badge.Label>12</Badge.Label>
        </Badge>
        <Row gapPx={8} align="center">
          <Avatar>
            <Avatar.Image src={PICTURE} alt="Andrii" />
            <Avatar.Fallback>A</Avatar.Fallback>
          </Avatar>
          <AvatarGroup>
            <Avatar>
              <Avatar.Fallback>K</Avatar.Fallback>
            </Avatar>
            <AvatarGroup.Count>+3</AvatarGroup.Count>
          </AvatarGroup>
        </Row>
      </Stack>
    ),
  },
  {
    name: 'TextCaret',
    render: () => (
      <Row align="center">
        <Text size={20}>Living r</Text>
        <TextCaret fontSize={20} lineHeight={28} />
        <Text size={20}>oom</Text>
      </Row>
    ),
  },
  {
    name: 'KeyStyleScope and Shortcut',
    render: () => (
      <Row gapPx={16} align="center">
        <Shortcut keys="⌘⇧N" />
        <KeyStyleScope style="control">
          <Shortcut keys="⌘⇧N" />
        </KeyStyleScope>
      </Row>
    ),
  },
  {
    name: 'TypingField',
    render: () => (
      <Row align="center">
        {/* The field is not seen, so there is something beside it to compare. */}
        <ProgressCircle value={40} />
        <TypingField
          handle={null}
          label="Page"
          description="Type to write"
          onText={() => undefined}
          onKey={() => false}
          onFocusChange={() => undefined}
        />
      </Row>
    ),
  },
  {
    name: 'Mirror',
    render: () => (
      <Row gapPx={12} align="center">
        <Box mirrorName="lamp">
          <Badge>Lamp</Badge>
        </Box>
        <Mirror source="lamp" style={{ layout: { width: px(80), height: px(32) } }} />
      </Row>
    ),
  },
  {
    name: 'ItemCardGroup',
    render: () => (
      <ItemCardGroup layout="grid" columns={2}>
        <ItemCardGroup.Header>
          <ItemCardGroup.Title>Hubs</ItemCardGroup.Title>
          <ItemCardGroup.Description>Two of them</ItemCardGroup.Description>
        </ItemCardGroup.Header>
        {['Air', 'Nano'].map((name) => (
          <ItemCard key={name}>
            <ItemCard.Icon>
              <KgxIcon name="home" size={16} />
            </ItemCard.Icon>
            <ItemCard.Content>
              <ItemCard.Title>{name}</ItemCard.Title>
              <ItemCard.Description>Online</ItemCard.Description>
            </ItemCard.Content>
          </ItemCard>
        ))}
      </ItemCardGroup>
    ),
  },
  {
    name: 'ListView parts',
    render: () => (
      <ListView aria-label="Devices" selectionMode="single" defaultSelectedKeys={['lamp']}>
        {['lamp', 'plug'].map((id) => (
          <ListView.Item key={id} id={id} textValue={id}>
            <ListView.ItemContent>
              <ListView.Title>{id}</ListView.Title>
              <ListView.Description>Zigbee</ListView.Description>
            </ListView.ItemContent>
            <ListView.ItemAction>
              <Button size="sm">Open</Button>
            </ListView.ItemAction>
          </ListView.Item>
        ))}
      </ListView>
    ),
  },
  {
    name: 'HoloCard parts',
    render: () => (
      <HoloCard isInteractive={false}>
        <HoloCard.Rotator>
          <HoloCard.Frame>
            <HoloCard.Surface>
              <HoloCard.Image src={PICTURE} alt="Sun" />
              <HoloCard.Inset>
                <HoloCard.Content>
                  <Text>Sun</Text>
                </HoloCard.Content>
              </HoloCard.Inset>
              <HoloCard.Shine />
            </HoloCard.Surface>
          </HoloCard.Frame>
        </HoloCard.Rotator>
      </HoloCard>
    ),
  },
  {
    name: 'Carousel with thumbnails',
    render: () => (
      <Carousel aria-label="Pictures">
        <Carousel.Content>
          <Carousel.Item>
            <Text>First</Text>
          </Carousel.Item>
          <Carousel.Item>
            <Text>Second</Text>
          </Carousel.Item>
        </Carousel.Content>
        <Carousel.Thumbnails>
          <Carousel.Thumbnail index={0} src={PICTURE} alt="First" />
          <Carousel.Thumbnail index={1} src={PICTURE} alt="Second" />
        </Carousel.Thumbnails>
      </Carousel>
    ),
  },
  {
    name: 'PressableFeedback kinds',
    render: () => (
      <Stack gapPx={12} align="start">
        <PressableFeedback onPress={nothing}>
          <PressableFeedback.Highlight />
          <PressableFeedback.Ripple />
          <Text>Press</Text>
        </PressableFeedback>
        <PressableFeedback>
          <PressableFeedback.HoldConfirm>
            <Text>Hold to forget</Text>
          </PressableFeedback.HoldConfirm>
        </PressableFeedback>
        <PressableFeedback>
          <PressableFeedback.ProgressFeedback />
          <Text>Press to load</Text>
        </PressableFeedback>
        <EmojiReactionButton>
          <EmojiReactionButton.Emoji>👍</EmojiReactionButton.Emoji>
        </EmojiReactionButton>
      </Stack>
    ),
  },
  {
    name: 'Values and progress',
    render: () => (
      <Stack gapPx={12}>
        <NumberValue value={21.4}>
          <NumberValue.Prefix>≈</NumberValue.Prefix>
          <NumberValue.Suffix>°C</NumberValue.Suffix>
        </NumberValue>
        <TrendChip>
          <TrendChip.Prefix>up</TrendChip.Prefix>
          <TrendChip.Suffix>%</TrendChip.Suffix>
        </TrendChip>
        <ProgressBar value={40} aria-label="Backup">
          <ProgressBar.Output />
          <ProgressBar.Track>
            <ProgressBar.Fill />
          </ProgressBar.Track>
        </ProgressBar>
        <ProgressCircle value={40} aria-label="Update">
          <ProgressCircle.Indicator />
        </ProgressCircle>
        <Spinner label="Loading" />
      </Stack>
    ),
  },
  {
    name: 'Toolbar and ActionBar',
    render: () => (
      <Stack gapPx={12}>
        <Toolbar aria-label="Room">
          <ToolbarTitle title="Hall" subtitle="4 devices" />
          <Button size="sm">Add</Button>
        </Toolbar>
        <ActionBar isOpen>
          <ActionBar.Prefix>2 chosen</ActionBar.Prefix>
          <ActionBar.Content>
            <Button size="sm">Move</Button>
          </ActionBar.Content>
          <ActionBar.Suffix>
            <Button size="sm">Close</Button>
          </ActionBar.Suffix>
        </ActionBar>
      </Stack>
    ),
  },
  {
    name: 'Text and surfaces',
    render: () => (
      <Stack gapPx={12}>
        <Typography type="title-2">Heading</Typography>
        <Typography type="body" color="muted">
          Words under it
        </Typography>
        <KgxDivider />
        <BuiltBadge />
        <Box style={{ layout: { position: 'relative', height: px(60) } }}>
          <GlassLayer radiusPx={16} />
          <Box style={{ layout: { position: 'relative' } }}>
            <Text>On glass</Text>
          </Box>
        </Box>
        <Surface variant="secondary">
          <Text>On a surface</Text>
        </Surface>
        <KgxUiThemeScope mode="light">
          <Surface>
            <Text>Always light</Text>
          </Surface>
        </KgxUiThemeScope>
        <KeyframeAnimator initialValue={{ y: 0 }} keyframes={[{ y: 4 }]}>
          {() => <Text>Moves on a trigger</Text>}
        </KeyframeAnimator>
        <SafeAreaTaken edges={['top']}>
          <Text>Under a bar that keeps clear of the notch</Text>
        </SafeAreaTaken>
        <TouchBarProvider>
          <Text>With a Touch Bar where there is one</Text>
        </TouchBarProvider>
      </Stack>
    ),
  },
  {
    name: 'Video',
    render: () => <VideoSurface poster={PICTURE} composition={{}} />,
  },
];
