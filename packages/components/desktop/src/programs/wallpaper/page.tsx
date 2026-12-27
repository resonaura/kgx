/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets } from '@kgx/ir';
import {
  Button,
  computeSolarState,
  KgxIcon,
  LabeledContent,
  Picker,
  Row,
  Section,
  Stack,
  Text,
  Toggle,
  useKgxWallpaper,
  useKgxWallpaperManager,
  type WallpaperShuffleInterval,
  type WallpaperShuffleScope,
} from '@kgx/ui';
import { resolveDesktopWallpaper } from '../../core/wallpapers.js';
import type { Wishes } from '../../core/wishes.js';
import type { WallpaperHostPort } from '../host.js';
import type { PageProps } from '../settings.js';
import { FamilySection, WallpaperTile } from './gallery.js';
import { WallpaperHero } from './preview.js';
import { SolarPreviewBar } from './solar-bar.js';

const SHUFFLE_LABELS: readonly {
  readonly value: WallpaperShuffleInterval;
  readonly label: string;
}[] = [
  { value: 'off', label: 'Never' },
  { value: '5m', label: 'Every 5 minutes' },
  { value: '15m', label: 'Every 15 minutes' },
  { value: '30m', label: 'Every 30 minutes' },
  { value: '1h', label: 'Every hour' },
  { value: 'day', label: 'Every day' },
];

const SCOPE_LABELS: readonly { readonly value: WallpaperShuffleScope; readonly label: string }[] = [
  { value: 'family', label: 'Current Collection' },
  { value: 'category', label: 'Current Category' },
  { value: 'all', label: 'All Wallpapers' },
];

