/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  type BorderSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { Box, Pressable, Row, Stack, Text } from '../../elements.js';
import { KgxPopover, KgxTextArea } from '../../feedback.js';
import { KgxIcon } from '../../icons/lucide.js';
import { Button } from '../../kit/button.js';
import { Chip } from '../../display/badge-chip.js';
import { VoiceVisualizer } from './voice-controls.js';
import { useSay } from '../../provider/language.js';

function subtleBorder(): BorderSpec {
  return { width: 1, style: 'solid', color: colorToken('border') };
}

export interface MicDevice {
  readonly id: string;
  readonly label: string;
  readonly isDefault?: boolean;
}

const DEFAULT_MICS: readonly MicDevice[] = [
  { id: 'default', label: 'System Default Microphone', isDefault: true },
  { id: 'built-in', label: 'Built-in Microphone' },
];

export interface MicSelectorProps {
  readonly devices?: readonly MicDevice[];
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (id: string) => void;
  readonly isMuted?: boolean;
  readonly onMuteChange?: (muted: boolean) => void;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

export function MicSelector({
  devices,
  value: controlledValue,
  defaultValue = 'default',
  onValueChange,
  isMuted: controlledMuted,
  onMuteChange,
  isDisabled = false,
  className,
  style,
}: MicSelectorProps): React.ReactElement {
  const t = useSay();
  const [detected, setDetected] = React.useState<readonly MicDevice[]>(devices ?? DEFAULT_MICS);
  const [internalVal, setInternalVal] = React.useState(defaultValue);
  const [internalMuted, setInternalMuted] = React.useState(false);
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (devices) {
      setDetected(devices);
      return;
    }
    const md = (
      globalThis as {
        navigator?: {
          mediaDevices?: {
            enumerateDevices?: () => Promise<
              Array<{ kind: string; deviceId: string; label: string }>
            >;
          };
        };
      }
    ).navigator?.mediaDevices;
    if (!md?.enumerateDevices) return;
    let active = true;
    void md
      .enumerateDevices()
      .then((list) => {
        if (!active) return;
        const inputs = list
          .filter((d) => d.kind === 'audioinput')
          .map((d, idx) => ({
            id: d.deviceId || `mic-${idx}`,
            label: d.label || `Microphone ${idx + 1}`,
          }));
        if (inputs.length > 0) setDetected(inputs);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [devices]);

  const selectedId = controlledValue ?? internalVal;
  const muted = controlledMuted ?? internalMuted;
  const activeDevice = detected.find((d) => d.id === selectedId) ?? detected[0];

  const selectDevice = (id: string) => {
    if (controlledValue === undefined) setInternalVal(id);
    onValueChange?.(id);
    setOpen(false);
  };

  const toggleMute = () => {
    const next = !muted;
    if (controlledMuted === undefined) setInternalMuted(next);
    onMuteChange?.(next);
  };

  return (
    <Row gapPx={6} align="center" className={className} dataKind="mic-selector" style={style}>
      <Button
        size="sm"
        variant={muted ? 'danger-soft' : 'secondary'}
        isIconOnly
        isDisabled={isDisabled}
        aria-label={muted ? t('Unmute microphone') : t('Mute microphone')}
        onPress={toggleMute}
      >
        <KgxIcon name={muted ? 'mic-off' : 'mic'} size={15} />
      </Button>
      <KgxPopover
        open={open}
        placement="bottom"
        onOpenChange={setOpen}
        trigger={
          <Button
            size="sm"
            variant="outline"
            isDisabled={isDisabled}
            onPress={() => setOpen((o) => !o)}
          >
            <Row gapPx={6} align="center">
              <Text size={13}>{activeDevice?.label ?? t('Microphone')}</Text>
              <KgxIcon name="chevron-down" size={13} />
            </Row>
          </Button>
        }
      >
        <Stack gapPx={4} style={{ layout: { minWidth: px(220), padding: insets(6) } }}>
          {detected.map((dev) => {
            const selected = dev.id === selectedId;
            return (
              <Pressable
                key={dev.id}
                onActivate={() => selectDevice(dev.id)}
                style={{
                  layout: { width: pct(100), padding: insets(6, 8) },
                  material: selected
                    ? new SolidMaterial(colorToken('surfaceSecondary'))
                    : undefined,
                  corners: corners(6),
                }}
              >
                <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
                  <Text size={12.5} weight={selected ? 600 : 400}>
                    {dev.label}
                  </Text>
                  {selected && (
                    <Box style={{ typography: { color: colorToken('accent') } }}>
                      <KgxIcon name="check" size={14} />
                    </Box>
                  )}
                </Row>
              </Pressable>
            );
          })}
        </Stack>
      </KgxPopover>
    </Row>
  );
}

const SpeechInputContext = React.createContext<{
  readonly recording: boolean;
  readonly toggleRecording: () => void;
  readonly elapsedSec: number;
  readonly value: string;
  readonly setValue: (v: string) => void;
  readonly submit: () => void;
  readonly cancel: () => void;
  readonly disabled: boolean;
}>({
  recording: false,
  toggleRecording: () => {},
  elapsedSec: 0,
  value: '',
  setValue: () => {},
  submit: () => {},
  cancel: () => {},
  disabled: false,
});

export interface SpeechInputProps {
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (v: string) => void;
  readonly onSubmit?: (transcript: string) => void;
  readonly onCancel?: () => void;
  readonly isRecording?: boolean;
  readonly defaultRecording?: boolean;
  readonly onRecordingChange?: (recording: boolean) => void;
  readonly placeholder?: string;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function SpeechInputRoot({
  value: controlledValue,
  defaultValue = '',
  onValueChange,
  onSubmit,
  onCancel,
  isRecording: controlledRecording,
  defaultRecording = false,
  onRecordingChange,
  placeholder: ownPlaceholder,
  isDisabled = false,
  className,
  style,
  children,
}: SpeechInputProps): React.ReactElement {
  const t = useSay();
  const placeholder = ownPlaceholder ?? t('Speak or type your message...');
  const [internalVal, setInternalVal] = React.useState(defaultValue);
  const [internalRec, setInternalRec] = React.useState(defaultRecording);
  const [elapsedSec, setElapsedSec] = React.useState(0);

  const recording = controlledRecording ?? internalRec;
  const value = controlledValue ?? internalVal;

  React.useEffect(() => {
    if (!recording) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  const setValue = React.useCallback(
    (next: string) => {
      if (controlledValue === undefined) setInternalVal(next);
      onValueChange?.(next);
    },
    [controlledValue, onValueChange],
  );

  const toggleRecording = React.useCallback(() => {
    if (isDisabled) return;
    const next = !recording;
    if (controlledRecording === undefined) setInternalRec(next);
    onRecordingChange?.(next);
  }, [isDisabled, recording, controlledRecording, onRecordingChange]);

  const submit = React.useCallback(() => {
    if (recording) {
      if (controlledRecording === undefined) setInternalRec(false);
      onRecordingChange?.(false);
    }
    if (value.trim()) {
      onSubmit?.(value.trim());
      if (controlledValue === undefined) setInternalVal('');
    }
  }, [recording, controlledRecording, onRecordingChange, value, onSubmit, controlledValue]);

  const cancel = React.useCallback(() => {
    if (controlledRecording === undefined) setInternalRec(false);
    onRecordingChange?.(false);
    if (controlledValue === undefined) setInternalVal('');
    onCancel?.();
  }, [controlledRecording, onRecordingChange, controlledValue, onCancel]);

  return (
    <SpeechInputContext.Provider
      value={{
        recording,
        toggleRecording,
        elapsedSec,
        value,
        setValue,
        submit,
        cancel,
        disabled: isDisabled,
      }}
    >
      <Box
        className={className}
        dataKind="speech-input"
        style={composeStyles(
          {
            layout: {
              width: pct(100),
              padding: insets(10),
              display: 'flex',
              direction: 'column',
              gap: px(8),
            },
            material: new SolidMaterial(colorToken('surface')),
            corners: corners(12),
            border: subtleBorder(),
          },
          style,
        )}
      >
        {children ?? (
          <>
            <SpeechInputTextarea placeholder={placeholder} />
            <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
              <Row gapPx={8} align="center">
                <SpeechInputTrigger />
                {recording && <SpeechInputVisualizer />}
              </Row>
              <Row gapPx={6} align="center">
                {recording && <SpeechInputCancel />}
                <SpeechInputSubmit />
              </Row>
            </Row>
          </>
        )}
      </Box>
    </SpeechInputContext.Provider>
  );
}

function SpeechInputTrigger(): React.ReactElement {
  const t = useSay();
  const { recording, toggleRecording, disabled } = React.useContext(SpeechInputContext);
  return (
    <Button
      size="sm"
      variant={recording ? 'danger' : 'secondary'}
      icon={<KgxIcon name={recording ? 'stop' : 'mic'} size={14} />}
      isDisabled={disabled}
      onPress={toggleRecording}
    >
      {recording ? t('Stop mic') : t('Record')}
    </Button>
  );
}

function SpeechInputVisualizer(): React.ReactElement {
  const { recording, elapsedSec } = React.useContext(SpeechInputContext);
  return (
    <Row gapPx={8} align="center">
      <VoiceVisualizer isActive={recording} barCount={16} height={22} />
      <Chip size="sm" color="danger" variant="soft">{`${elapsedSec}s`}</Chip>
    </Row>
  );
}

function SpeechInputTextarea({
  placeholder: ownPlaceholder,
}: {
  readonly placeholder?: string;
}): React.ReactElement {
  const t = useSay();
  const placeholder = ownPlaceholder ?? t('Transcript...');
  const { value, setValue, disabled } = React.useContext(SpeechInputContext);
  return (
    <KgxTextArea
      value={value}
      placeholder={placeholder}
      disabled={disabled}
      rows={2}
      onChange={setValue}
    />
  );
}

function SpeechInputSubmit(): React.ReactElement {
  const t = useSay();
  const { submit, value, disabled } = React.useContext(SpeechInputContext);
  return (
    <Button
      size="sm"
      variant="primary"
      icon={<KgxIcon name="arrow-up" size={14} />}
      isDisabled={disabled || !value.trim()}
      onPress={submit}
    >
      {t('Send')}
    </Button>
  );
}

function SpeechInputCancel(): React.ReactElement {
  const t = useSay();
  const { cancel } = React.useContext(SpeechInputContext);
  return (
    <Button size="sm" variant="ghost" icon={<KgxIcon name="close" size={14} />} onPress={cancel}>
      {t('Cancel')}
    </Button>
  );
}

export const SpeechInput = Object.assign(SpeechInputRoot, {
  Trigger: SpeechInputTrigger,
  Visualizer: SpeechInputVisualizer,
  Textarea: SpeechInputTextarea,
  Submit: SpeechInputSubmit,
  Cancel: SpeechInputCancel,
});
