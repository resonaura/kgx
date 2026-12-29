/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { Box, Image, Pressable, Row, Stack } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { useSay } from '../../provider/language.js';

export {
  HoloCard,
  HoloCardContent,
  HoloCardFrame,
  HoloCardImage,
  HoloCardInset,
  HoloCardRotator,
  HoloCardShine,
  HoloCardSurface,
  type HoloCardProps,
} from './holo-card.js';

export interface CarouselApi {
  readonly selectedIndex: number;
  readonly scrollSnapCount: number;
  readonly canScrollPrev: boolean;
  readonly canScrollNext: boolean;
  readonly scrollPrev: () => void;
  readonly scrollNext: () => void;
  readonly scrollTo: (index: number) => void;
}

const CarouselContext = React.createContext<CarouselApi | null>(null);

export function useCarousel(): CarouselApi | null {
  return React.useContext(CarouselContext);
}

export interface CarouselProps {
  readonly id?: string;
  readonly loop?: boolean;
  readonly autoplay?: boolean;
  readonly intervalMs?: number;
  readonly setApi?: (api: CarouselApi) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function CarouselRoot({
  id,
  loop = false,
  autoplay = false,
  intervalMs = 4000,
  setApi,
  className,
  style,
  children,
}: CarouselProps): React.ReactElement {
  const t = useSay();
  const [selectedIndex, setSelectedIndex] = React.useState(0);
  const [count, setCount] = React.useState(0);

  React.useEffect(() => {
    let total = 0;
    const walk = (node: React.ReactNode) => {
      React.Children.forEach(node, (child) => {
        if (!React.isValidElement<{ children?: React.ReactNode }>(child)) return;
        if (child.type === CarouselItem) total += 1;
        else if (child.props.children) walk(child.props.children);
      });
    };
    walk(children);
    setCount(total);
  }, [children]);

  const scrollTo = React.useCallback(
    (idx: number) => {
      if (count <= 0) return;
      if (loop) setSelectedIndex(((idx % count) + count) % count);
      else setSelectedIndex(Math.max(0, Math.min(count - 1, idx)));
    },
    [count, loop],
  );

  const canScrollPrev = loop ? count > 1 : selectedIndex > 0;
  const canScrollNext = loop ? count > 1 : selectedIndex < count - 1;
  const scrollPrev = React.useCallback(
    () => scrollTo(selectedIndex - 1),
    [scrollTo, selectedIndex],
  );
  const scrollNext = React.useCallback(
    () => scrollTo(selectedIndex + 1),
    [scrollTo, selectedIndex],
  );

  const api: CarouselApi = React.useMemo(
    () => ({
      selectedIndex,
      scrollSnapCount: count,
      canScrollPrev,
      canScrollNext,
      scrollPrev,
      scrollNext,
      scrollTo,
    }),
    [canScrollNext, canScrollPrev, count, scrollNext, scrollPrev, scrollTo, selectedIndex],
  );

  React.useEffect(() => {
    setApi?.(api);
  }, [api, setApi]);

  React.useEffect(() => {
    if (!autoplay || count <= 1) return undefined;
    const t = setInterval(() => scrollNext(), intervalMs);
    return () => clearInterval(t);
  }, [autoplay, count, intervalMs, scrollNext]);

  return (
    <CarouselContext.Provider value={api}>
      <Stack
        id={id}
        role="region"
        ariaLabel={t('Carousel')}
        gapPx={10}
        className={className}
        dataKind="carousel"
        style={composeStyles({ layout: { position: 'relative', width: pct(100) } }, style)}
      >
        {children}
      </Stack>
    </CarouselContext.Provider>
  );
}

export function CarouselContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const api = React.useContext(CarouselContext);
  const items = React.Children.toArray(children);
  const active = items[api?.selectedIndex ?? 0] ?? items[0] ?? null;
  return (
    <Box
      className={className}
      dataKind="carousel-content"
      style={composeStyles({ layout: { width: pct(100), overflow: 'hidden' } }, style)}
    >
      {active}
    </Box>
  );
}

