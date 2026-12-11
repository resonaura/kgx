/* SPDX-License-Identifier: Apache-2.0. */
import type { AppIdentity } from '../config/identity.js';
import { versionStrings, windowsVersion } from '../platform/windows.js';
import { ByteReader, ByteWriter } from './bytes.js';

/** A resource type or name: a number, or a string compared without case. */
export type ResourceKey = number | string;

/** One resource, as a `.res` file and a PE resource section both hold it. */
export interface Resource {
  readonly type: ResourceKey;
  readonly name: ResourceKey;
  readonly language: number;
  readonly data: Uint8Array;
}

/** Standard resource types. */
export const RT = { icon: 3, groupIcon: 14, version: 16, manifest: 24 } as const;
/** English (United States), the resource compiler's default language. */
export const LANG_EN_US = 0x409;

/** One node of a version resource: header, key, value and children, each 32-bit aligned. */
function versionNode(
  key: string,
  value: { readonly bytes: Uint8Array; readonly length: number; readonly text: boolean } | null,
  children: readonly Uint8Array[] = [],
): Uint8Array {
  const out = new ByteWriter();
  out
    .u16(0)
    .u16(value?.length ?? 0)
    .u16(value?.text === false ? 0 : 1);
  out.utf16(key).align(4);
  if (value) out.bytes(value.bytes);
  for (const child of children) out.align(4).bytes(child);
  out.setU16(0, out.length);
  return out.finish();
}

const textValue = (text: string) => ({
  bytes: new ByteWriter().utf16(text).finish(),
  length: text.length + 1,
  text: true,
});

/** The `VS_VERSIONINFO` block a VERSIONINFO statement compiles to, for an exe or a DLL. */
export function versionResource(identity: AppIdentity, fileName: string): Uint8Array {
  const [major, minor, patch, build] = windowsVersion(identity).parts;
  const isDll = /\.dll$/i.test(fileName);
  const fixed = new ByteWriter()
    .u32(0xfeef04bd) // signature
    .u32(0x00010000) // structure version 1.0
    .u32((major << 16) | minor)
    .u32((patch << 16) | build)
    .u32((major << 16) | minor)
    .u32((patch << 16) | build)
    .u32(0x3f) // flags mask
    .u32(0) // flags
    .u32(0x4) // VOS__WINDOWS32: every 32-bit Windows, 95 included
    .u32(isDll ? 0x2 : 0x1) // VFT_DLL or VFT_APP
    .u32(0) // subtype
    .u32(0) // date, high
    .u32(0) // date, low
    .finish();
  const strings = versionStrings(identity, fileName).map(([key, value]) =>
    versionNode(key, textValue(value)),
  );
  const translation = new ByteWriter().u16(LANG_EN_US).u16(1200).finish();
  return versionNode('VS_VERSION_INFO', { bytes: fixed, length: fixed.length, text: false }, [
    versionNode('StringFileInfo', null, [versionNode('040904B0', null, strings)]),
    versionNode('VarFileInfo', null, [
      versionNode('Translation', { bytes: translation, length: 4, text: false }),
    ]),
  ]);
}

/**
 * The resources an `.ico` file becomes: one `RT_ICON` per image, numbered from `firstImage`, and
 * the `RT_GROUP_ICON` directory that names them, with the fields of the file's own directory.
 */
export function iconResources(
  ico: Uint8Array,
  group: number,
  firstImage: number,
  language = LANG_EN_US,
): Resource[] {
  const read = new ByteReader(ico, 'The .ico file');
  if (read.u16(0) !== 0 || read.u16(2) !== 1) throw new Error('Not an ICO file.');
  const count = read.u16(4);
  const directory = new ByteWriter().u16(0).u16(1).u16(count);
  const images: Resource[] = [];
  for (let i = 0; i < count; i += 1) {
    const at = 6 + i * 16;
    const size = read.u32(at + 8);
    const id = firstImage + i;
    directory.bytes(read.slice(at, 8)).u32(size).u16(id);
    images.push({ type: RT.icon, name: id, language, data: read.slice(read.u32(at + 12), size) });
  }
  return [...images, { type: RT.groupIcon, name: group, language, data: directory.finish() }];
}

export interface WindowsResourceOptions {
  /** The file the resources go into, `notes.exe` or `icons.dll`. */
  readonly fileName: string;
  /** `.ico` files in order: group 1 is the app's, which Explorer shows; 2 on are for shell use. */
  readonly icons: readonly Uint8Array[];
  /** An application manifest (RT_MANIFEST 1), for an executable. */
  readonly manifest?: string;
}

/**
 * Every resource an app's Windows file carries, in the order the resource compiler writes the
 * matching script (`resourceScript`): icons, version, manifest. A registration names group `n`
 * as `file,-n`.
 */
export function windowsResources(identity: AppIdentity, options: WindowsResourceOptions) {
  const out: Resource[] = [];
  let image = 1;
  options.icons.forEach((ico, i) => {
    const resources = iconResources(ico, i + 1, image);
    image += resources.length - 1;
    out.push(...resources);
  });
  out.push({
    type: RT.version,
    name: 1,
    language: LANG_EN_US,
    data: versionResource(identity, options.fileName),
  });
  if (options.manifest !== undefined) {
    out.push({
      type: RT.manifest,
      name: 1,
      language: LANG_EN_US,
      data: new TextEncoder().encode(options.manifest),
    });
  }
  return out;
}
