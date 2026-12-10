/*
 * KazumiGX — originally developed as part of Haus.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import * as React from 'react';
import type { UiNode } from '@kgx/ir';
import type { HausUiContextValue } from './context.js';
import { Select } from './kit/select.js';

/**
 * Renders a `UiNode` tree through the content host (the engine inside a KGX frame), falling back
 * to the base host for primitives the content host does not draw itself.
 */
export function renderUiNodeThroughHost(node: UiNode, ctx: HausUiContextValue): React.ReactElement {
  const renderedChildren: React.ReactNode[] = [];
  if (node.props.text !== undefined) renderedChildren.push(node.props.text);
  node.children.forEach((child, idx) => {
    const el = renderUiNodeThroughHost(child, ctx);
    renderedChildren.push(React.cloneElement(el, { key: child.id ?? `${child.kind}-${idx}` }));
  });
  const children = renderedChildren.length > 0 ? renderedChildren : undefined;

  switch (node.kind) {
    case 'button':
    case 'switch':
      return ctx.contentHost.renderPressable(
        {
          id: node.id,
          className: node.props.className,
          style: node.style,
          role: node.props.role,
          ariaLabel: node.props.ariaLabel,
          ariaChecked: node.props.checked,
          ariaPressed: node.props.ariaPressed,
          disabled: node.props.disabled,
          dataKind: node.kind,
          onPress: node.events.onPress,
          children,
        },
        ctx,
      );
    case 'text':
    case 'badge':
      return ctx.contentHost.renderText(
        {
          id: node.id,
          className: node.props.className,
          style: node.style,
          role: node.props.role,
          ariaLabel: node.props.ariaLabel,
          dataKind: node.kind,
          children,
        },
        ctx,
      );
    case 'heading': {
      const props = {
        id: node.id,
        className: node.props.className,
        style: node.style,
        level: node.props.headingLevel,
        dataKind: node.kind,
        children,
      };
      return ctx.contentHost.renderHeading?.(props, ctx) ?? ctx.host.renderHeading(props, ctx);
    }
    case 'image': {
      const props = {
        id: node.id,
        className: node.props.className,
        src: node.props.src ?? '',
        alt: node.props.alt,
        style: node.style,
      };
      return ctx.contentHost.renderImage?.(props, ctx) ?? ctx.host.renderImage(props, ctx);
    }
    case 'divider': {
      const props = { id: node.id, className: node.props.className, style: node.style };
      return ctx.contentHost.renderDivider?.(props, ctx) ?? ctx.host.renderDivider(props, ctx);
    }
    case 'input': {
      const props = {
        id: node.id,
        className: node.props.className,
        value: String(node.props.value ?? ''),
        placeholder: node.props.placeholder,
        disabled: node.props.disabled,
        ariaLabel: node.props.ariaLabel,
        style: node.style,
        onChange: node.events.onInput,
      };
      return ctx.contentHost.renderTextInput?.(props, ctx) ?? ctx.host.renderTextInput(props, ctx);
    }
    case 'select':
      return React.createElement(Select, {
        id: node.id,
        className: node.props.className,
        value: String(node.props.value ?? ''),
        items: node.props.options ?? [],
        disabled: node.props.disabled,
        'aria-label': node.props.ariaLabel,
        style: node.style,
        onChange: (value: string) => node.events.onChange?.(value),
      });
    case 'scroll': {
      const props = { id: node.id, className: node.props.className, style: node.style, children };
      return (
        ctx.contentHost.renderScrollView?.(props, ctx) ?? ctx.host.renderScrollView(props, ctx)
      );
    }
    default:
      return ctx.contentHost.renderBox(
        {
          id: node.id,
          className: node.props.className,
          style: node.style,
          role: node.props.role,
          ariaLabel: node.props.ariaLabel,
          dataKind: node.kind,
          children,
        },
        ctx,
      );
  }
}
