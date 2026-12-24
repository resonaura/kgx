/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  addSpace,
  moveSpace,
  removeSpace,
  renameSpace,
  rowOf,
  spacesOf,
  spaceTitle,
  switchSpace,
  windowsOn,
  type Rect,
  type Screen,
  type Space,
} from '@kgx/spaces';
import { Box, Glass, KgxIcon, Pressable, Text, TextInput } from '@kgx/ui';
import { useApps, useShell, useShellState } from './context.js';
import { usePress } from './press.js';
import { Wallpaper } from './wallpaper.js';

export const STRIP = { closed: 58, open: 152, thumb: 92, gap: 18, top: 16 } as const;

export interface Thumb {
  readonly id: string;
  readonly rect: Rect;
}

/** Where the small pictures of the desktops are, in the points of the screen. */
export function thumbsOf(spaces: readonly Space[], screen: Screen): readonly Thumb[] {
  const { width, height } = screen.frame;
  const count = Math.max(1, spaces.length);
  const room = width - 160 - (count - 1) * STRIP.gap;
  const wide = Math.min((STRIP.thumb * width) / height, room / count);
  const all = wide * count + (count - 1) * STRIP.gap;
  return spaces.map(({ id }, index) => ({
    id,
    rect: {
      x: (width - all) / 2 + index * (wide + STRIP.gap),
      y: STRIP.top,
      width: wide,
      height: (wide * height) / width,
    },
  }));
}

/** A desktop, small and live, with its windows. */
function Miniature({
  space,
  screen,
  width,
}: {
  readonly space: Space;
  readonly screen: Screen;
  readonly width: number;
}) {
  const { ports } = useShell();
  const { desktop } = useShellState();
  const { frame } = screen;
  const scale = width / frame.width;
  return (
    <Box
      ariaHidden
      inert
      style={{ layout: { position: 'absolute', inset: insets(0), overflow: 'hidden' } }}
    >
      <Wallpaper space={space} />
      <Box
        style={{
          layout: { position: 'absolute', inset: { left: px(0), top: px(0) } },
          transform: { scale, originX: 0, originY: 0 },
        }}
      >
        {windowsOn(desktop, screen.id, space.id).map(({ id, rect }) => (
          <Box
            key={id}
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(rect.x - frame.x), top: px(rect.y - frame.y) },
                width: px(rect.width),
                height: px(rect.height),
                overflow: 'hidden',
              },
              corners: corners(18, 'round'),
              material: new SolidMaterial(colorToken('surface')),
              pointerEvents: 'none',
            }}
          >
            {ports.windows.content(id)}
          </Box>
        ))}
      </Box>
    </Box>
  );
}

function Name({ space, title }: { readonly space: Space; readonly title: string }) {
  const shell = useShell();
  const [editing, setEditing] = React.useState<string | null>(null);
  const keep = (): void => {
    if (editing !== null) shell.act((state) => renameSpace(state, space.id, editing));
    setEditing(null);
  };
  if (editing !== null) {
    return (
      <TextInput
        autoFocus
        ariaLabel="Desktop Name"
        value={editing}
        onChange={setEditing}
        onSubmit={keep}
        onBlur={keep}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Escape') setEditing(null);
        }}
        style={{ layout: { width: px(130), height: px(22), padding: insets(0, 6) } }}
      />
    );
  }
  return (
    <Pressable
      ariaLabel={space.kind === 'desktop' ? `Rename ${title}` : title}
      disabled={space.kind !== 'desktop'}
      onActivate={() => setEditing(space.name ?? '')}
      style={{
        layout: { padding: insets(2, 6), flexShrink: 0 },
        cursor: 'default',
        selectNone: true,
      }}
    >
      <Text
        size={12}
        weight={600}
        style={{ typography: { color: rgba(255, 255, 255), whiteSpace: 'nowrap' } }}
      >
        {title}
      </Text>
    </Pressable>
  );
}

