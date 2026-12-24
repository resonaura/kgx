/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { parentPort } from 'node:worker_threads';
import { compositeSemanticPresentation, renderAllBaseLayers } from '../engine/enclosure.js';
import type { EngineReply, EngineRequest } from './thread.js';

const port = parentPort;
port?.on('message', (request: EngineRequest) => {
  let reply: EngineReply;
  try {
    reply =
      request.kind === 'base'
        ? {
            id: request.id,
            kind: 'base',
            layers: renderAllBaseLayers(request.rgba, request.width, request.height, {
              targetSize: request.targetSize,
              tileFraction: request.tileFraction,
            }),
          }
        : {
            id: request.id,
            kind: 'composite',
            rgba: compositeSemanticPresentation(
              request.rgba,
              request.width,
              request.height,
              request.options,
            ),
          };
  } catch (error) {
    reply = { id: request.id, kind: 'error', message: String(error) };
  }
  port.postMessage(reply);
});
