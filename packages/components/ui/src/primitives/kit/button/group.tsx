/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { pct, px, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import type { ControlSize } from '../../../tokens/controls.js';
import { Box } from '../../elements.js';
import { KgxButton, type KgxButtonProps } from '../../controls.js';
import { Button, type ButtonProps } from '../button.js';
import { Separator } from '../../layout/separator.js';
import type { ButtonVariant } from './variants.js';
import { ButtonGroupContext } from './context.js';

export type ButtonGroupVariant = ButtonVariant;

export interface ButtonGroupProps {
  readonly id?: string;
  readonly variant?: ButtonGroupVariant;
  readonly size?: ControlSize;
  readonly orientation?: 'horizontal' | 'vertical';
  readonly fullWidth?: boolean;
  readonly isDisabled?: boolean;
  readonly hideSeparator?: boolean;
  readonly className?: string;
  readonly 'aria-label'?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function isButtonElement(
  node: React.ReactNode,
): node is React.ReactElement<KgxButtonProps & ButtonProps> {
  return (
    React.isValidElement<KgxButtonProps & ButtonProps>(node) &&
    (node.type === Button || node.type === KgxButton)
  );
}

function isSeparatorElement(node: React.ReactNode): boolean {
  return React.isValidElement(node) && node.type === ButtonGroupSeparator;
}

function ButtonGroupRoot({
  id,
  variant,
  size,
  orientation = 'horizontal',
  fullWidth = false,
  isDisabled = false,
  hideSeparator = false,
  className,
  'aria-label': ariaLabel,
  style,
  children,
}: ButtonGroupProps): React.ReactElement {
  const nodes = React.Children.toArray(children);
  const count = nodes.filter(isButtonElement).length;
  const hasExplicitSeparator = nodes.some(isSeparatorElement);
  let index = 0;

  const rendered: React.ReactNode[] = [];
  for (let i = 0; i < nodes.length; i += 1) {
    const child = nodes[i];
    if (!isButtonElement(child)) {
      if (isSeparatorElement(child) && hideSeparator) continue;
      rendered.push(child);
      continue;
    }
    const props = child.props;
    const fill = props.fullWidth ?? fullWidth;
    const position = index++;
    if (!hideSeparator && !hasExplicitSeparator && position > 0) {
      rendered.push(
        <ButtonGroupContext.Provider
          key={`sep-${position}`}
          value={{ orientation, index: position, count, fullWidth: fill }}
        >
          <ButtonGroupSeparator />
        </ButtonGroupContext.Provider>,
      );
    }
    rendered.push(
      <ButtonGroupContext.Provider
        key={child.key ?? position}
        value={{ orientation, index: position, count, fullWidth: fill }}
      >
        {React.cloneElement(child, {
          size: props.size ?? size,
          variant: props.variant ?? variant,
          disabled: props.disabled ?? props.isDisabled ?? isDisabled,
          destructive: props.destructive ?? variant === 'danger',
          fullWidth: fill,
        })}
      </ButtonGroupContext.Provider>,
    );
  }

  return (
    <Box
      id={id}
      className={className}
      role="group"
      ariaLabel={ariaLabel}
      dataKind="button-group"
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            direction: orientation === 'horizontal' ? 'row' : 'column',
            alignItems: 'stretch',
            gap: px(0),
            ...(fullWidth ? { width: pct(100) } : {}),
          },
        },
        style,
      )}
    >
      {rendered}
    </Box>
  );
}

export interface ButtonGroupSeparatorProps {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

export function ButtonGroupSeparator({
  className,
  style,
}: ButtonGroupSeparatorProps): React.ReactElement {
  const group = React.useContext(ButtonGroupContext);
  const vertical = typeof group === 'object' && group.orientation === 'vertical';
  return (
    <Separator
      isDecorative={false}
      orientation={vertical ? 'horizontal' : 'vertical'}
      variant="secondary"
      className={className}
      style={composeStyles(
        {
          layout: {
            alignSelf: 'stretch',
            flexShrink: 0,
            ...(vertical ? { width: pct(100), height: px(1) } : { width: px(1) }),
          },
          pointerEvents: 'none',
        },
        style,
      )}
    />
  );
}

export const ButtonGroup = Object.assign(ButtonGroupRoot, { Separator: ButtonGroupSeparator });
