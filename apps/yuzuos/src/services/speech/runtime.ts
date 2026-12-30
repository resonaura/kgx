/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { modelFile, type RuntimeTensor, type VoiceRuntime } from '@kgx/desktop';
import type { InferenceSession, Tensor } from 'onnxruntime-node';

/** More of them leave too little for the rest of a small computer, and gain hardly anything. */
const THREADS = 2;

/** ONNX Runtime with the files of the voice in a folder. It is read when it is first asked for. */
export async function voiceRuntime(folder: string): Promise<VoiceRuntime> {
  const { InferenceSession: Session, Tensor: Made } = await import('onnxruntime-node');
  const own = new WeakMap<RuntimeTensor, Tensor>();
  const keep = (tensor: Tensor): RuntimeTensor => {
    const seen: RuntimeTensor = { data: tensor.data, dims: tensor.dims };
    own.set(seen, tensor);
    return seen;
  };
  const wrap = (session: InferenceSession) => ({
    run: async (feeds: Record<string, RuntimeTensor>) => {
      const given: Record<string, Tensor> = {};
      for (const [name, tensor] of Object.entries(feeds)) {
        const real = own.get(tensor);
        if (!real) throw new Error(`${name} is of another runtime.`);
        given[name] = real;
      }
      const made: Record<string, RuntimeTensor> = {};
      for (const [name, value] of Object.entries(await session.run(given)))
        if (value instanceof Made) made[name] = keep(value);
      return made;
    },
    release: () => session.release(),
  });
  return {
    floats: (data, dims) => keep(new Made('float32', data, dims)),
    whole: (data, dims) => keep(new Made('int64', data, dims)),
    open: async (part) =>
      wrap(
        await Session.create(join(folder, modelFile(part)), {
          intraOpNumThreads: THREADS,
          logSeverityLevel: 3,
        }),
      ),
  };
}

export const voiceReader =
  (folder: string) =>
  (path: string): Promise<Uint8Array> =>
    readFile(join(folder, path));
