/* SPDX-License-Identifier: Apache-2.0 */

import type {
  AirPlayEndpoint,
  CastEndpoint,
  Protocol,
  Purpose,
  ServiceRecord,
} from './discovery.js';

export type DisplayUse = 'mirror' | 'extend';
export type Optimize = 'builtin' | 'receiver';
export interface MediaItem {
  url: string;
  title: string;
  duration?: number;
  kind?: 'audio' | 'video' | 'photo';
}
export interface Connection {
  id: string;
  purpose: Purpose;
  protocol: Protocol;
  mode?: DisplayUse;
  optimize?: Optimize;
  media?: MediaItem;
}
export type TransportControl =
  { action: 'seek' | 'volume'; value: number } | { action: 'play' | 'pause' };
export interface CastStream {
  stop(): void;
  control(command: TransportControl): Promise<void>;
}
export interface StreamEvents {
  disconnected(): void;
  requestPin(): Promise<string | undefined>;
  status(update: { playing?: boolean; position?: number; volume?: number }): void;
}
/**
 * `refused`: the receiver lets only its own person in, and no code helps. `guarded`: this computer
 * does not let its sender keep time with the receiver.
 */
export type ConnectResult = CastStream | 'pin' | 'wrong' | 'refused' | 'guarded' | 'unavailable';
export interface CastTransportProvider<
  E extends AirPlayEndpoint | CastEndpoint = AirPlayEndpoint | CastEndpoint,
> {
  connect(
    endpoint: E,
    session: Connection,
    events: StreamEvents,
    signal: AbortSignal,
    pin?: string,
  ): Promise<ConnectResult>;
}
export type AirPlayProvider = CastTransportProvider<AirPlayEndpoint>;
export type ChromecastProvider = CastTransportProvider<CastEndpoint>;
export type Backend = 'demo' | 'companion' | 'linux';
export type ReceiverPolicy = 'current_user' | 'same_network' | 'everyone';
export interface ReceiverState {
  airplayEnabled: boolean;
  allowFor: ReceiverPolicy;
  requirePassword: boolean;
  password: string;
  castEnabled: boolean;
  backends: string[];
  activeBackend?: string;
}
export const initialReceiver: ReceiverState = {
  airplayEnabled: false,
  allowFor: 'current_user',
  requirePassword: false,
  password: '',
  castEnabled: false,
  backends: [],
};
export interface Discovery {
  records: ServiceRecord[];
  source: Backend;
  scanning: boolean;
  missing?: string[];
  receiverBackends?: string[];
}
export interface CastAdapter {
  airplay: AirPlayProvider;
  cast: ChromecastProvider;
  watch(emit: (discovery: Discovery) => void): () => void;
  demoNetwork?(on: boolean): void;
  toggleExtraDemo?(on: boolean): void;
  applyReceiver?(state: ReceiverState): Promise<string | undefined> | string | undefined;
}
export function validMedia(m: MediaItem) {
  try {
    const url = new URL(m.url);
    return (
      ['https:', 'http:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      m.url.length <= 4096 &&
      typeof m.title === 'string' &&
      (!m.duration || (Number.isFinite(m.duration) && m.duration > 0))
    );
  } catch {
    return false;
  }
}
