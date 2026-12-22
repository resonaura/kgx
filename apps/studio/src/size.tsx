/* SPDX-License-Identifier: Apache-2.0. */
import { Row, KgxSelect, Text, type ControlSize } from '@kgx/ui';

export function DefaultSize({
  controlSize,
  onControlSizeChange,
}: {
  readonly controlSize?: ControlSize;
  readonly onControlSizeChange?: (value: ControlSize | undefined) => void;
}) {
  return (
    <Row align="center" justify="between" gapPx={6}>
      <Text size={11.5} weight={600} tone="muted">
        Default size
      </Text>
      <KgxSelect<ControlSize | 'auto'>
        aria-label="Default control size"
        size="sm"
        value={controlSize ?? 'auto'}
        onChange={(next) => onControlSizeChange?.(next === 'auto' ? undefined : next)}
        options={[
          { value: 'auto', label: 'Auto' },
          { value: 'sm', label: 'sm' },
          { value: 'md', label: 'md' },
          { value: 'lg', label: 'lg' },
        ]}
      />
    </Row>
  );
}