export function CarouselItem({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      className={className}
      dataKind="carousel-item"
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      {children}
    </Box>
  );
}

export function CarouselPrevious({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const api = React.useContext(CarouselContext);
  const disabled = !api?.canScrollPrev;
  return (
    <Pressable
      ariaLabel={t('Previous slide')}
      disabled={disabled}
      className={className}
      onActivate={() => api?.scrollPrev()}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(32),
            height: px(32),
          },
          material: new SolidMaterial(colorToken('surfaceElevated')),
          corners: corners(999, 'round'),
          border: { width: 1, style: 'solid', color: colorToken('border') },
          opacity: disabled ? 0.38 : 1,
          cursor: disabled ? 'default' : 'pointer',
        },
        style,
      )}
    >
      {children ?? <KgxIcon name="chevron-left" size={14} strokeWidth={1.8} />}
    </Pressable>
  );
}

export function CarouselNext({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const api = React.useContext(CarouselContext);
  const disabled = !api?.canScrollNext;
  return (
    <Pressable
      ariaLabel={t('Next slide')}
      disabled={disabled}
      className={className}
      onActivate={() => api?.scrollNext()}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(32),
            height: px(32),
          },
          material: new SolidMaterial(colorToken('surfaceElevated')),
          corners: corners(999, 'round'),
          border: { width: 1, style: 'solid', color: colorToken('border') },
          opacity: disabled ? 0.38 : 1,
          cursor: disabled ? 'default' : 'pointer',
        },
        style,
      )}
    >
      {children ?? <KgxIcon name="chevron-right" size={14} strokeWidth={1.8} />}
    </Pressable>
  );
}

export function CarouselDots({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  const api = React.useContext(CarouselContext);
  const count = api?.scrollSnapCount ?? 0;
  return (
    <Row justify="center" gapPx={6} className={className} style={style}>
      {Array.from({ length: count }, (_, i) => {
        const active = api?.selectedIndex === i;
        return (
          <Pressable
            key={i}
            ariaLabel={t('Go to slide {number}', { number: i + 1 })}
            onActivate={() => api?.scrollTo(i)}
            style={{
              layout: { width: px(active ? 18 : 7), height: px(7) },
              material: new SolidMaterial(active ? colorToken('accent') : colorToken('border')),
              corners: corners(999, 'round'),
              border: { width: 0, style: 'none', color: transparentColor },
              cursor: 'pointer',
              transitionMs: 140,
            }}
          />
        );
      })}
    </Row>
  );
}

export function CarouselThumbnails({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row gapPx={8} align="center" className={className} style={style}>
      {children}
    </Row>
  );
}

export function CarouselThumbnail({
  index,
  src,
  alt = '',
  className,
  style,
}: {
  readonly index: number;
  readonly src: string;
  readonly alt?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const api = React.useContext(CarouselContext);
  const active = api?.selectedIndex === index;
  return (
    <Pressable
      onActivate={() => api?.scrollTo(index)}
      className={className}
      style={composeStyles(
        {
          layout: { width: px(48), height: px(36), overflow: 'hidden', padding: insets(0) },
          corners: corners(6),
          border: {
            width: active ? 2 : 1,
            style: 'solid',
            color: active ? colorToken('accent') : colorToken('border'),
          },
          cursor: 'pointer',
        },
        style,
      )}
    >
      <Image
        src={src}
        alt={alt}
        objectFit="cover"
        style={{ layout: { width: pct(100), height: pct(100) } }}
      />
    </Pressable>
  );
}

export const Carousel = Object.assign(CarouselRoot, {
  Content: CarouselContent,
  Item: CarouselItem,
  Previous: CarouselPrevious,
  Next: CarouselNext,
  Dots: CarouselDots,
  Thumbnails: CarouselThumbnails,
  Thumbnail: CarouselThumbnail,
});
