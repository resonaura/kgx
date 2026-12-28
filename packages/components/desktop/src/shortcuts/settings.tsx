/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  Checkbox,
  KgxIcon,
  Modal,
  Picker,
  Pressable,
  Row,
  ScrollView,
  Stack,
  Text,
  TextInput,
} from '@kgx/ui';
import { SHORTCUT_CATEGORIES } from './defaults.js';
import type { ShortcutManager } from './manager.js';
import { KeyRecorderPill } from './recorder-pill.js';
import type { InhibitToken, ResolvedShortcut, ShortcutCategoryId } from './types.js';
import { useLocalize, useTranslation } from '../locale/i18n.js';

export interface KeyboardShortcutsModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly manager: ShortcutManager;
  readonly apps?: readonly { readonly id: string; readonly name: string }[];
}

/**
 * macOS-style Keyboard Shortcuts manager sheet (`Settings -> Keyboard -> Keyboard Shortcuts`).
 * Features category sidebar, scrollable action list with enable checkboxes, interactive
 * double-click Key Recorder Pills, conflict warning badges, App Shortcuts `+`/`-`, and
 * Restore Defaults / Done footer.
 */
export function KeyboardShortcutsModal({
  open,
  onOpenChange,
  manager,
  apps = [],
}: KeyboardShortcutsModalProps): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const snapshot = React.useSyncExternalStore(manager.subscribe, manager.state, manager.state);
  const [category, setCategory] = React.useState<ShortcutCategoryId>('system');
  const [recordingId, setRecordingId] = React.useState<string | null>(null);
  const [selectedRuleId, setSelectedRuleId] = React.useState<string | null>(null);
  const [addingAppRule, setAddingAppRule] = React.useState(false);
  const [draftAppId, setDraftAppId] = React.useState('*');
  const [draftAction, setDraftAction] = React.useState('');
  const [draftAcc, setDraftAcc] = React.useState<string | null>(null);
  const [recordingDraft, setRecordingDraft] = React.useState(false);
  const inhibitRef = React.useRef<InhibitToken | null>(null);

  const isRecording = recordingId !== null || recordingDraft;
  React.useEffect(() => {
    if (isRecording) {
      inhibitRef.current?.release();
      inhibitRef.current = manager.inhibit('key-recorder', { allowEmergency: false });
      return () => {
        inhibitRef.current?.release();
        inhibitRef.current = null;
      };
    }
    inhibitRef.current?.release();
    inhibitRef.current = null;
    return undefined;
  }, [isRecording, manager]);

  React.useEffect(() => {
    if (!open) {
      setRecordingId(null);
      setRecordingDraft(false);
      setAddingAppRule(false);
    }
  }, [open]);

  const itemsInCategory = snapshot.items.filter((item) => item.category === category);
  const appOptions = React.useMemo(
    () => [
      { value: '*', label: t('All Applications') },
      ...apps.map((app) => ({ value: app.id, label: app.name })),
    ],
    [apps, t],
  );
  const appNameOf = (id: string | undefined): string =>
    !id || id === '*' ? t('All Applications') : (apps.find((a) => a.id === id)?.name ?? id);

  /** A shortcut of the person's own has the name that they gave it. */
  const labelOf = (item: ResolvedShortcut): string =>
    item.custom ? item.label : localize(item.label);

  const categoryHasConflict = (cat: ShortcutCategoryId): boolean =>
    snapshot.items.some((item) => item.category === cat && snapshot.conflicts.has(item.id));

  const renderRow = (item: ResolvedShortcut): React.ReactElement => {
    const conflict = snapshot.conflicts.get(item.id);
    const isCustom = item.custom === true;
    const selected = isCustom && selectedRuleId === item.id;
    return (
      <Row
        key={item.id}
        align="center"
        justify="between"
        gapPx={10}
        onPress={isCustom ? () => setSelectedRuleId(item.id) : undefined}
        style={{
          layout: {
            width: pct(100),
            minHeight: px(38),
            padding: insets(6, 10),
          },
          corners: corners(8, 'round'),
          material: new SolidMaterial(selected ? colorToken('accent', 0.14) : rgba(0, 0, 0, 0)),
        }}
      >
        <Row align="center" gapPx={10} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
          <Checkbox
            aria-label={t('Enable {name}', { name: labelOf(item) })}
            isSelected={item.enabled}
            onChange={(checked) => manager.setEnabled(item.id, checked)}
          />
          <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
            <Text
              size={13}
              weight={500}
              style={{
                typography: {
                  truncate: true,
                  color: item.enabled ? colorToken('textPrimary') : colorToken('textSecondary'),
                },
              }}
            >
              {labelOf(item)}
            </Text>
            {item.appId && (
              <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
                {appNameOf(item.appId)}
              </Text>
            )}
          </Stack>
        </Row>
        <KeyRecorderPill
          accelerator={item.accelerator}
          recording={recordingId === item.id}
          conflict={conflict}
          onStartRecord={() => {
            setRecordingDraft(false);
            setRecordingId(item.id);
          }}
          onCommit={(nextAcc) => {
            manager.setAccelerator(item.id, nextAcc);
            setRecordingId(null);
          }}
          onCancel={() => setRecordingId(null)}
          onClear={() => {
            manager.setAccelerator(item.id, null);
            setRecordingId(null);
          }}
        />
      </Row>
    );
  };

  const commitDraftRule = (): void => {
    if (!draftAction.trim() || !draftAcc) return;
    const created = manager.addAppShortcut({
      appId: draftAppId,
      menuAction: draftAction.trim(),
      accelerator: draftAcc,
    });
    if (created) {
      setSelectedRuleId(created.id);
      setDraftAction('');
      setDraftAcc(null);
      setAddingAppRule(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={t('Keyboard Shortcuts')}
      size="lg"
      footer={
        <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setRecordingId(null);
              manager.restoreDefaults();
            }}
          >
            {t('Restore Defaults')}
          </Button>
          <Button size="sm" variant="primary" onClick={() => onOpenChange(false)}>
            {t('Done')}
          </Button>
        </Row>
      }
    >
      <Row
        gapPx={12}
        align="stretch"
        style={{ layout: { width: pct(100), height: px(420), minHeight: px(340) } }}
      >
        {/* Left Category Sidebar */}
        <Stack
          gapPx={4}
          style={{
            layout: {
              width: px(208),
              flexShrink: 0,
              padding: insets(6),
            },
            corners: corners(12, 'superellipse', 1.4),
            material: new SolidMaterial(colorToken('surfaceSecondary', 0.6)),
          }}
        >
          {SHORTCUT_CATEGORIES.map((cat) => {
            const active = category === cat.id;
            const hasConflict = categoryHasConflict(cat.id);
            return (
              <Pressable
                key={cat.id}
                ariaLabel={localize(cat.label)}
                ariaCurrent={active ? 'page' : undefined}
                onActivate={() => setCategory(cat.id)}
                style={{
                  layout: {
                    width: pct(100),
                    padding: insets(8, 10),
                    display: 'flex',
                    direction: 'row',
                    alignItems: 'center',
                    justifyContent: 'between',
                    gap: px(8),
                  },
                  corners: corners(8, 'round'),
                  material: new SolidMaterial(
                    active ? colorToken('accent', 0.22) : rgba(0, 0, 0, 0),
                  ),
                  cursor: 'pointer',
                  selectNone: true,
                }}
              >
                <Row align="center" gapPx={8} style={{ layout: { minWidth: px(0) } }}>
                  <KgxIcon
                    name={cat.icon}
                    size={15}
                    color={active ? colorToken('accent') : colorToken('textSecondary')}
                  />
                  <Text
                    size={12.5}
                    weight={active ? 600 : 500}
                    style={{
                      typography: {
                        truncate: true,
                        color: active ? colorToken('textPrimary') : colorToken('textSecondary'),
                      },
                    }}
                  >
                    {localize(cat.label)}
                  </Text>
                </Row>
                {hasConflict && <KgxIcon name="warning" size={12} color={colorToken('warning')} />}
              </Pressable>
            );
          })}
        </Stack>

        {/* Right Shortcuts Pane */}
        <Stack
          gapPx={8}
          style={{
            layout: { flexGrow: 1, minWidth: px(0), height: pct(100) },
          }}
        >
          <Row justify="between" align="center" style={{ layout: { padding: insets(2, 6) } }}>
            <Text size={12} tone="secondary">
              {t(
                'Double-click a shortcut pill to record a new key combination. Press Esc to cancel or Backspace to clear.',
              )}
            </Text>
          </Row>

          <ScrollView
            ariaLabel={t('Shortcuts List')}
            style={{
              layout: { flexGrow: 1, minHeight: px(0), width: pct(100) },
              corners: corners(12, 'superellipse', 1.4),
              material: new SolidMaterial(colorToken('surfaceSecondary', 0.45)),
              border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
            }}
          >
            <Stack gapPx={2} style={{ layout: { padding: insets(6), width: pct(100) } }}>
              {itemsInCategory.length === 0 ? (
                <Box style={{ layout: { padding: insets(28, 12) } }}>
                  <Text size={12.5} tone="secondary" style={{ typography: { align: 'center' } }}>
                    {category === 'apps'
                      ? t('No custom App Shortcuts yet. Click + below to override a menu action.')
                      : t('No shortcuts in this category.')}
                  </Text>
                </Box>
              ) : (
                itemsInCategory.map(renderRow)
              )}
            </Stack>
          </ScrollView>

          {category === 'apps' && (
            <Stack gapPx={8}>
              {addingAppRule && (
                <Stack
                  gapPx={8}
                  style={{
                    layout: { padding: insets(10) },
                    corners: corners(10, 'round'),
                    material: new SolidMaterial(colorToken('surfaceSecondary', 0.7)),
                    border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
                  }}
                >
                  <Row gapPx={8} align="center">
                    <Box style={{ layout: { flexGrow: 1 } }}>
                      <Picker
                        label={t('Application')}
                        selection={draftAppId}
                        options={appOptions}
                        onSelectionChange={setDraftAppId}
                      />
                    </Box>
                  </Row>
                  <Row gapPx={8} align="center">
                    <TextInput
                      ariaLabel={t('Menu Action Title')}
                      placeholder={t('Menu title or action ID (e.g. Export PDF)')}
                      value={draftAction}
                      onChange={setDraftAction}
                      style={{ layout: { flexGrow: 1 } }}
                    />
                    <KeyRecorderPill
                      accelerator={draftAcc}
                      recording={recordingDraft}
                      onStartRecord={() => {
                        setRecordingId(null);
                        setRecordingDraft(true);
                      }}
                      onCommit={(acc) => {
                        setDraftAcc(acc);
                        setRecordingDraft(false);
                      }}
                      onCancel={() => setRecordingDraft(false)}
                      onClear={() => {
                        setDraftAcc(null);
                        setRecordingDraft(false);
                      }}
                    />
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={!draftAction.trim() || !draftAcc}
                      onClick={commitDraftRule}
                    >
                      {t('Add')}
                    </Button>
                  </Row>
                </Stack>
              )}
              <Row gapPx={6} align="center">
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={t('Add App Shortcut')}
                  icon={<KgxIcon name="plus" size={14} />}
                  onClick={() => setAddingAppRule((openAdd) => !openAdd)}
                />
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={t('Remove App Shortcut')}
                  disabled={selectedRuleId === null}
                  icon={<KgxIcon name="minus" size={14} />}
                  onClick={() => {
                    if (!selectedRuleId) return;
                    manager.removeAppShortcut(selectedRuleId);
                    setSelectedRuleId(null);
                  }}
                />
              </Row>
            </Stack>
          )}
        </Stack>
      </Row>
    </Modal>
  );
}
