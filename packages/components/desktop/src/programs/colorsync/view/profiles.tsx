/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  Box,
  Button,
  formatFileSize,
  KgxIcon,
  Pressable,
  ScrollView,
  SegmentedControl,
  Select,
  Text,
  useUiLanguage,
} from '@kgx/ui';
import { PROFILE_PLACES, type ProfileEntry } from '../../../core/icc/port.js';
import type { Profile } from '../../../core/icc/profile.js';
import { useTranslation } from '../../../locale/i18n.js';
import { formatMoment, useSystemTimeLocale } from '../../../locale/system.js';
import { hullOf, volumeOf, type Hull, type Plot } from '../model/gamut.js';
import { CLASS_NAMES, PLACE_NAMES, TAG_NAMES } from '../names.js';
import type { ColorSession } from '../session.js';
import {
  Branch,
  Fact,
  Leaf,
  LINE,
  Note,
  PILE,
  Side,
  useColors,
  useLook,
  useProfile,
} from './parts.js';
import { GamutPlot } from './plot.js';
import { TagView } from './tag.js';

/** The profiles in the order in which they stand in the tree, without those of shut parts. */
export function inOrder(session: ColorSession): readonly ProfileEntry[] {
  const { shut } = session.view.state();
  const { profiles } = session.port.state();
  return PROFILE_PLACES.filter((place) => !shut.includes(place)).flatMap((place) =>
    profiles.filter((one) => one.place === place),
  );
}

