/* SPDX-License-Identifier: Apache-2.0. */
export {
  PROTOCOL_VERSION,
  ProtocolError,
  type ErrorCode,
  type HostMessage,
  type PatchOp,
  type Props,
  type RuntimeMessage,
  type Value,
  type WireElement,
  type WireNode,
  type WireText,
} from './protocol.js';
export { Runtime, type RuntimeOptions, type Surface, type SurfaceFactory } from './runtime.js';
export { serviceAccess, type ServiceAccess, type ServiceEntry } from './services.js';
export { hostMessage, isValue } from './validate.js';
export { toValue, toValues } from './values.js';
export { decodeMessagePack, encodeMessagePack } from './codec/msgpack.js';
export { decodeJson, encodeJson } from './codec/json.js';

export {
  DEFAULT_MAX_FRAME_BYTES,
  FrameError,
  FrameDecoder,
  encodeFrame,
  type FrameErrorCode,
} from './codec/frame.js';

export { FrameSession } from './session.js';
