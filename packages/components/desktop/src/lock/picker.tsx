/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, SolidMaterial } from '@kgx/ir';
import { LivePreview } from '@kgx/shell';
import {
  Box,
  Button,
  EmojiPanel,
  Image as Art,
  Input,
  Modal,
  Picker,
  Row,
  Slider,
  Stack,
  Text,
} from '@kgx/ui';
import { useLocalize, useTranslation } from '../locale/i18n.js';
import { initials, TintPicker, UserAvatar } from './avatar.js';
import { crop, showVideo, withCamera } from './camera.js';
import { emojiArt, SUGGESTED } from './emoji.js';
import { ground, GROUNDS } from './colors.js';
import type { Account } from './ports.js';
import { FACES } from './preferences.js';

const groups = ['Emoji', 'Monogram', 'Photos', 'Camera', 'Suggestions', 'Animated'] as const;
type Group = (typeof groups)[number];
const WITHOUT_PAGE = groups.filter((group) => group !== 'Camera' && group !== 'Animated');
type Picture = { src: string; image?: HTMLImageElement };
const limit = (n: number) => Math.max(0, Math.min(1, n));

function Camera({ take }: { take: (src: string) => void }) {
  const t = useTranslation();
  const [error, fail] = React.useState(false);
  const [ready, setReady] = React.useState(false);
  const [count, tick] = React.useState(0);
  const [video] = React.useState(() =>
    Object.assign(document.createElement('video'), { muted: true, playsInline: true }),
  );
  React.useEffect(() => {
    const lifetime = new AbortController();
    void withCamera(
      lifetime.signal,
      async (stream, stop) => {
        video.srcObject = stream;
        try {
          await video.play();
          stop.throwIfAborted();
          setReady(true);
          await new Promise<void>((resolve) =>
            stop.addEventListener('abort', () => resolve(), { once: true }),
          );
        } finally {
          video.pause();
          video.srcObject = null;
        }
      },
      undefined,
      null,
    ).catch(() => {
      if (!lifetime.signal.aborted) fail(true);
    });
    return () => lifetime.abort();
  }, [video]);
  React.useEffect(() => {
    if (!count) return;
    const timer = setTimeout(() => {
      if (count === 1) {
        try {
          take(crop(video, 1, 0.5, 0.5));
        } catch {
          fail(true);
        }
      }
      tick(count - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [count, take, video]);
  const attach = React.useCallback(
    (canvas: HTMLCanvasElement) => showVideo(canvas, video),
    [video],
  );
  return (
    <Stack gapPx={8}>
      <Box
        style={{
          layout: { position: 'relative', width: px(284), height: px(202), overflow: 'hidden' },
          corners: corners(14, 'round'),
          material: new SolidMaterial(colorToken('controlFill')),
        }}
      >
        <LivePreview attach={attach} width={568} height={404} ariaLabel={t('Camera')} />
      </Box>
      {error ? (
        <Text role="alert">{t('photoError')}</Text>
      ) : (
        <Button disabled={!ready || count > 0} onClick={() => tick(3)}>
          {count || t('take')}
        </Button>
      )}
    </Stack>
  );
}

async function decode(src: string): Promise<Picture> {
  const image = new Image();
  image.src = src;
  await image.decode();
  if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > 40000000)
    throw new RangeError();
  return { image, src };
}
async function readPicture(file: File): Promise<Picture> {
  if (!/^image\/(png|jpeg|gif|webp|avif)$|^video\/webm$/.test(file.type) || file.size > 10000000)
    throw new RangeError();
  const animated = ['image/gif', 'video/webm'].includes(file.type);
  if (animated && file.size > 2000000) throw new RangeError();
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error());
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  if (file.type === 'video/webm') {
    const video = document.createElement('video');
    video.muted = true;
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => (video.videoWidth ? resolve() : reject(new Error()));
      video.onerror = () => reject(new Error());
      video.src = src;
    });
  } else if (!animated) return decode(src);
  else await decode(src);
  return { src };
}

