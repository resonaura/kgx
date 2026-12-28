/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, rgba } from '@kgx/ir';
import { Box, Button, Glass, Picker, Row, Slider, Stack, Text, TextInput, Toggle } from '@kgx/ui';
import type { WidgetsPort } from '../core/store.js';
import type {
  WidgetConfig,
  WidgetConfigField,
  WidgetDynamicOptionsField,
  WidgetManifest,
  WidgetSelectOption,
} from '../sdk/types.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

function DynamicPickerField({
  port,
  widgetId,
  field,
  value,
  onChange,
}: {
  readonly port: WidgetsPort;
  readonly widgetId: string;
  readonly field: WidgetDynamicOptionsField;
  readonly value: string;
  readonly onChange: (next: string) => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const [options, setOptions] = React.useState<readonly WidgetSelectOption[] | null>(null);

  React.useEffect(() => {
    let alive = true;
    void port.loadConfigOptions(widgetId, field.queryKey).then((loaded) => {
      if (alive) setOptions(loaded);
    });
    return () => {
      alive = false;
    };
  }, [port, widgetId, field.queryKey]);

  if (options === null) {
    return (
      <Row justify="between" align="center">
        <Text size={12} tone="primary">
          {localize(field.label)}
        </Text>
        <Text size={11.5} tone="muted">
          {t('Loading…')}
        </Text>
      </Row>
    );
  }

  const list =
    options.length > 0
      ? options
      : [{ value: field.defaultValue, label: field.emptyLabel ?? t('Default') }];
  const selected = list.some((opt) => opt.value === value) ? value : list[0]!.value;

  return (
    <Picker
      label={localize(field.label)}
      selection={selected}
      options={list.map((opt) => ({ value: opt.value, label: localize(opt.label) }))}
      onSelectionChange={onChange}
    />
  );
}

/**
 * Inline desktop configuration popover auto-generated from a widget's `ConfigurationSchema`.
 * Edits apply strictly to a single `instanceId` so duplicate widgets remain independently configured.
 */
export function WidgetConfigPopover({
  port,
  manifest,
  instanceId,
  config,
  onClose,
}: {
  readonly port: WidgetsPort;
  readonly manifest: WidgetManifest;
  readonly instanceId: string;
  readonly config: WidgetConfig;
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const fields = manifest.configurationSchema?.fields ?? [];

  const renderField = (field: WidgetConfigField): React.ReactElement => {
    const current = config[field.key] ?? field.defaultValue;
    switch (field.type) {
      case 'boolean':
        return (
          <Toggle
            key={field.key}
            label={localize(field.label)}
            {...(field.description ? { description: field.description } : {})}
            isOn={Boolean(current)}
            onIsOnChange={(next) => port.updateConfig(instanceId, { [field.key]: next })}
          />
        );
      case 'number':
        return (
          <Slider
            key={field.key}
            label={localize(field.label)}
            min={field.min ?? 0}
            max={field.max ?? 100}
            step={field.step ?? 1}
            value={typeof current === 'number' ? current : field.defaultValue}
            onChange={(next) => port.updateConfig(instanceId, { [field.key]: next })}
          />
        );
      case 'string':
        return (
          <Stack key={field.key} gapPx={4} align="stretch">
            <Text size={12} weight={500} tone="primary">
              {localize(field.label)}
            </Text>
            <TextInput
              ariaLabel={localize(field.label)}
              value={typeof current === 'string' ? current : field.defaultValue}
              placeholder={field.placeholder ?? ''}
              onChange={(next) => port.updateConfig(instanceId, { [field.key]: next })}
              style={{ layout: { width: pct(100) } }}
            />
          </Stack>
        );
      case 'select':
        return (
          <Picker
            key={field.key}
            label={localize(field.label)}
            selection={typeof current === 'string' ? current : field.defaultValue}
            options={field.options.map((opt) => ({ value: opt.value, label: localize(opt.label) }))}
            onSelectionChange={(next) => port.updateConfig(instanceId, { [field.key]: next })}
          />
        );
      case 'dynamicOptions':
        return (
          <DynamicPickerField
            key={field.key}
            port={port}
            widgetId={manifest.id}
            field={field}
            value={typeof current === 'string' ? current : field.defaultValue}
            onChange={(next) => port.updateConfig(instanceId, { [field.key]: next })}
          />
        );
    }
  };

  return (
    <Box
      role="dialog"
      ariaLabel={t('Edit {name}', { name: localize(manifest.displayName) })}
      dataKind="widget-config-popover"
      motion={{
        initial: { opacity: 0, scale: 0.95, y: -4 },
        animate: { opacity: 1, scale: 1, y: 0 },
        durationMs: 170,
        ease: 'easeOut',
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}
      style={{
        layout: {
          position: 'relative',
          width: px(296),
          zIndex: 40,
        },
        pointerEvents: 'auto',
      }}
    >
      <Glass
        paddingPx={14}
        radiusPx={18}
        style={{
          shadows: [{ offsetX: 0, offsetY: 16, blurRadius: 36, color: colorToken('shadow') }],
          border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.22) },
        }}
      >
        <Stack gapPx={12} align="stretch">
          <Row justify="between" align="center">
            <Stack gapPx={1}>
              <Text size={13} weight={600} tone="primary">
                {localize(manifest.displayName)}
              </Text>
              <Text size={11} tone="secondary">
                {localize(manifest.appName)}
              </Text>
            </Stack>
            <Button size="sm" variant="primary" onClick={onClose}>
              {t('Done')}
            </Button>
          </Row>
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'column',
                gap: px(10),
                padding: insets(4, 0, 2, 0),
                width: pct(100),
              },
            }}
          >
            {fields.map(renderField)}
          </Box>
        </Stack>
      </Glass>
    </Box>
  );
}
