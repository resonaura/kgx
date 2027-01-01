/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import {
  AIRPLAY1_LATENCY_MS,
  AIRPLAY2_LATENCY_MS,
  CAST_AUDIO_LATENCY_MS,
  CAST_HLS_LATENCY_MS,
  resolveAirPlayLatencyMs,
  resolveBluetoothLatencyMs,
  resolveCastLatencyMs,
  resolveSinkLatency,
  WIRED_LATENCY_MS,
} from '@kgx/desktop';
import { openSound, soundOf } from '../../src/services/sound.js';
import { SHARED_SINK, SHARED_SINK_BUS } from '../../src/services/cast/speaker.js';

describe('automatic wireless latency compensation', () => {
  it('resolves codec-specific Bluetooth, AirPlay, Cast, and wired baseline latencies without calibration', () => {
    expect(resolveBluetoothLatencyMs({ codec: 'lc3' })).toEqual({
      ms: 35,
      transport: 'bluetooth',
      source: 'profile',
      codec: 'lc3',
    });
    expect(resolveBluetoothLatencyMs({ codec: 'aptx_ll' }).ms).toBe(40);
    expect(resolveBluetoothLatencyMs({ codec: 'msbc' }).ms).toBe(55);
    expect(resolveBluetoothLatencyMs({ profile: 'headset-head-unit-cvsd' }).ms).toBe(55);
    expect(resolveBluetoothLatencyMs({ codec: 'opus_05' }).ms).toBe(60);
    expect(resolveBluetoothLatencyMs({ codec: 'aptx' }).ms).toBe(120);
    expect(resolveBluetoothLatencyMs({ codec: 'aptx_hd' }).ms).toBe(150);
    expect(resolveBluetoothLatencyMs({ codec: 'sbc_xq' }).ms).toBe(155);
    expect(resolveBluetoothLatencyMs({ codec: 'sbc' }).ms).toBe(170);
    expect(resolveBluetoothLatencyMs({ codec: 'aac' }).ms).toBe(190);
    expect(resolveBluetoothLatencyMs({ codec: 'ldac' }).ms).toBe(220);
    expect(resolveBluetoothLatencyMs({ codec: 'aac', reportedMs: 142 })).toEqual({
      ms: 142,
      transport: 'bluetooth',
      source: 'reported',
      codec: 'aac',
    });
    expect(resolveAirPlayLatencyMs({ airplay2: true, buffered: true }).ms).toBe(
      AIRPLAY2_LATENCY_MS,
    );
    expect(resolveAirPlayLatencyMs({ airplay2: false, buffered: false }).ms).toBe(
      AIRPLAY1_LATENCY_MS,
    );
    expect(resolveAirPlayLatencyMs(undefined, { sessionLatencyMs: 300 })).toEqual({
      ms: 300,
      transport: 'airplay',
      source: 'reported',
    });
    expect(resolveCastLatencyMs({ purpose: 'audio' }).ms).toBe(CAST_AUDIO_LATENCY_MS);
    expect(resolveCastLatencyMs({ purpose: 'audio', hls: true }).ms).toBe(CAST_HLS_LATENCY_MS);
    expect(resolveSinkLatency({ id: 'alsa_output.pci.analog', name: 'Speakers' }).ms).toBe(
      WIRED_LATENCY_MS,
    );
  });

  it('hides internal cast bus sinks and populates latency metadata in soundOf', () => {
    const sinksJson = JSON.stringify([
      {
        name: 'alsa_output.pci.analog',
        description: 'Built-in Speakers',
        mute: false,
        volume: { 'front-left': { value_percent: '60%' } },
        properties: { 'object.id': '77' },
      },
      { name: SHARED_SINK, description: 'AirPlay', mute: false, volume: {} },
      { name: SHARED_SINK_BUS, description: 'AirPlayBus', mute: false, volume: {} },
      {
        name: 'yuzu_0123456789abcdef0123456789abcdef_bus',
        description: 'GoogleCastBus',
        mute: false,
        volume: {},
      },
      {
        name: 'raop_sink.HomePod.local.192.168.1.20.7000',
        description: 'Studio HomePod',
        mute: false,
        volume: {},
        properties: { 'object.id': '52', 'sess.latency.msec': '250' },
      },
      {
        name: 'bluez_output.AA_BB_CC_DD_EE_FF.1',
        description: 'AirPods Pro',
        active_port: 'headset-output',
        mute: false,
        volume: {},
        properties: {
          'object.id': '88',
          'device.name': 'bluez_card.AA_BB_CC_DD_EE_FF',
          'api.bluez5.codec': 'aac',
        },
      },
    ]);
    const parsed = soundOf(sinksJson, 'alsa_output.pci.analog');
    expect(parsed.outputs).toEqual([
      {
        id: 'alsa_output.pci.analog',
        name: 'Built-in Speakers',
        selected: true,
        latencyMs: 5,
        transport: 'wired',
        latencySource: 'profile',
      },
      {
        id: 'raop_sink.HomePod.local.192.168.1.20.7000',
        name: 'Studio HomePod',
        selected: false,
        latencyMs: 250,
        transport: 'airplay',
        latencySource: 'reported',
      },
      {
        id: 'bluez_output.AA_BB_CC_DD_EE_FF.1',
        name: 'AirPods Pro',
        selected: false,
        latencyMs: 190,
        transport: 'bluetooth',
        codec: 'aac',
        latencySource: 'profile',
      },
    ]);
  });

  it('auto-compensates RAOP and Bluetooth sinks in PipeWire, adapts on codec switch, and respects AVDTP & user overrides', async () => {
    const pactlCalls: string[] = [];
    const pwCalls: string[] = [];
    let codec = 'aac';
    let btActualLatencyUsec = 0;
    let portOffsetUsec = 0;
    let trigger = (): void => undefined;

    const currentSinks = () =>
      JSON.stringify([
        {
          name: 'raop_sink.TV.local.10.0.0.5.7000',
          description: 'Living Room TV',
          mute: false,
          volume: {},
          properties: { 'object.id': '51', 'sess.latency.msec': '250' },
        },
        {
          name: 'bluez_output.11_22.1',
          description: 'Wireless Headphones',
          active_port: 'headphone-output',
          mute: false,
          volume: {},
          latency: { actual: btActualLatencyUsec, configured: 0 },
          properties: {
            'object.id': '88',
            'device.name': 'bluez_card.11_22',
            'api.bluez5.codec': codec,
          },
        },
      ]);

    const currentCards = () =>
      JSON.stringify([
        {
          name: 'bluez_card.11_22',
          ports: { 'headphone-output': { latency_offset: `${portOffsetUsec} usec` } },
        },
      ]);

    const { port, stop } = await openSound(
      vi.fn(),
      async (args) => {
        pactlCalls.push(args.join(' '));
        if (args[0] === 'get-default-sink') return 'bluez_output.11_22.1\n';
        if (args[0] === '-f' && args[3] === 'sinks') return currentSinks();
        if (args[0] === '-f' && args[3] === 'cards') return currentCards();
        if (args[0] === 'set-port-latency-offset') {
          portOffsetUsec = Number.parseInt(args[3] ?? '0', 10);
          return '';
        }
        return '';
      },
      (changed) => {
        trigger = changed;
        return () => undefined;
      },
      async (args) => {
        pwCalls.push(args.join(' '));
        return '';
      },
    );

    // Initial load: sets ProcessLatency 250ms on RAOP node 51 and 190ms AAC offset on Bluetooth card.
    expect(pwCalls).toEqual(['set-param 51 ProcessLatency { ns = 250000000 }']);
    expect(pactlCalls).toContain(
      'set-port-latency-offset bluez_card.11_22 headphone-output 190000',
    );
    expect(port.state().outputs[1]).toMatchObject({
      latencyMs: 190,
      codec: 'aac',
      latencySource: 'profile',
    });

    // Dynamic codec switch (e.g. voice call HFP mSBC -> 55ms): updates automatically without re-running RAOP!
    codec = 'msbc';
    trigger();
    await vi.waitFor(() => expect(portOffsetUsec).toBe(55000));
    expect(pwCalls).toHaveLength(1);
    expect(port.state().outputs[1]).toMatchObject({ latencyMs: 55, codec: 'msbc' });

    // Hardware AVDTP Delay Reporting takes over (actual = 160ms hardware + 55ms current auto offset = 215ms):
    // clears our auto offset to 0 so latency is never double-compensated!
    codec = 'aac';
    btActualLatencyUsec = 215000;
    trigger();
    await vi.waitFor(() => expect(portOffsetUsec).toBe(0));
    expect(port.state().outputs[1]).toMatchObject({ latencyMs: 160, latencySource: 'reported' });

    // User manually configures a 310ms offset (when AVDTP is absent): must NEVER be overwritten!
    btActualLatencyUsec = 0;
    portOffsetUsec = 310000;
    pactlCalls.length = 0;
    trigger();
    await vi.waitFor(() => expect(port.state().outputs[1]?.latencySource).toBe('calibrated'));
    expect(port.state().outputs[1]?.latencyMs).toBe(310);
    expect(pactlCalls.filter((c) => c.startsWith('set-port-latency-offset'))).toHaveLength(0);

    stop();
  });
});
