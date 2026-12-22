/* SPDX-License-Identifier: Apache-2.0. */
import { useState } from 'react';
import { px } from '@kgx/ir';
import {
  Box,
  Checkbox,
  ICON_PACK_OPTIONS,
  isIconOptionVisible,
  KgxSelect,
  KgxSlider,
  resolveIconOptions,
  resolveIconProvider,
  Row,
  Stack,
  Text,
  type IconPackId,
  type IconPackOptions,
} from '@kgx/ui';

const iconPackOptions = ICON_PACK_OPTIONS.map((p) => ({
  value: p.id,
  label: p.label,
}));

export function IconPackOptionFields({
  iconPack,
  iconOptions,
  onIconOptionsChange,
}: {
  readonly iconPack: IconPackId;
  readonly iconOptions?: IconPackOptions;
  readonly onIconOptionsChange?: (value: IconPackOptions) => void;
}) {
  const provider = resolveIconProvider(iconPack);
  const descriptors = provider.options ?? [];
  if (descriptors.length === 0) return null;
  const resolved = resolveIconOptions(provider, iconOptions);
  const update = (key: string, value: string | number | boolean) => {
    onIconOptionsChange?.({ ...resolved, [key]: value });
  };

  return (
    <>
      {descriptors.map((desc) => {
        if (!isIconOptionVisible(desc, resolved)) return null;
        if (desc.kind === 'select') {
          const val = String(resolved[desc.key] ?? desc.defaultValue);
          return (
            <Row key={desc.key} align="center" justify="between" gapPx={6}>
              <Text size={11.5} weight={600} tone="muted">
                {`Icon ${desc.label.toLowerCase()}`}
              </Text>
              <Box style={{ layout: { width: px(136) } }}>
                <KgxSelect
                  aria-label={`${provider.label} ${desc.label}`}
                  value={val}
                  options={desc.options}
                  onChange={(next) => update(desc.key, next)}
                />
              </Box>
            </Row>
          );
        }
        if (desc.kind === 'boolean') {
          const checked = Boolean(resolved[desc.key] ?? desc.defaultValue);
          return (
            <Checkbox
              key={desc.key}
              label={`Icon ${desc.label.toLowerCase()}`}
              checked={checked}
              onChange={(next) => update(desc.key, next)}
            />
          );
        }
        const num = Number(resolved[desc.key] ?? desc.defaultValue);
        const formatted = Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/0$/, '');
        return (
          <Row key={desc.key} align="center" justify="between" gapPx={6}>
            <Text size={11.5} weight={600} tone="muted">
              {`Icon ${desc.label.toLowerCase()}`}
            </Text>
            <Box style={{ layout: { width: px(110) } }}>
              <KgxSlider
                aria-label={`${provider.label} ${desc.label}`}
                min={desc.min}
                max={desc.max}
                step={desc.step}
                value={num}
                onChange={(next) => update(desc.key, next)}
              />
            </Box>
            <Text mono size={11.5} tone="muted">{`${formatted}${desc.unit ?? ''}`}</Text>
          </Row>
        );
      })}
    </>
  );
}

export function useStudioIcons() {
  const [iconPack, setIconPack] = useState<IconPackId>('lucide');
  const [optionsByPack, setOptionsByPack] = useState<Readonly<Record<string, IconPackOptions>>>({});
  const iconOptions = optionsByPack[iconPack];
  const setIconOptions = (next: IconPackOptions) => {
    setOptionsByPack((prev) => ({ ...prev, [iconPack]: next }));
  };
  return { iconPack, setIconPack, iconOptions, setIconOptions };
}

export function IconPackControl({
  iconPack,
  onIconPackChange,
  iconOptions,
  onIconOptionsChange,
}: {
  readonly iconPack: IconPackId;
  readonly onIconPackChange: (value: IconPackId) => void;
  readonly iconOptions?: IconPackOptions;
  readonly onIconOptionsChange?: (value: IconPackOptions) => void;
}) {
  return (
    <Stack gapPx={10} align="stretch">
      <Row align="center" justify="between" gapPx={6}>
        <Text size={11.5} weight={600} tone="muted">
          Icons
        </Text>
        <Box style={{ layout: { width: px(136) } }}>
          <KgxSelect
            aria-label="Icon library"
            value={iconPack}
            options={iconPackOptions}
            onChange={(v) => onIconPackChange(v as IconPackId)}
          />
        </Box>
      </Row>
      <IconPackOptionFields
        iconPack={iconPack}
        iconOptions={iconOptions}
        onIconOptionsChange={onIconOptionsChange}
      />
    </Stack>
  );
}
