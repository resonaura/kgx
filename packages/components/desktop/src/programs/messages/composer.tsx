/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, EmojiPanel, Glass, Input, KgxIcon, Pressable, Row, Text } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import type { MessagesSession } from './session.js';
import type { MessageAttachment, MessagesState } from './types.js';

export function MessagesComposer({
  session,
  state,
  serviceLabel,
}: {
  readonly session: MessagesSession;
  readonly state: MessagesState;
  readonly serviceLabel: string;
}): React.ReactElement {
  const t = useTranslation();
  const [draft, setDraft] = React.useState('');
  const [pending, setPending] = React.useState<readonly MessageAttachment[]>([]);
  const [emojiOpen, setEmojiOpen] = React.useState(false);
  const [recording, setRecording] = React.useState(false);
  const [voiceNoteError, setVoiceNoteError] = React.useState('');
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);

  React.useEffect(() => {
    if (state.editingMessage) setDraft(state.editingMessage.text);
  }, [state.editingMessage]);

  React.useEffect(() => {
    if (!state.composing || !state.sharedFiles?.length) return;
    const incoming = state.sharedFiles;
    session.state.set((prev) => ({ ...prev, sharedFiles: [] }));
    setPending((prev) => [
      ...prev,
      ...incoming.filter((file) => !prev.some((att) => att.id === file.id)),
    ]);
  }, [session, state.sharedFiles, state.composing]);

  const submit = (): void => {
    if (!draft.trim() && pending.length === 0) return;
    const text = draft;
    const files = pending;
    setDraft('');
    setPending([]);
    setEmojiOpen(false);
    void session.send(text, files);
  };

  const pickFiles = async (): Promise<void> => {
    if (!session.host.pickFiles) return;
    const chosen = await session.host.pickFiles().catch(() => []);
    if (chosen.length > 0) setPending((prev) => [...prev, ...chosen]);
  };

  const toggleVoiceNote = async (): Promise<void> => {
    setVoiceNoteError('');
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setVoiceNoteError('Microphone recording is unavailable in this environment.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        for (const track of stream.getTracks()) track.stop();
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onload = () => {
          const data = typeof reader.result === 'string' ? reader.result : undefined;
          setPending((prev) => [
            ...prev,
            {
              id: `voice-${Date.now()}`,
              name: `Voice Note ${new Date().toLocaleTimeString()}.webm`,
              mime: blob.type || 'audio/webm',
              size: blob.size,
              ...(data ? { data } : {}),
            },
          ]);
        };
        reader.readAsDataURL(blob);
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch (err) {
      setVoiceNoteError(err instanceof Error ? err.message : 'Microphone access denied.');
    }
  };

  return (
    <>
      {voiceNoteError !== '' && (
        <Box role="alert" style={{ layout: { padding: insets(4, 16) } }}>
          <Text size={11.5} tone="critical">
            {voiceNoteError}
          </Text>
        </Box>
      )}
      {emojiOpen && (
        <Box
          style={{
            layout: { position: 'absolute', inset: { right: px(16), bottom: px(64) }, zIndex: 20 },
          }}
        >
          <Glass paddingPx={6} radiusPx={18}>
            <EmojiPanel onSelect={(emoji) => setDraft((prev) => `${prev}${emoji}`)} />
          </Glass>
        </Box>
      )}
      {(state.replyingTo || state.editingMessage) && (
        <Row
          justify="between"
          align="center"
          gapPx={8}
          style={{ layout: { padding: insets(6, 16, 0, 16) } }}
        >
          <Text size={11.5} tone="secondary" style={{ typography: { truncate: true } }}>
            {state.editingMessage
              ? `Editing: ${state.editingMessage.text}`
              : `Replying to ${state.replyingTo?.senderName}: ${state.replyingTo?.text}`}
          </Text>
          <Pressable
            ariaLabel={t('Close')}
            onActivate={() => {
              session.setReplyingTo(null);
              session.setEditingMessage(null);
              if (state.editingMessage) setDraft('');
            }}
          >
            <KgxIcon name="close" size={13} color={colorToken('textMuted')} />
          </Pressable>
        </Row>
      )}
      {pending.length > 0 && (
        <Row gapPx={8} style={{ layout: { padding: insets(6, 16, 0, 16), wrap: 'wrap' } }}>
          {pending.map((att) => (
            <Row
              key={att.id}
              gapPx={6}
              align="center"
              style={{
                layout: { padding: insets(4, 10) },
                corners: corners(10, 'round'),
                material: new SolidMaterial(colorToken('textPrimary', 0.08)),
              }}
            >
              <KgxIcon name="paperclip" size={12} color={colorToken('textSecondary')} />
              <Text size={11}>{att.name}</Text>
              <Pressable
                ariaLabel={t('Close')}
                onActivate={() => setPending((prev) => prev.filter((p) => p.id !== att.id))}
              >
                <KgxIcon name="close" size={12} color={colorToken('textMuted')} />
              </Pressable>
            </Row>
          ))}
        </Row>
      )}
      <Row
        gapPx={8}
        align="center"
        style={{
          layout: { padding: insets(10, 14, 14, 14), flexShrink: 0 },
          border: {
            width: 0,
            style: 'solid',
            color: colorToken('borderSubtle'),
            sides: { top: { width: 1, color: colorToken('borderSubtle') } },
          },
        }}
      >
        {session.host.pickFiles && (
          <Pressable
            ariaLabel={t('Attach File')}
            onActivate={() => void pickFiles()}
            style={{
              layout: {
                width: px(32),
                height: px(32),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              },
              corners: corners(16, 'round'),
              material: new SolidMaterial(colorToken('textPrimary', 0.08)),
            }}
          >
            <KgxIcon name="plus" size={16} color={colorToken('textPrimary')} />
          </Pressable>
        )}
        <Input
          fullWidth
          aria-label={serviceLabel}
          placeholder={state.editingMessage ? 'Edit message…' : serviceLabel}
          value={draft}
          onChange={setDraft}
          onSubmit={submit}
          style={{ layout: { flexGrow: 1, minWidth: px(0) } }}
        />
        <Pressable
          ariaLabel="Emoji Picker"
          ariaPressed={emojiOpen}
          onActivate={() => setEmojiOpen((o) => !o)}
          style={{
            layout: {
              width: px(32),
              height: px(32),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            },
            corners: corners(16, 'round'),
            material: new SolidMaterial(
              emojiOpen ? colorToken('accent', 0.2) : colorToken('textPrimary', 0.08),
            ),
          }}
        >
          <KgxIcon name="smile" size={15} color={colorToken('textPrimary')} />
        </Pressable>
        <Pressable
          ariaLabel={recording ? 'Stop Voice Note' : 'Record Voice Note'}
          ariaPressed={recording}
          onActivate={() => void toggleVoiceNote()}
          style={{
            layout: {
              width: px(32),
              height: px(32),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            },
            corners: corners(16, 'round'),
            material: new SolidMaterial(
              recording ? colorToken('hueRed', 0.24) : colorToken('textPrimary', 0.08),
            ),
          }}
        >
          <KgxIcon
            name="mic"
            size={15}
            color={recording ? colorToken('hueRed') : colorToken('textPrimary')}
          />
        </Pressable>
        <Button
          variant="primary"
          disabled={state.sending || (!draft.trim() && pending.length === 0)}
          onClick={submit}
        >
          {state.editingMessage ? 'Save' : t('msgSend')}
        </Button>
      </Row>
    </>
  );
}