/** Dedicated macOS-style System Settings -> Wallpaper manager page. */
export function WallpaperPage({
  state: { wishes },
  change,
  wallpapers,
}: PageProps & { readonly wallpapers?: WallpaperHostPort }): React.ReactElement {
  const manager = useKgxWallpaperManager();
  const snapshot = useKgxWallpaper();
  const [busy, setBusy] = React.useState(false);

  const wish = React.useCallback(
    (patch: Partial<Wishes>): void => {
      if (patch.solar) {
        const nextSolar = { ...wishes.solar, ...patch.solar };
        const nextDark = wishes.autoAppearance
          ? computeSolarState(new Date(), nextSolar).isDark
          : wishes.dark;
        change({ wishes: { ...patch, solar: nextSolar, dark: nextDark } });
        return;
      }
      change({ wishes: patch });
    },
    [change, wishes.solar, wishes.autoAppearance, wishes.dark],
  );

  const solar = React.useMemo(() => computeSolarState(new Date(), wishes.solar), [wishes.solar]);
  const resolved = React.useMemo(
    () =>
      resolveDesktopWallpaper(wishes.wallpaper, {
        dark: wishes.dark,
        behavior: wishes.wallpaperBehavior,
        fit: wishes.wallpaperFit,
        solar,
      }),
    [wishes.wallpaper, wishes.dark, wishes.wallpaperBehavior, wishes.wallpaperFit, solar],
  );

  const families = React.useMemo(
    () => manager.registry.listFamilies(),
    [manager, snapshot.registryVersion],
  );
  const collectionFamilies = families.filter((f) => f.category === 'collections');
  const dynamicFamilies = families.filter((f) => f.category === 'dynamic');
  const gradientFamilies = families.filter((f) => f.category === 'gradients');
  const pictureFamilies = families.filter((f) => f.category === 'pictures');
  const colorFamilies = families.filter((f) => f.category === 'colors');
  const customFamily = families.find((f) => f.category === 'custom');

  const handleAddPhotos = async (): Promise<void> => {
    if (!wallpapers?.pickPhotos || busy) return;
    setBusy(true);
    try {
      const added = await wallpapers.pickPhotos();
      if (added.length === 0) return;
      const existingIds = new Set(wishes.customWallpapers.map((item) => item.id));
      const merged = [
        ...wishes.customWallpapers,
        ...added.filter((item) => !existingIds.has(item.id)),
      ];
      wish({ customWallpapers: merged, wallpaper: added[0]?.id ?? wishes.wallpaper });
    } finally {
      setBusy(false);
    }
  };

  const handleAddFolder = async (): Promise<void> => {
    if (!wallpapers?.pickFolder || busy) return;
    setBusy(true);
    try {
      const folder = await wallpapers.pickFolder();
      if (!folder || wishes.wallpaperFolders.includes(folder)) return;
      wish({ wallpaperFolders: [...wishes.wallpaperFolders, folder] });
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveCustom = (id: string): void => {
    const remaining = wishes.customWallpapers.filter((item) => item.id !== id);
    const nextWallpaper = wishes.wallpaper === id ? 'glide-ocean' : wishes.wallpaper;
    wish({ customWallpapers: remaining, wallpaper: nextWallpaper });
  };

  const handleNextShuffle = (): void => {
    const next = manager.registry.nextInShuffle(wishes.wallpaper, wishes.wallpaperShuffleScope);
    if (next) wish({ wallpaper: next.id });
  };

  const showSolarBar =
    wishes.wallpaperBehavior === 'dynamic' ||
    wishes.autoAppearance ||
    typeof wishes.solar.previewMinutes === 'number';

  return (
    <>
      <WallpaperHero
        resolved={resolved}
        family={resolved.family}
        wishes={wishes}
        onWish={wish}
        onPickVariant={(id) => wish({ wallpaper: id })}
      />

      {showSolarBar && (
        <SolarPreviewBar
          solar={wishes.solar}
          onChange={(patch) => wish({ solar: { ...wishes.solar, ...patch } })}
        />
      )}

      <Section header="Rotation & Colour Adaptation">
        <Picker<WallpaperShuffleInterval>
          label="Change picture"
          selection={wishes.wallpaperShuffle}
          options={SHUFFLE_LABELS}
          onSelectionChange={(wallpaperShuffle) => wish({ wallpaperShuffle })}
        />
        {wishes.wallpaperShuffle !== 'off' && (
          <Picker<WallpaperShuffleScope>
            label="Shuffle from"
            selection={wishes.wallpaperShuffleScope}
            options={SCOPE_LABELS}
            onSelectionChange={(wallpaperShuffleScope) => wish({ wallpaperShuffleScope })}
          />
        )}
        <LabeledContent label="Shuffle now">
          <Button size="sm" variant="secondary" onClick={handleNextShuffle}>
            Next Wallpaper
          </Button>
        </LabeledContent>
        <Toggle
          label="Tint windows with wallpaper colour"
          isOn={wishes.tintWindows}
          onIsOnChange={(tintWindows) => wish({ tintWindows })}
        />
        <Toggle
          label="Adapt accent & tag hues to wallpaper"
          isOn={wishes.tintColors}
          onIsOnChange={(tintColors) => wish({ tintColors })}
        />
      </Section>

      {collectionFamilies.map((family) => (
        <FamilySection
          key={family.id}
          family={family}
          activeId={wishes.wallpaper}
          dark={wishes.dark}
          behavior={wishes.wallpaperBehavior}
          solar={solar}
          onSelect={(id) => wish({ wallpaper: id })}
          headerAction={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const next = manager.registry.nextInShuffle(
                  family.variants.some((v) => v.id === wishes.wallpaper)
                    ? wishes.wallpaper
                    : family.defaultVariantId,
                  'family',
                );
                wish({
                  wallpaper: next?.id ?? family.defaultVariantId,
                  wallpaperShuffleScope: 'family',
                });
              }}
            >
              Shuffle {family.name}
            </Button>
          }
        />
      ))}

      {dynamicFamilies.map((family) => (
        <FamilySection
          key={family.id}
          family={family}
          activeId={wishes.wallpaper}
          dark={wishes.dark}
          behavior={wishes.wallpaperBehavior}
          solar={solar}
          onSelect={(id) =>
            wish({
              wallpaper: id,
              wallpaperBehavior:
                wishes.wallpaperBehavior === 'automatic' ? 'dynamic' : wishes.wallpaperBehavior,
            })
          }
        />
      ))}

      {gradientFamilies.map((family) => (
        <FamilySection
          key={family.id}
          family={family}
          activeId={wishes.wallpaper}
          dark={wishes.dark}
          behavior={wishes.wallpaperBehavior}
          solar={solar}
          onSelect={(id) => wish({ wallpaper: id })}
        />
      ))}

      {pictureFamilies.map((family) => (
        <FamilySection
          key={family.id}
          family={family}
          activeId={wishes.wallpaper}
          dark={wishes.dark}
          behavior={wishes.wallpaperBehavior}
          solar={solar}
          onSelect={(id) => wish({ wallpaper: id })}
        />
      ))}

      {colorFamilies.map((family) => (
        <FamilySection
          key={family.id}
          family={family}
          activeId={wishes.wallpaper}
          dark={wishes.dark}
          behavior={wishes.wallpaperBehavior}
          solar={solar}
          onSelect={(id) => wish({ wallpaper: id })}
        />
      ))}

      <Section
        header="Your Photos & Folders"
        footer="On Linux, YuzuOS discovers wallpaper packs and photos in ~/.local/share/yuzuos/wallpapers, ~/Pictures/Wallpapers, and /usr/share/yuzuos/wallpapers."
      >
        <Stack gapPx={10} style={{ layout: { padding: insets(10, 12) } }}>
          <Row gapPx={8} style={{ layout: { wrap: 'wrap' } }}>
            {wallpapers?.pickPhotos && (
              <Button
                size="sm"
                variant="primary"
                disabled={busy}
                onClick={() => void handleAddPhotos()}
              >
                Add Photo…
              </Button>
            )}
            {wallpapers?.pickFolder && (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => void handleAddFolder()}
              >
                Add Folder…
              </Button>
            )}
          </Row>

          {customFamily && customFamily.variants.length > 0 ? (
            <Row
              role="radiogroup"
              ariaLabel="Your Photos"
              gapPx={10}
              style={{ layout: { wrap: 'wrap', alignItems: 'start' } }}
            >
              {customFamily.variants.map((variant) => (
                <WallpaperTile
                  key={variant.id}
                  variant={variant}
                  selected={variant.id === wishes.wallpaper}
                  dark={wishes.dark}
                  behavior={wishes.wallpaperBehavior}
                  solar={solar}
                  onSelect={() => wish({ wallpaper: variant.id })}
                  onRemove={() => handleRemoveCustom(variant.id)}
                />
              ))}
            </Row>
          ) : (
            <Text tone="secondary" size={12}>
              No custom photos added yet. Use Add Photo… to import an image as your desktop
              wallpaper.
            </Text>
          )}

          {wishes.wallpaperFolders.length > 0 && (
            <Stack gapPx={4}>
              <Text tone="secondary" size={11} weight={600}>
                Added Folders
              </Text>
              {wishes.wallpaperFolders.map((folder) => (
                <Row
                  key={folder}
                  style={{ layout: { alignItems: 'center', justifyContent: 'between' } }}
                >
                  <Row gapPx={6} style={{ layout: { alignItems: 'center' } }}>
                    <KgxIcon name="folder" size={13} color={colorToken('textSecondary')} />
                    <Text tone="primary" size={12}>
                      {folder}
                    </Text>
                  </Row>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      wish({
                        wallpaperFolders: wishes.wallpaperFolders.filter((item) => item !== folder),
                      })
                    }
                  >
                    Remove
                  </Button>
                </Row>
              ))}
            </Stack>
          )}

          {wallpapers?.searchPaths && wallpapers.searchPaths.length > 0 && (
            <Stack gapPx={2}>
              <Text tone="secondary" size={11} weight={600}>
                System & User Wallpaper Paths
              </Text>
              {wallpapers.searchPaths.map((dir) => (
                <Text key={dir} tone="secondary" size={11}>
                  {dir}
                </Text>
              ))}
            </Stack>
          )}
        </Stack>
      </Section>
    </>
  );
}
