/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, px } from '@kgx/ir';
import { Box, Button, Row, Text } from '@kgx/ui';
import { column } from '../../tools.js';

/** The fields of one row of a list that the person fills. */
export function Line({
  children,
  label,
  onRemove,
}: {
  readonly children: React.ReactNode;
  readonly label: string;
  readonly onRemove: () => void;
}): React.ReactElement {
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(8),
          padding: insets(6, 12),
          flexShrink: 0,
        },
      }}
    >
      {children}
      <Button size="sm" aria-label={label} onPress={onRemove}>
        −
      </Button>
    </Box>
  );
}

/** What stands in the middle of a list with nothing in it, and the button that adds to it. */
export function Rows({
  empty,
  add,
  onAdd,
  children,
  none,
}: {
  readonly empty: string;
  readonly add: string;
  readonly onAdd: () => void;
  readonly none: boolean;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <Box style={{ layout: { ...column.layout, padding: insets(4, 0) } }}>
      {none ? (
        <Text
          size={12.5}
          tone="secondary"
          style={{ layout: { padding: insets(10, 12) }, typography: { align: 'center' } }}
        >
          {empty}
        </Text>
      ) : (
        children
      )}
      <Row justify="end" style={{ layout: { padding: insets(6, 12), flexShrink: 0 } }}>
        <Button size="sm" onPress={onAdd}>
          {add}
        </Button>
      </Row>
    </Box>
  );
}

/** A part of a row that takes what is left, or as much as it is told. */
export const Cell = ({
  children,
  width,
}: {
  readonly children: React.ReactNode;
  readonly width?: number;
}): React.ReactElement => (
  <Box
    style={{
      layout:
        width === undefined
          ? { flexGrow: 1, flexShrink: 1, width: px(0), minWidth: px(0) }
          : { width: px(width), flexShrink: 0 },
    }}
  >
    {children}
  </Box>
);
