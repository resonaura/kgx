/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Badge, Box, Button, KgxIcon, Modal, Picker, Row, Section, Stack, Text } from '@kgx/ui';
import { categoryOfService } from '../../privacy/types.js';
import { ActionPill } from './action-pill.js';
import { CompositedAppIcon } from './composited-icon.js';
import { ReviewsSection, ScreenshotCarousel } from './detail-reviews.js';
import type {
  CuratedRecipe,
  InstallProgressEvent,
  NixSnippet,
  PackageSource,
  RatingSummary,
  StoreApp,
  StoreDistroInfo,
  StoreReview,
} from './types.js';

export interface AppDetailViewProps {
  readonly app: StoreApp;
  readonly distro: StoreDistroInfo | null;
  readonly recipe?: CuratedRecipe;
  readonly progress?: InstallProgressEvent;
  readonly reviews: readonly StoreReview[];
  readonly ratingSummary?: RatingSummary;
  readonly busyExe: boolean;
  readonly onBack: () => void;
  readonly onInstall: (source: PackageSource) => void;
  readonly onUpdate: (source: PackageSource) => void;
  readonly onRemove: (source: PackageSource) => void;
  readonly onOpen: () => void;
  readonly onCancel: () => void;
  readonly onLaunchRecipeMode: (recipeId: string, modeId: string) => void;
  readonly onRequestNixSnippet: () => Promise<NixSnippet>;
  readonly onCopy?: (text: string) => void;
  readonly onOpenPrivacySettings?: () => void;
  readonly onSubmitReview: (input: {
    readonly author: string;
    readonly rating: number;
    readonly summary: string;
    readonly description: string;
  }) => Promise<void>;
}

const SOURCE_LABELS: Readonly<Record<PackageSource, string>> = {
  auto: 'Auto (Recommended)',
  flatpak: 'Flatpak (Per-User)',
  native: 'Native Distro Repo',
  'yuzu-repo': 'YuzuOS Signed Repo',
  appimage: 'AppImage',
  recipe: 'Curated Recipe',
  'windows-compat': 'Windows Compatibility (Wine/Proton)',
};

function formatBytes(bytes: number): string {
  if (bytes <= 0) return 'Streamed';
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
  return `${Math.max(1, Math.round(bytes / 1_000_000))} MB`;
}

