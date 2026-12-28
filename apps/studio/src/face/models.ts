/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export type Output = Record<string, { data: Float32Array }>;
interface Session {
  inputNames: string[];
  release(): Promise<void>;
  run(inputs: Record<string, unknown>): Promise<Output>;
}
interface Runtime {
  env: { wasm: { numThreads: number; wasmPaths: string }; logLevel: string };
  InferenceSession: {
    create: (
      data: Uint8Array,
      options: { executionProviders: string[]; logSeverityLevel: number },
    ) => Promise<Session>;
  };
  Tensor: new (type: string, data: Float32Array, dims: number[]) => unknown;
}
const digests = {
  yunet: '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4',
  mesh: '7d6e82dee82a1dca5fbddb282b3cc74571833a530de317fc22ae325c3358beeb',
  sface: '0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79',
  pad: 'd7b3cd9ba8a7ceb13baa8c4720902e27ca3112eff52f926c08804af6b6eecc7b',
};
export async function openModels(root: string, download: typeof fetch = fetch) {
  const path = root + 'ort.wasm.bundle.min.mjs';
  const ort: Runtime = await import(/* @vite-ignore */ path);
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = root;
  ort.env.logLevel = 'error';
  const load = async (name: keyof typeof digests) => {
    const response = await download(root + name + '.onnx', {
      mode: 'same-origin',
      redirect: 'error',
    });
    if (!response.ok) throw new Error('Model missing');
    const data = await response.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', data);
    if (
      Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('') !==
      digests[name]
    )
      throw new Error('Invalid model');
    return ort.InferenceSession.create(new Uint8Array(data), {
      executionProviders: ['wasm'],
      logSeverityLevel: 3,
    });
  };
  const run = (s: Session, data: Float32Array, shape: number[]) =>
    s.run({ [s.inputNames[0]]: new ort.Tensor('float32', data, shape) });
  const yunet = await load('yunet'),
    mesh = await load('mesh'),
    pad = await load('pad'),
    sface = await load('sface');
  return { run, yunet, mesh, pad, sface };
}