function ThumbView({
  space,
  screen,
  rect,
  active,
  target,
  title,
  removable,
  index,
  onMoved,
}: {
  readonly space: Space;
  readonly screen: Screen;
  readonly rect: Rect;
  readonly active: boolean;
  readonly target: boolean;
  readonly title: string;
  readonly removable: boolean;
  readonly index: number;
  readonly onMoved: (dx: number) => number;
}) {
  const shell = useShell();
  const [near, setNear] = React.useState(false);
  const [by, setBy] = React.useState(0);
  const step = rect.width + STRIP.gap;
  const press = usePress({
    onPress: () => {
      shell.act((state) => switchSpace(state, space.id));
      shell.set({ view: 'desk' });
    },
    onMove: ({ dx }) => setBy(dx),
    onEnd: (travel) => {
      setBy(0);
      if (!travel) return;
      const to = onMoved(index + Math.round(travel.dx / step));
      if (to !== index) shell.act((state) => moveSpace(state, space.id, to));
    },
  });
  return (
    <Box
      onPointerEnter={() => setNear(true)}
      onPointerLeave={() => setNear(false)}
      onFocusCapture={() => setNear(true)}
      onBlurCapture={() => setNear(false)}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(rect.x + by), top: px(rect.y) },
          width: px(rect.width),
          ...(by === 0 ? {} : { zIndex: 2 }),
        },
      }}
    >
      <Box
        role="button"
        tabIndex={0}
        ariaLabel={title}
        ariaSelected={active}
        dataKind="space-thumb"
        dataAttrs={{ 'data-space': space.id }}
        onKeyDown={(event) => {
          const side = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
          if (event.key === 'Enter' || event.key === ' ') {
            shell.act((state) => switchSpace(state, space.id));
            shell.set({ view: 'desk' });
          } else if (event.key === 'Delete' && removable) {
            shell.act((state) => removeSpace(state, space.id));
          } else if (event.altKey && side !== 0) {
            shell.act((state) => moveSpace(state, space.id, onMoved(index + side)));
          } else return;
          event.preventDefault();
          event.stopPropagation();
        }}
        {...press}
        style={{
          layout: {
            position: 'relative',
            width: px(rect.width),
            height: px(rect.height),
            overflow: 'hidden',
          },
          corners: corners(8, 'round'),
          border: {
            width: 2,
            style: 'solid',
            color: active || target ? colorToken('accent') : rgba(255, 255, 255, 0.28),
          },
          cursor: 'default',
          states: {
            focus: { border: { width: 2, style: 'solid', color: colorToken('focusRing') } },
          },
        }}
      >
        <Miniature space={space} screen={screen} width={rect.width} />
      </Box>
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            justifyContent: 'center',
            padding: insets(4, 0),
          },
        }}
      >
        <Name space={space} title={title} />
      </Box>
      {near && removable && (
        <Box style={{ layout: { position: 'absolute', inset: { left: px(-7), top: px(-7) } } }}>
          <RoundButton
            icon="close"
            label={space.kind === 'full' ? `Exit ${title}` : `Remove ${title}`}
            size={22}
            onPress={() => shell.act((state) => removeSpace(state, space.id))}
          />
        </Box>
      )}
    </Box>
  );
}

export function RoundButton({
  icon,
  label,
  size,
  onPress,
}: {
  readonly icon: 'plus' | 'close';
  readonly label: string;
  readonly size: number;
  readonly onPress: () => void;
}) {
  return (
    <Glass paddingPx={0} radiusPx={size / 2}>
      <Pressable
        ariaLabel={label}
        onActivate={onPress}
        style={{
          layout: {
            width: px(size),
            height: px(size),
            padding: insets(0),
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'center',
          },
          cursor: 'default',
        }}
      >
        <KgxIcon
          name={icon}
          size={size * 0.52}
          strokeWidth={2.4}
          color={colorToken('textPrimary')}
        />
      </Pressable>
    </Glass>
  );
}

/** The desktops of a screen above its windows: names at first, pictures when the pointer comes. */
export function SpaceStrip({
  screen,
  open,
  target,
  onOpen,
}: {
  readonly screen: Screen;
  readonly open: boolean;
  /** The desktop under a window in the hand. */
  readonly target: string | null;
  readonly onOpen: () => void;
}): React.ReactElement {
  const shell = useShell();
  const { desktop } = useShellState();
  const apps = useApps();
  const row = rowOf(desktop, screen.id);
  const spaces = spacesOf(desktop, row);
  const thumbs = thumbsOf(spaces, screen);
  const desktops = spaces.filter(({ kind }) => kind === 'desktop').length;
  const titleOf = (id: string): string => spaceTitle(desktop, id, (app) => apps.of(app).name);
  return (
    <Box
      role="group"
      ariaLabel="Desktops"
      dataKind="space-strip"
      onPointerEnter={onOpen}
      onFocusCapture={onOpen}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(0), top: px(0) },
          width: px(screen.frame.width),
          height: px(open ? STRIP.open : STRIP.closed),
          zIndex: 3,
        },
        material: new SolidMaterial(rgba(0, 0, 0, open ? 0.22 : 0.1)),
      }}
    >
      {open ? (
        spaces.map((space, index) => {
          const thumb = thumbs[index];
          return thumb ? (
            <ThumbView
              key={space.id}
              space={space}
              screen={screen}
              rect={thumb.rect}
              index={index}
              title={titleOf(space.id)}
              active={desktop.current[row] === space.id}
              target={target === space.id}
              removable={space.kind === 'full' || desktops > 1}
              onMoved={(to) => Math.max(0, Math.min(spaces.length - 1, to))}
            />
          ) : null;
        })
      ) : (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: px(18),
              height: px(STRIP.closed),
            },
          }}
        >
          {spaces.map(({ id }) => (
            <Pressable
              key={id}
              ariaLabel={titleOf(id)}
              onActivate={() => {
                shell.act((state) => switchSpace(state, id));
                shell.set({ view: 'desk' });
              }}
              style={{
                layout: { padding: insets(5, 14), flexShrink: 0 },
                corners: corners(999, 'round'),
                material: new SolidMaterial(
                  rgba(255, 255, 255, desktop.current[row] === id ? 0.26 : 0),
                ),
                cursor: 'default',
              }}
            >
              <Text
                size={13}
                weight={600}
                style={{ typography: { color: rgba(255, 255, 255), whiteSpace: 'nowrap' } }}
              >
                {titleOf(id)}
              </Text>
            </Pressable>
          ))}
        </Box>
      )}
      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: { right: px(20), top: px(open ? STRIP.top + STRIP.thumb / 2 - 18 : 11) },
          },
        }}
      >
        <RoundButton
          icon="plus"
          label="Add Desktop"
          size={36}
          onPress={() => shell.act((state) => addSpace(state, row))}
        />
      </Box>
    </Box>
  );
}
