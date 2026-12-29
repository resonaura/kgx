/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import type { ControlSize } from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Row, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { useControllable } from '../kit/controllable.js';
import { useSay } from '../provider/language.js';

interface PaginationCtx {
  readonly size: ControlSize;
  readonly isDisabled: boolean;
  readonly page?: number;
  readonly total?: number;
  readonly setPage?: (page: number) => void;
}

const PaginationContext = React.createContext<PaginationCtx>({
  size: 'md',
  isDisabled: false,
});

export interface PaginationProps {
  readonly id?: string;
  readonly size?: ControlSize;
  readonly page?: number;
  readonly defaultPage?: number;
  readonly total?: number;
  readonly onChange?: (page: number) => void;
  readonly isDisabled?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function buildPageRange(page: number, total: number): readonly (number | 'ellipsis')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: (number | 'ellipsis')[] = [1];
  const left = Math.max(2, page - 1);
  const right = Math.min(total - 1, page + 1);
  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p += 1) pages.push(p);
  if (right < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

function PaginationRoot({
  id,
  size = 'md',
  page: controlledPage,
  defaultPage = 1,
  total,
  onChange,
  isDisabled = false,
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: PaginationProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Pagination');
  const [page, setPageRaw] = useControllable(controlledPage, defaultPage, onChange);
  const setPage = React.useCallback(
    (next: number) => {
      if (isDisabled) return;
      const clamped = total ? Math.max(1, Math.min(total, next)) : Math.max(1, next);
      setPageRaw(clamped);
    },
    [isDisabled, setPageRaw, total],
  );

  return (
    <PaginationContext.Provider value={{ size, isDisabled, page, total, setPage }}>
      <Row
        id={id}
        semantic="nav"
        ariaLabel={ariaLabel}
        justify="between"
        align="center"
        gapPx={12}
        className={className}
        dataKind="pagination"
        style={style}
      >
        {children ??
          (total != null ? (
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious isDisabled={page <= 1} onPress={() => setPage(page - 1)} />
              </PaginationItem>
              {buildPageRange(page, total).map((entry, idx) => (
                <PaginationItem key={`${entry}-${idx}`}>
                  {entry === 'ellipsis' ? (
                    <PaginationEllipsis />
                  ) : (
                    <PaginationLink isActive={entry === page} onPress={() => setPage(entry)}>
                      {entry}
                    </PaginationLink>
                  )}
                </PaginationItem>
              ))}
              <PaginationItem>
                <PaginationNext isDisabled={page >= total} onPress={() => setPage(page + 1)} />
              </PaginationItem>
            </PaginationContent>
          ) : null)}
      </Row>
    </PaginationContext.Provider>
  );
}

export function PaginationSummary({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text
      size={13}
      tone="muted"
      className={className}
      dataAttrs={{ slot: 'summary' }}
      style={style}
    >
      {children}
    </Text>
  );
}

export function PaginationContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      semantic="list"
      gapPx={4}
      align="center"
      className={className}
      dataKind="pagination-content"
      style={style}
    >
      {children}
    </Row>
  );
}

export function PaginationItem({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box semantic="listitem" className={className} dataKind="pagination-item" style={style}>
      {children}
    </Box>
  );
}

export interface PaginationLinkProps {
  readonly isActive?: boolean;
  readonly isDisabled?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onPress?: () => void;
  readonly children?: React.ReactNode;
}

export function PaginationLink({
  isActive = false,
  isDisabled,
  'aria-label': ariaLabel,
  className,
  style,
  onPress,
  children,
}: PaginationLinkProps): React.ReactElement {
  const { theme } = useKgxUi();
  const ctx = React.useContext(PaginationContext);
  const disabled = Boolean(isDisabled ?? ctx.isDisabled);
  const dim = ctx.size === 'lg' ? 38 : ctx.size === 'sm' ? 28 : 32;
  return (
    <Pressable
      ariaCurrent={isActive ? 'page' : undefined}
      ariaLabel={ariaLabel}
      disabled={disabled}
      className={className}
      dataKind="pagination-link"
      onActivate={() => {
        if (!disabled) onPress?.();
      }}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: px(4),
            minWidth: px(dim),
            height: px(dim),
            padding: insets(0, 8),
          },
          material: new SolidMaterial(isActive ? colorToken('accent') : transparentColor),
          corners: corners(theme.palette.radii.control),
          border: {
            width: isActive ? 0 : 1,
            style: isActive ? 'none' : 'solid',
            color: isActive ? transparentColor : colorToken('borderSubtle'),
          },
          typography: {
            size: 13,
            weight: isActive ? 600 : 500,
            color: isActive ? colorToken('accentForeground') : colorToken('textPrimary'),
            tabularNums: true,
          },
          opacity: disabled ? 0.4 : 1,
          cursor: disabled ? 'default' : 'pointer',
          states: disabled
            ? undefined
            : {
                hover: {
                  material: new SolidMaterial(
                    isActive ? colorToken('accentHover') : colorToken('surfaceHover'),
                  ),
                },
              },
        },
        style,
      )}
    >
      {children}
    </Pressable>
  );
}

export function PaginationPreviousIcon({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Box ariaHidden className={className} style={style}>
      <KgxIcon name="chevron-left" size={14} strokeWidth={1.8} />
    </Box>
  );
}

export function PaginationNextIcon({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Box ariaHidden className={className} style={style}>
      <KgxIcon name="chevron-right" size={14} strokeWidth={1.8} />
    </Box>
  );
}

export function PaginationPrevious({
  isDisabled,
  'aria-label': ownAriaLabel,
  className,
  style,
  onPress,
  children,
}: PaginationLinkProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Previous page');
  const ctx = React.useContext(PaginationContext);
  const autoDisabled = ctx.page !== undefined ? ctx.page <= 1 : false;
  return (
    <PaginationLink
      isDisabled={isDisabled ?? autoDisabled}
      aria-label={ariaLabel}
      className={className}
      style={style}
      onPress={
        onPress ??
        (ctx.setPage && ctx.page !== undefined ? () => ctx.setPage?.(ctx.page! - 1) : undefined)
      }
    >
      {children ?? <PaginationPreviousIcon />}
    </PaginationLink>
  );
}

export function PaginationNext({
  isDisabled,
  'aria-label': ownAriaLabel,
  className,
  style,
  onPress,
  children,
}: PaginationLinkProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Next page');
  const ctx = React.useContext(PaginationContext);
  const autoDisabled =
    ctx.page !== undefined && ctx.total !== undefined ? ctx.page >= ctx.total : false;
  return (
    <PaginationLink
      isDisabled={isDisabled ?? autoDisabled}
      aria-label={ariaLabel}
      className={className}
      style={style}
      onPress={
        onPress ??
        (ctx.setPage && ctx.page !== undefined ? () => ctx.setPage?.(ctx.page! + 1) : undefined)
      }
    >
      {children ?? <PaginationNextIcon />}
    </PaginationLink>
  );
}

export function PaginationEllipsis({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="pagination-ellipsis"
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(28),
            height: px(28),
          },
        },
        style,
      )}
    >
      <Text size={13} tone="muted">
        …
      </Text>
    </Box>
  );
}

export const Pagination = Object.assign(PaginationRoot, {
  Summary: PaginationSummary,
  Content: PaginationContent,
  Item: PaginationItem,
  Link: PaginationLink,
  Previous: PaginationPrevious,
  Next: PaginationNext,
  PreviousIcon: PaginationPreviousIcon,
  NextIcon: PaginationNextIcon,
  Ellipsis: PaginationEllipsis,
});
