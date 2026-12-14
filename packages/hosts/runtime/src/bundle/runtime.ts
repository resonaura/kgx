/* SPDX-License-Identifier: Apache-2.0. */
import type { ElementType } from 'react';
import { configurePlatform, hostCapabilities, registerCapabilities, type AppHost } from '@kgx/app';
import { installCanvasBackend, type CanvasBackend } from '@kgx/renderer-canvas/portable';
import { installImageSampler, type ImageSampler } from '@kgx/renderer-native/portable';
import { Runtime } from '../runtime.js';
import { FrameSession } from '../session.js';
import { serviceAccess, type ServiceEntry } from '../services.js';
import type { RuntimeMessage } from '../protocol.js';
import { nativeSurfaces, type NativeSurfaceFactory, type ProviderOptions } from './surface.js';

export interface BundleMetadata {
  readonly version: string;
  readonly catalogue: string;
  readonly components: readonly string[];
  readonly services: readonly ServiceEntry[];
}

export interface BundlePorts {
  readonly appHost: AppHost;
  readonly canvas: CanvasBackend;
  readonly imageSampler: ImageSampler;
  readonly surfaces: NativeSurfaceFactory;
  readonly send: (message: RuntimeMessage) => void;
  readonly provider?: ProviderOptions;
  /** Opt in only when the injected surface factory implements live windows. */
  readonly windows?: boolean;
}

export interface BundleSessionPorts extends Omit<BundlePorts, 'send'> {
  readonly send: (frame: Uint8Array) => void;
  readonly maxFrameBytes?: number;
}

export interface BundleApi {
  readonly metadata: BundleMetadata;
  createRuntime(ports: BundlePorts): Runtime;
  createSession(ports: BundleSessionPorts): FrameSession;
}

export function catalogueBundle(
  metadata: BundleMetadata,
  components: Readonly<Record<string, ElementType>>,
): BundleApi {
  for (const name of metadata.components) {
    const component = components[name];
    if (
      typeof component !== 'function' &&
      !(typeof component === 'object' && component !== null && '$$typeof' in component)
    )
      throw new Error(`Catalogue component ${name} is missing from the bundle`);
  }
  const createRuntime = (ports: BundlePorts): Runtime => {
    installCanvasBackend(ports.canvas);
    installImageSampler(ports.imageSampler);
    configurePlatform(ports.appHost.platform);
    registerCapabilities(hostCapabilities(ports.appHost));
    return new Runtime({
      components,
      surfaces: nativeSurfaces(ports.surfaces, ports.provider),
      services: serviceAccess(ports.appHost, metadata.services),
      send: ports.send,
      version: metadata.version,
      catalogue: metadata.catalogue,
      windows: ports.windows === true,
    });
  };
  return Object.freeze({
    metadata,
    createRuntime,
    createSession(ports: BundleSessionPorts) {
      return new FrameSession(
        (send) => createRuntime({ ...ports, send }),
        ports.send,
        ports.maxFrameBytes,
      );
    },
  });
}