function Tree({
  session,
  width,
}: {
  readonly session: ColorSession;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const { shut } = useLook(session);
  const { profiles } = useColors(session);
  const { shown } = session;
  const removable = shown && !shown.locked;
  return (
    <Side
      width={width}
      label={t('Profiles')}
      foot={
        <>
          {session.host.choose && (
            <Button
              size="sm"
              aria-label={t('Add Profile…')}
              onClick={() => session.attempt(() => session.add())}
            >
              <KgxIcon name="plus" size={14} />
            </Button>
          )}
          <Button
            size="sm"
            aria-label={t('Remove Profile')}
            disabled={!removable}
            onClick={() => shown && session.attempt(() => session.remove(shown))}
          >
            <KgxIcon name="minus" size={14} />
          </Button>
        </>
      }
    >
      {PROFILE_PLACES.map((place) => {
        const own = profiles.filter((one) => one.place === place);
        const open = !shut.includes(place);
        if (own.length === 0) return null;
        return (
          <Branch
            key={place}
            label={t(PLACE_NAMES[place])}
            open={open}
            toggle={() =>
              session.set({ shut: open ? [...shut, place] : shut.filter((one) => one !== place) })
            }
          >
            {own.map(({ id, name }) => (
              <Leaf key={id} label={name} on={id === shown?.id} select={() => session.select(id)} />
            ))}
          </Branch>
        );
      })}
    </Side>
  );
}

const hulls = new WeakMap<Profile, Hull | null>();
/** A body is counted once for each profile. */
function hullFor(profile: Profile | null): Hull | null {
  if (!profile) return null;
  const had = hulls.get(profile);
  if (had !== undefined) return had;
  const hull = hullOf(profile);
  hulls.set(profile, hull);
  return hull;
}

const [NONE, HELD, HOLD, RELEASE] = ['none', 'held', 'hold', 'release'] as const;

function Tags({
  session,
  profile,
}: {
  readonly session: ColorSession;
  readonly profile: Profile;
}): React.ReactElement {
  const t = useTranslation();
  const { tag } = useLook(session);
  const language = useUiLanguage();
  return (
    <Box
      role="group"
      ariaLabel={t('Tags')}
      style={{
        layout: { ...PILE, width: pct(100), flexShrink: 0, padding: insets(6), gap: px(1) },
        corners: corners(12, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('textPrimary', 0.04)),
      }}
    >
      {profile.tags.map((one, at) => {
        const on = one.name === tag;
        const known = TAG_NAMES[one.name];
        return (
          // Two tags of one name are a mistake that First Aid tells of.
          <Box key={`${at} ${one.name}`} style={{ layout: { ...PILE, width: pct(100) } }}>
            <Pressable
              ariaLabel={one.name}
              ariaExpanded={on}
              onActivate={() => session.set({ tag: on ? null : one.name })}
              style={{
                layout: {
                  ...LINE,
                  gap: px(10),
                  width: pct(100),
                  height: px(26),
                  padding: insets(0, 8),
                },
                corners: corners(7, 'round'),
                material: new SolidMaterial(
                  on ? colorToken('selectionHighlight') : transparentColor,
                ),
              }}
            >
              <Text
                size={12}
                weight={600}
                style={{
                  layout: { width: px(44), flexShrink: 0 },
                  typography: { fontFamily: 'mono', align: 'left' },
                }}
              >
                {one.name}
              </Text>
              <Text
                size={12}
                tone="secondary"
                style={{
                  layout: { flexGrow: 1, width: px(0) },
                  typography: { truncate: true, align: 'left' },
                }}
              >
                {known ? t(known) : one.type}
              </Text>
              <Text size={11.5} tone="muted" style={{ typography: { tabularNums: true } }}>
                {formatFileSize(one.size, language)}
              </Text>
            </Pressable>
            {on && (
              <Box
                style={{ layout: { ...PILE, width: pct(100), padding: insets(10, 10, 12, 10) } }}
              >
                <TagView value={profile.tag(one.name)} />
              </Box>
            )}
          </Box>
        );
      })}
    </Box>
  );
}

function Inspector({
  session,
  entry,
  width,
  height,
}: {
  readonly session: ColorSession;
  readonly entry: ProfileEntry;
  readonly width: number;
  readonly height: number;
}): React.ReactElement {
  const t = useTranslation();
  const locale = useSystemTimeLocale();
  const language = useUiLanguage();
  const { plot, held } = useLook(session);
  const { profile, trouble } = useProfile(session, entry.id);
  const other = session.entry(held);
  const { profile: heldProfile } = useProfile(session, other?.id);
  const hull = hullFor(profile);
  const ghost = other && other.id !== entry.id ? hullFor(heldProfile) : null;
  if (trouble) return <Note said={trouble} />;
  if (!profile)
    return <Box style={{ layout: { flexGrow: 1, width: px(0) } }} ariaLabel={t('Loading…')} />;
  const { header } = profile;
  const kind = CLASS_NAMES[header.class];
  const body = width - 36;
  const volume = hull && hull.faces.length > 0 ? Math.round(volumeOf(hull)) : null;
  const count = new Intl.NumberFormat(language.locale);
  return (
    <ScrollView
      style={{ layout: { width: px(width), height: pct(100), padding: insets(4, 18, 20, 18) } }}
    >
      <Box style={{ layout: { ...PILE, gap: px(12), width: pct(100) } }}>
        <Text size={17} weight={700}>
          {entry.name}
        </Text>
        <Box
          style={{
            layout: { ...LINE, gap: px(8), width: pct(100), justifyContent: 'between' },
          }}
        >
          <SegmentedControl<Plot>
            aria-label={t('Plot')}
            size="sm"
            value={plot}
            items={[
              { value: 'lab', label: 'L*a*b*' },
              { value: 'xyy', label: 'Yxy' },
            ]}
            onChange={(next) => session.set({ plot: next })}
          />
          <Select<string>
            size="sm"
            aria-label={t('Comparison')}
            value={other ? HELD : NONE}
            items={[
              ...(other
                ? [{ value: HELD, label: t('Compared with {name}', { name: other.name }) }]
                : [{ value: NONE, label: t('No Comparison') }]),
              { value: HOLD, label: t('Hold for Comparison'), disabled: !hull },
              ...(other ? [{ value: RELEASE, label: t('Clear Comparison') }] : []),
            ]}
            onChange={(next) => {
              if (next === HOLD) session.set({ held: entry.id });
              else if (next === RELEASE) session.set({ held: null });
            }}
          />
        </Box>
        <GamutPlot
          hull={hull}
          ghost={ghost}
          plot={plot}
          width={body}
          height={Math.max(190, Math.min(body * 0.8, height * 0.56))}
          label={t('Colors of {name}', { name: entry.name })}
        />
        <Box style={{ layout: { ...PILE, gap: px(4), width: pct(100) } }}>
          {entry.path !== undefined && <Fact name={t('Path')}>{entry.path}</Fact>}
          <Fact name={t('Class')}>{kind ? t(kind) : header.class}</Fact>
          <Fact name={t('Space')}>{`${header.space} → ${header.pcs}`}</Fact>
          <Fact name={t('Version')}>{header.version}</Fact>
          {header.made && (
            <Fact name={t('Created')}>
              {formatMoment(locale, header.made.getTime(), {
                dateStyle: 'long',
                timeStyle: 'short',
              })}
            </Fact>
          )}
          {volume !== null && <Fact name={t('Gamut Volume')}>{`${count.format(volume)} ΔE³`}</Fact>}
          {(profile.text('cprt') ?? '') !== '' && (
            <Fact name={t('Copyright')}>{profile.text('cprt') ?? ''}</Fact>
          )}
        </Box>
        <Tags session={session} profile={profile} />
      </Box>
    </ScrollView>
  );
}

export function Profiles({
  session,
  width,
  height,
}: {
  readonly session: ColorSession;
  readonly width: number;
  readonly height: number;
}): React.ReactElement {
  useLook(session);
  useColors(session);
  const { shown } = session;
  const side = Math.min(230, Math.round(width * 0.36));
  return (
    <Box
      style={{ layout: { display: 'flex', direction: 'row', width: pct(100), height: pct(100) } }}
    >
      <Tree session={session} width={side} />
      {shown && (
        <Inspector
          key={shown.id}
          session={session}
          entry={shown}
          width={width - side}
          height={height}
        />
      )}
    </Box>
  );
}