export function AvatarPickerModal({
  user,
  pick: own,
  save,
  close,
}: {
  user: Account;
  /** Asks the system for a picture. Without it the page does so, and has the camera too. */
  pick?: (() => Promise<string | undefined>) | undefined;
  save: (next: Account) => void;
  close: () => void;
}) {
  const t = useTranslation();
  const localize = useLocalize();
  const [group, tab] = React.useState<Group>(
    user.art?.kind === 'emoji' ? 'Emoji' : user.avatar ? 'Photos' : 'Monogram',
  );
  const [color, tint] = React.useState(ground(user.color));
  const [emoji, choose] = React.useState(user.art?.kind === 'emoji' ? user.art.text : '🌸');
  const [text, write] = React.useState(
    user.art?.kind === 'monogram' ? user.art.text : initials(user.name),
  );
  const [font, face] = React.useState(user.art?.font ?? FACES[0]);
  const [picture, show] = React.useState<Picture | undefined>(
    user.avatar ? { src: user.avatar } : undefined,
  );
  const [zoom, scale] = React.useState(user.art?.zoom ?? 1);
  const [x, left] = React.useState(user.art?.x ?? 0.5),
    [y, top] = React.useState(user.art?.y ?? 0.5);
  const [busy, wait] = React.useState(false),
    [error, fail] = React.useState(false);
  const drag = React.useRef<{ x: number; y: number } | null>(null);
  const reset = () => {
    scale(1);
    left(0.5);
    top(0.5);
    fail(false);
  };
  const upload = React.useCallback(async (source: Promise<Picture>) => {
    wait(true);
    reset();
    try {
      const pic = await source;
      show(pic);
      tab(pic.image ? 'Photos' : 'Animated');
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }, []);
  const capture = React.useCallback((src: string) => void upload(decode(src)), [upload]);
  function pick() {
    if (own) {
      wait(true);
      own()
        .then(
          (src) => {
            if (src === undefined) return;
            reset();
            show({ src });
          },
          () => fail(true),
        )
        .finally(() => wait(false));
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp,image/avif,image/gif,video/webm';
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) void upload(readPicture(file));
    };
    input.click();
  }
  const mono = group === 'Monogram',
    symbol = group === 'Emoji' || group === 'Suggestions';
  const media = !mono && !symbol;
  const avatar = React.useMemo(
    () => (!media ? undefined : picture?.image ? crop(picture.image, zoom, x, y) : picture?.src),
    [media, picture, zoom, x, y],
  );
  const next: Account = {
    ...user,
    color,
    avatar,
    art: {
      kind: mono ? 'monogram' : symbol ? 'emoji' : group === 'Animated' ? 'animated' : 'photo',
      text: mono ? text : symbol ? emoji : '',
      font,
      zoom: media && picture?.image ? 1 : zoom,
      x,
      y,
    },
  };
  return (
    <Modal
      open
      size="lg"
      style={{ layout: { maxWidth: px(670) } }}
      title={t('chooseAvatar')}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      footer={
        <Row gapPx={8}>
          <Button onClick={close}>{t('cancel')}</Button>
          <Button
            variant="primary"
            disabled={busy || (media && !avatar) || (mono && !text.trim())}
            onClick={() => save(next)}
          >
            {t('save')}
          </Button>
        </Row>
      }
    >
      {/* One height for every kind, so that the window stays as it is when the kind changes. */}
      <Stack gapPx={14} style={{ layout: { height: px(384), flexShrink: 0 } }}>
        <Row gapPx={6} style={{ layout: { wrap: 'wrap' } }}>
          {(own ? WITHOUT_PAGE : groups).map((g) => (
            <Button
              key={g}
              size="sm"
              variant={g === group ? 'primary' : 'ghost'}
              aria-pressed={g === group}
              onClick={() => {
                tab(g);
                reset();
                if (g === 'Camera') show(undefined);
              }}
            >
              {t(g)}
            </Button>
          ))}
        </Row>
        <Row gapPx={16} style={{ layout: { alignItems: 'start' } }}>
          <Stack gapPx={6} style={{ layout: { width: px(158), alignItems: 'center' } }}>
            <Box
              dataKind="avatar-preview"
              onFilesDrop={({ files }) => {
                if (own) return;
                void files().then(([file]) => (file ? upload(readPicture(file)) : undefined));
              }}
              onPointerDownEvent={(e) => {
                if (!media) return;
                e.setPointerCapture();
                drag.current = { x: e.clientX + x * 116, y: e.clientY + y * 116 };
              }}
              onPointerMoveEvent={(e) => {
                if (drag.current && e.buttons) {
                  left(limit((drag.current.x - e.clientX) / 116));
                  top(limit((drag.current.y - e.clientY) / 116));
                }
              }}
              onPointerUpEvent={() => {
                drag.current = null;
              }}
              onPointerCancel={() => {
                drag.current = null;
              }}
            >
              <UserAvatar size="preview" account={next} />
            </Box>
            <Slider
              label={t('zoom')}
              min={media ? 1 : 0.6}
              max={media ? 4 : 1.5}
              step={0.05}
              value={zoom}
              onChange={scale}
            />
            {!media && (
              <Stack gapPx={8} style={{ layout: { width: px(158) } }}>
                <Text weight={600}>{t('style')}</Text>
                <TintPicker colours={GROUNDS} value={color} change={tint} />
              </Stack>
            )}
          </Stack>
          <Stack gapPx={10}>
            {group === 'Emoji' && (
              <EmojiPanel
                localize={localize}
                width={456}
                height={284}
                columns={11}
                showPreview={false}
                searchPlaceholder={t('searchEmoji')}
                onSelect={choose}
              />
            )}
            {group === 'Suggestions' && (
              <Row gapPx={5} style={{ layout: { wrap: 'wrap', width: px(456) } }}>
                {SUGGESTED.map((icon) => (
                  <Button key={icon} aria-label={icon} onClick={() => choose(icon)}>
                    <Art
                      alt=""
                      src={emojiArt(icon, 'colour') ?? ''}
                      style={{ layout: { width: px(30), height: px(30) } }}
                    />
                  </Button>
                ))}
              </Row>
            )}
            {mono && (
              <>
                <Input
                  aria-label={t('initials')}
                  value={text}
                  onChange={(v) => write(Array.from(v.toUpperCase()).slice(0, 2).join(''))}
                />
                <Picker
                  label={t('font')}
                  selection={font}
                  options={FACES.map((value) => ({ value, label: value }))}
                  onSelectionChange={face}
                />
              </>
            )}
            {group === 'Camera' && <Camera take={capture} />}
            {media && group !== 'Camera' && (
              <>
                <Button loading={busy} onClick={pick}>
                  {t(group === 'Animated' ? 'animation' : 'upload')}
                </Button>
                {!own && (
                  <>
                    <Button
                      onClick={() => {
                        tab('Camera');
                        show(undefined);
                        reset();
                      }}
                    >
                      {t('retake')}
                    </Button>
                    <Text tone="secondary">{t('dropPhoto')}</Text>
                  </>
                )}
                {avatar && (
                  <>
                    <Slider
                      label={t('horizontal')}
                      value={x}
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={left}
                    />
                    <Slider
                      label={t('vertical')}
                      value={y}
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={top}
                    />
                  </>
                )}
              </>
            )}
            {error && <Text role="alert">{t('photoError')}</Text>}
          </Stack>
        </Row>
      </Stack>
    </Modal>
  );
}
