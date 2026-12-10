import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as ir from '@kazumigx/ir';
// Direct module imports: the package index also loads the RN host, which needs a device runtime.
import { NativeIrHostAdapter } from '../src/native-host.js';
import { NativeSceneGraphRenderer } from '../src/native-ir.js';
import { ReactNativeRenderer } from '../src/react-native.js';
import { capture, type NativeModules } from './corpus.js';

const FIXTURE = resolve(import.meta.dirname, 'fixtures/haus-native.json');
const HAUS_ROOT = process.env.KGX_CAPTURE_HAUS_ROOT;

async function load<T>(path: string): Promise<T> {
  return (await import(pathToFileURL(path).href)) as T;
}

describe('native compilers preservation (Haus 93580b8f)', () => {
  it.runIf(Boolean(HAUS_ROOT))('captures the Haus reference output', async () => {
    const src = resolve(HAUS_ROOT ?? '', 'packages/ui/src');
    const rn = await load<Pick<NativeModules, 'ReactNativeRenderer'>>(
      resolve(src, 'renderers/react-native.ts'),
    );
    const scene = await load<Pick<NativeModules, 'NativeSceneGraphRenderer'>>(
      resolve(src, 'renderers/native-ir.ts'),
    );
    const host = await load<Pick<NativeModules, 'NativeIrHostAdapter'>>(
      resolve(src, 'renderers/native-host.ts'),
    );
    const modules: NativeModules = {
      ir: await load<typeof ir>(resolve(src, 'ir/index.ts')),
      ReactNativeRenderer: rn.ReactNativeRenderer,
      NativeSceneGraphRenderer: scene.NativeSceneGraphRenderer,
      NativeIrHostAdapter: host.NativeIrHostAdapter,
    };
    writeFileSync(FIXTURE, `${JSON.stringify(capture(modules), null, 1)}\n`);
  });

  it('compiles React Native descriptors, native scene graphs, and host records exactly as Haus does', () => {
    expect(existsSync(FIXTURE)).toBe(true);
    const actual = capture({
      ir,
      ReactNativeRenderer,
      NativeSceneGraphRenderer,
      NativeIrHostAdapter,
    });
    expect(actual).toEqual(JSON.parse(readFileSync(FIXTURE, 'utf8')));
  });
});
