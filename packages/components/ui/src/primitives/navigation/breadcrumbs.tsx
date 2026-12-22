/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, px, SolidMaterial, transparentColor, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { Box, KgxLink, Pressable, Row, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';

export interface LinkProps {
  readonly id?: string;
  readonly href?: string;
  readonly target?: string;
  readonly rel?: string;
  readonly download?: string | boolean;
  readonly isDisabled?: boolean;
  readonly autoFocus?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onPress?: () => void;
  readonly render?: (props: LinkProps) => React.ReactElement;
  readonly children?: React.ReactNode;
}

function LinkRoot(props: LinkProps): React.ReactElement {
  const {
    id,
    href,
    target,
    rel,
    isDisabled = false,
    'aria-label': ariaLabel,
    className,
    style,
    onPress,
    render,
    children,
  } = props;
  if (render) return render(props);
  const linkStyle = composeStyles(
    {
      layout: { display: 'inline-flex', direction: 'row', alignItems: 'center', gap: px(4) },
      typography: { size: 13.5, weight: 500, color: colorToken('accent') },
      opacity: isDisabled ? 0.45 : 1,
      cursor: isDisabled ? 'default' : 'pointer',
    },
    style,
  );
  if (href && !isDisabled) {
    return (
      <KgxLink
        id={id}
        href={href}
        target={target}
        rel={rel ?? (target === '_blank' ? 'noopener noreferrer' : undefined)}
        title={ariaLabel}
        className={className}
        style={linkStyle}
        onPress={onPress}
      >
        {children}
      </KgxLink>
    );
  }
  return (
    <Pressable
      id={id}
      role="link"
      ariaLabel={ariaLabel}
      disabled={isDisabled}
      className={className}
      dataKind="link"
      onActivate={() => {
        if (!isDisabled) onPress?.();
      }}
      style={composeStyles(
        {
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
        },
        linkStyle,
      )}
    >
      {children}
    </Pressable>
  );
}

export function LinkIcon({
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
      ariaHidden
      className={className}
      dataKind="link-icon"
      style={composeStyles({ layout: { display: 'inline-flex', alignItems: 'center' } }, style)}
    >
      {children ?? <KgxIcon name="external-link" size={13} strokeWidth={1.65} />}
    </Box>
  );
}

export const Link = Object.assign(LinkRoot, { Icon: LinkIcon });

interface BreadcrumbsCtx {
  readonly isDisabled: boolean;
}

const BreadcrumbsContext = React.createContext<BreadcrumbsCtx>({ isDisabled: false });

export interface BreadcrumbsProps {
  readonly id?: string;
  readonly separator?: React.ReactNode;
  readonly isDisabled?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly render?: (props: BreadcrumbsProps) => React.ReactElement;
  readonly children?: React.ReactNode;
}

function BreadcrumbsRoot(props: BreadcrumbsProps): React.ReactElement {
  const {
    id,
    separator,
    isDisabled = false,
    'aria-label': ariaLabel = 'Breadcrumb',
    className,
    style,
    render,
    children,
  } = props;
  if (render) return render(props);
  const items = React.Children.toArray(children);
  return (
    <BreadcrumbsContext.Provider value={{ isDisabled }}>
      <Box
        id={id}
        semantic="nav"
        ariaLabel={ariaLabel}
        className={className}
        dataKind="breadcrumbs"
        style={style}
      >
        <Row semantic="ordered-list" gapPx={6} align="center" wrap>
          {items.map((child, idx) => {
            const isLast = idx === items.length - 1;
            const cloned =
              React.isValidElement<BreadcrumbsItemProps>(child) && child.type === BreadcrumbsItem
                ? React.cloneElement(child, { isCurrent: child.props.isCurrent ?? isLast })
                : child;
            return (
              <React.Fragment
                key={React.isValidElement(child) && child.key != null ? child.key : idx}
              >
                {idx > 0 && <BreadcrumbsSeparator>{separator}</BreadcrumbsSeparator>}
                {cloned}
              </React.Fragment>
            );
          })}
        </Row>
      </Box>
    </BreadcrumbsContext.Provider>
  );
}

export interface BreadcrumbsItemProps {
  readonly id?: string;
  readonly href?: string;
  readonly isCurrent?: boolean;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onPress?: () => void;
  readonly children?: React.ReactNode;
}

export function BreadcrumbsItem({
  id,
  href,
  isCurrent = false,
  isDisabled,
  className,
  style,
  onPress,
  children,
}: BreadcrumbsItemProps): React.ReactElement {
  const ctx = React.useContext(BreadcrumbsContext);
  const disabled = Boolean(isDisabled ?? ctx.isDisabled);
  return (
    <Box
      id={id}
      semantic="listitem"
      className={className}
      dataKind="breadcrumbs-item"
      // As high as its text. A list item of a page would be as high as a line of the page.
      style={composeStyles({ layout: { display: 'flex' } }, style)}
    >
      {isCurrent ? (
        <Text size={13} weight={600} tone="primary" dataAttrs={{ current: 'page' }}>
          {children}
        </Text>
      ) : (
        <Link
          href={href}
          isDisabled={disabled}
          onPress={onPress}
          style={{ typography: { size: 13, weight: 500, color: colorToken('textSecondary') } }}
        >
          {children}
        </Link>
      )}
    </Box>
  );
}

export function BreadcrumbsSeparator({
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
      ariaHidden
      className={className}
      dataKind="breadcrumbs-separator"
      style={composeStyles(
        {
          layout: { display: 'inline-flex', alignItems: 'center' },
          typography: { color: colorToken('textMuted') },
        },
        style,
      )}
    >
      {children ?? <KgxIcon name="chevron-right" size={12} strokeWidth={1.7} />}
    </Box>
  );
}

export const Breadcrumbs = Object.assign(BreadcrumbsRoot, {
  Item: BreadcrumbsItem,
  Separator: BreadcrumbsSeparator,
});