export function AppDetailView({
  app,
  distro,
  recipe,
  progress,
  reviews,
  ratingSummary,
  busyExe,
  onBack,
  onInstall,
  onUpdate,
  onRemove,
  onOpen,
  onCancel,
  onLaunchRecipeMode,
  onRequestNixSnippet,
  onCopy,
  onOpenPrivacySettings,
  onSubmitReview,
}: AppDetailViewProps): React.ReactElement {
  const [source, setSource] = React.useState<PackageSource>(app.availableSources[0] ?? 'auto');
  const [selectedMode, setSelectedMode] = React.useState<string>(
    recipe?.modes.find((m) => m.recommended)?.id ?? recipe?.modes[0]?.id ?? '',
  );
  const [nixModal, setNixModal] = React.useState<NixSnippet | null>(null);
  const [copiedNote, setCopiedNote] = React.useState<string | null>(null);

  React.useEffect(() => {
    setSource(app.availableSources[0] ?? 'auto');
    setSelectedMode(recipe?.modes.find((m) => m.recommended)?.id ?? recipe?.modes[0]?.id ?? '');
  }, [app.id, app.availableSources, recipe]);

  const openNixSnippet = (): void => {
    void onRequestNixSnippet().then(setNixModal);
  };

  const copyText = (text: string, label: string): void => {
    onCopy?.(text);
    setCopiedNote(`Copied ${label} to clipboard.`);
    setTimeout(() => setCopiedNote(null), 2500);
  };

  const activeRecipeMode = recipe?.modes.find((m) => m.id === selectedMode) ?? recipe?.modes[0];

  return (
    <Stack gapPx={18} style={{ layout: { width: pct(100) } }}>
      <Row justify="between" align="center">
        <Button
          size="sm"
          variant="ghost"
          icon={<KgxIcon name="chevron-left" size={15} />}
          onClick={onBack}
        >
          Back
        </Button>
        <Row gapPx={8}>
          {(distro?.family === 'nixos' || app.nixAttr || app.flatpakId) && (
            <Button
              size="sm"
              variant="secondary"
              icon={<KgxIcon name="copy" size={13} />}
              onClick={openNixSnippet}
            >
              NixOS Snippet
            </Button>
          )}
          {app.installed && (
            <Button
              size="sm"
              variant="secondary"
              icon={<KgxIcon name="trash" size={13} />}
              onClick={() => onRemove(app.source)}
            >
              Remove
            </Button>
          )}
        </Row>
      </Row>

      <Row gapPx={18} align="center" wrap>
        <CompositedAppIcon app={app} size={96} />
        <Stack gapPx={5} style={{ layout: { flexGrow: 1, minWidth: px(240) } }}>
          <Row align="center" gapPx={8} wrap>
            <Text size={22} weight={700}>
              {app.name}
            </Text>
            {app.verified && (
              <Badge size="sm" variant="soft">
                Verified Publisher
              </Badge>
            )}
          </Row>
          <Text size={13} tone="secondary">
            {app.subtitle}
          </Text>
          <Row align="center" gapPx={10} wrap style={{ layout: { margin: insets(4, 0, 0, 0) } }}>
            <ActionPill
              size="md"
              app={app}
              progress={progress}
              onGet={() => {
                if (recipe && activeRecipeMode && activeRecipeMode.requiresLocalInstaller) {
                  onLaunchRecipeMode(recipe.id, activeRecipeMode.id);
                } else {
                  onInstall(source);
                }
              }}
              onUpdate={() => onUpdate(source)}
              onOpen={onOpen}
              onCancel={onCancel}
            />
            <Picker<PackageSource>
              label="Source"
              selection={source}
              options={app.availableSources.map((s) => ({ value: s, label: SOURCE_LABELS[s] }))}
              onSelectionChange={setSource}
            />
          </Row>
          {progress && !progress.done && (
            <Text size={11} tone="secondary">
              {progress.message}
            </Text>
          )}
        </Stack>
      </Row>

      <Row gapPx={10} wrap>
        {[
          { label: 'COMPATIBILITY', value: app.compatibilityLabel },
          { label: 'VERSION', value: app.version },
          { label: 'SIZE', value: formatBytes(app.sizeBytes) },
          { label: 'PUBLISHER', value: app.publisher },
          { label: 'LICENSE', value: app.license },
        ].map((meta) => (
          <Box
            key={meta.label}
            style={{
              layout: { padding: insets(8, 12), minWidth: px(120), flexGrow: 1 },
              corners: corners(10, 'superellipse'),
              material: new SolidMaterial(colorToken('surfaceElevated')),
              border: { width: 1, style: 'solid', color: colorToken('border') },
            }}
          >
            <Stack gapPx={2}>
              <Text size={10} weight={700} tone="secondary">
                {meta.label}
              </Text>
              <Text size={12} weight={600} style={{ typography: { truncate: true } }}>
                {meta.value}
              </Text>
            </Stack>
          </Box>
        ))}
      </Row>

      {recipe && (
        <Section header="Curated Compatibility Recipe Modes" footer={recipe.notes}>
          <Stack gapPx={8}>
            <Picker<string>
              label="Execution Mode"
              selection={selectedMode}
              options={recipe.modes.map((m) => ({ value: m.id, label: m.label }))}
              onSelectionChange={setSelectedMode}
            />
            {activeRecipeMode && (
              <Stack gapPx={6}>
                <Text size={12} tone="secondary">
                  {activeRecipeMode.subtitle}
                </Text>
                <Row gapPx={6} wrap>
                  <Badge size="sm" variant="soft">
                    Runtime: {activeRecipeMode.runtime}
                  </Badge>
                  {activeRecipeMode.verbs.map((v) => (
                    <Badge key={v} size="sm" variant="soft">
                      {v}
                    </Badge>
                  ))}
                </Row>
                <Row gapPx={8}>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busyExe}
                    icon={<KgxIcon name="play" size={13} />}
                    onClick={() => onLaunchRecipeMode(recipe.id, activeRecipeMode.id)}
                  >
                    {activeRecipeMode.requiresLocalInstaller
                      ? 'Select Local Installer (.exe / Folder) & Run'
                      : 'Launch Curated Recipe'}
                  </Button>
                </Row>
              </Stack>
            )}
          </Stack>
        </Section>
      )}

      <ScreenshotCarousel screenshots={app.screenshots} />

      <Section header="About">
        <Stack gapPx={8}>
          <Text size={13}>{app.description}</Text>
          {app.bundlePath && (
            <Text size={11} tone="secondary">
              Unified Bundle Path: {app.bundlePath}
            </Text>
          )}
        </Stack>
      </Section>

      <Section
        header="App Privacy & TCC Sandbox Permissions"
        footer="YuzuOS enforces zero-trust first-use prompting through yuzu-tccd for every app."
      >
        <Row justify="between" align="center" gapPx={10} wrap>
          <Row gapPx={6} wrap>
            {app.permissions.length === 0 ? (
              <Badge size="sm" variant="soft">
                Fully Sandboxed · No Special Permissions
              </Badge>
            ) : (
              app.permissions.map((perm) => {
                const cat = categoryOfService(perm);
                return (
                  <Badge key={perm} size="sm" variant="soft">
                    {cat.title}
                  </Badge>
                );
              })
            )}
          </Row>
          {onOpenPrivacySettings && (
            <Button size="sm" variant="secondary" onClick={onOpenPrivacySettings}>
              Manage in Privacy & Security
            </Button>
          )}
        </Row>
      </Section>

      {app.releases.length > 0 && (
        <Section header="What’s New & Version History">
          <Stack gapPx={8}>
            {app.releases.map((rel) => (
              <Stack key={rel.version} gapPx={2}>
                <Row justify="between" align="center">
                  <Text size={13} weight={600}>
                    Version {rel.version}
                  </Text>
                  <Text size={11} tone="secondary">
                    {rel.date}
                  </Text>
                </Row>
                <Text size={12} tone="secondary">
                  {rel.notes}
                </Text>
              </Stack>
            ))}
          </Stack>
        </Section>
      )}

      <ReviewsSection
        appName={app.name}
        fallbackRating={app.rating}
        fallbackCount={app.reviewCount}
        reviews={reviews}
        summary={ratingSummary}
        onSubmit={onSubmitReview}
      />

      <Modal
        open={nixModal !== null}
        title="Declarative NixOS Snippet (Zero Config Mutation)"
        onOpenChange={(open) => {
          if (!open) setNixModal(null);
        }}
        footer={
          <Button variant="primary" size="sm" onClick={() => setNixModal(null)}>
            Done
          </Button>
        }
      >
        {nixModal && (
          <Stack gapPx={12}>
            <Text size={12} tone="secondary">
              YuzuOS never edits /etc/nixos/configuration.nix or flakes automatically. Copy either
              declarative snippet below:
            </Text>
            <Stack gapPx={4}>
              <Row justify="between" align="center">
                <Text size={12} weight={600}>
                  nix-flatpak (Recommended)
                </Text>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => copyText(nixModal.flatpakSnippet, 'nix-flatpak snippet')}
                >
                  Copy
                </Button>
              </Row>
              <Box
                style={{
                  layout: { padding: insets(10) },
                  corners: corners(8),
                  material: new SolidMaterial(colorToken('surfaceElevated')),
                }}
              >
                <Text size={11} style={{ typography: { fontFamily: 'mono' } }}>
                  {nixModal.flatpakSnippet}
                </Text>
              </Box>
            </Stack>
            <Stack gapPx={4}>
              <Row justify="between" align="center">
                <Text size={12} weight={600}>
                  configuration.nix
                </Text>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    copyText(nixModal.configurationNixSnippet, 'configuration.nix snippet')
                  }
                >
                  Copy
                </Button>
              </Row>
              <Box
                style={{
                  layout: { padding: insets(10) },
                  corners: corners(8),
                  material: new SolidMaterial(colorToken('surfaceElevated')),
                }}
              >
                <Text size={11} style={{ typography: { fontFamily: 'mono' } }}>
                  {nixModal.configurationNixSnippet}
                </Text>
              </Box>
            </Stack>
            {copiedNote && (
              <Text size={11} tone="secondary">
                {copiedNote}
              </Text>
            )}
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
