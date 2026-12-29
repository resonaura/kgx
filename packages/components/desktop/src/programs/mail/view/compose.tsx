/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import {
  Box,
  Button,
  formatFileSize,
  KgxIcon,
  Row,
  Text,
  TextInput,
  useUiLanguage,
  WindowControls,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import { useLocalize, useTranslation, type Message as Words } from '../../../locale/i18n.js';
import { phraseWords } from '../../../locale/phrase.js';
import { Editor } from '../../notes/editor/editor.js';
import type { ProgramWindow } from '../../host.js';
import { HEADER, MenuTool, Tool, Tools } from '../../tools.js';
import { bytesToDataUrl } from '../../media/types.js';
import { PICTURE_SIZES, type Composer, type ComposeLook, type PictureSize } from '../composer.js';
import { paperColor } from '../html/open.js';
import { paperOf } from '../html/paper.js';
import { SIGNS } from '../icons.js';
import { shownName } from '../library/people.js';
import { sendMenu } from '../menus.js';
import type { MailSession } from '../session.js';
import { ComposeAsk } from './asks.js';
import { FileSign } from './files.js';
import { FormatBar } from './format.js';
import { Page } from './page.js';
import { Choice, Hair, SignButton, useMail } from './parts.js';
import { FieldRow, PeopleField } from './people.js';
import { CROSS } from './search.js';

const SIZE_NAMES: Readonly<Record<PictureSize, Words>> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
  actual: 'Actual Size',
};
const SIZES: readonly PictureSize[] = ['small', 'medium', 'large', 'actual'];

const readDropped = async (files: FileList) =>
  Promise.all(
    [...files].map(async (file) => ({
      name: file.name,
      type: file.type || 'application/octet-stream',
      bytes: new Uint8Array(await file.arrayBuffer()),
    })),
  );

/** The files that go along, and how large their pictures are to be. */
function Files({ composer, look }: { readonly composer: Composer; readonly look: ComposeLook }) {
  const t = useTranslation();
  const language = useUiLanguage();
  const { files, pictures } = look;
  if (files.length === 0) return null;
  const size = files.reduce((sum, file) => sum + file.size, 0);
  const hasPictures = files.some(({ type }) => /^image\/(?:png|jpe?g|webp)$/.test(type));
  const beside = files.filter(({ inside }) => inside === null);
  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'column',
          gap: px(8),
          width: pct(100),
          padding: insets(10, 16, 12, 16),
          flexShrink: 0,
        },
      }}
    >
      <Hair side="top" />
      {beside.length > 0 && (
        <Row wrap gapPx={8}>
          {beside.map((file) => (
            <Row
              key={file.id}
              align="center"
              gapPx={8}
              style={{
                layout: { padding: insets(5, 4, 5, 8), maxWidth: px(240) },
                corners: corners(10, 'superellipse', 1.4),
                material: new SolidMaterial(colorToken('textPrimary', 0.06)),
              }}
            >
              <FileSign name={file.name} size={30} />
              <Box
                style={{
                  layout: { display: 'flex', direction: 'column', minWidth: px(0), flexShrink: 1 },
                }}
              >
                <Text size={12} style={{ typography: { truncate: true } }}>
                  {file.name}
                </Text>
                <Text size={10.5} tone="muted">
                  {formatFileSize(file.size, language)}
                </Text>
              </Box>
              <SignButton
                size={20}
                icon={CROSS}
                label={t('Remove {name}', { name: file.name })}
                onPress={() => composer.remove(file.id)}
              />
            </Row>
          ))}
        </Row>
      )}
      <Row align="center" gapPx={10}>
        <Text size={11.5} tone="muted" style={{ layout: { flexGrow: 1 } }}>
          {t('Message Size: {size}', { size: formatFileSize(size, language) })}
        </Text>
        {hasPictures && (
          <Row align="center" gapPx={6}>
            <Text size={11.5} tone="muted">
              {t('Image Size:')}
            </Text>
            <Choice<PictureSize>
              label={t('Image Size:')}
              value={pictures}
              options={SIZES.map((value) => ({
                value,
                label: Number.isFinite(PICTURE_SIZES[value])
                  ? `${t(SIZE_NAMES[value])} (${PICTURE_SIZES[value]} px)`
                  : t(SIZE_NAMES[value]),
              }))}
              onChange={(next) => composer.set({ pictures: next })}
            />
          </Row>
        )}
      </Row>
    </Box>
  );
}

/** The letter that is answered, below what one writes. */
function Quote({
  composer,
  look,
  width,
  session,
}: {
  readonly composer: Composer;
  readonly look: ComposeLook;
  readonly width: number;
  readonly session: MailSession;
}) {
  const t = useTranslation();
  const { quote, files } = look;
  const { preferences } = useMail(session);
  const paper = React.useMemo(() => (quote === null ? null : paperOf(quote)), [quote]);
  const pictures = React.useMemo(
    () =>
      Object.fromEntries(
        files.flatMap(({ inside, bytes, type }) =>
          inside === null ? [] : [[`cid:${inside}`, bytesToDataUrl(bytes, type)] as const],
        ),
      ),
    [files],
  );
  if (!paper) return null;
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          width: pct(100),
          padding: insets(18, 0, 24, 0),
          gap: px(6),
        },
      }}
    >
      <Row justify="end">
        <Button size="sm" variant="ghost" onClick={() => composer.set({ quote: null })}>
          {t('Remove Quoted Text')}
        </Button>
      </Row>
      <Box
        style={{
          layout: { width: pct(100), padding: insets(paper.own ? 12 : 0) },
          corners: corners(paper.own ? 12 : 0, 'round'),
          ...(paper.own ? { material: new SolidMaterial(paperColor(paper.behind)) } : {}),
        }}
      >
        <Page
          parts={[{ kind: 'quote', parts: paper.parts }]}
          pictures={pictures}
          own={paper.own}
          zoom={1}
          size={preferences.textSize}
          mono={false}
          quoteColors={preferences.quoteColors}
          width={width - 32 - (paper.own ? 24 : 0)}
          onLink={session.host.openLink}
        />
      </Box>
    </Box>
  );
}

/** One letter that is being written. */
export function ComposeWindow({
  window,
  session,
  composer,
}: {
  readonly window: ProgramWindow;
  readonly session: MailSession;
  readonly composer: Composer;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const library = useMail(session);
  const look = React.useSyncExternalStore(
    composer.look.subscribe,
    composer.look.state,
    composer.look.state,
  );
  const { accounts, signatures, preferences } = library;
  const [wanted, setWanted] = React.useState(look.to.length > 0 ? 1 : 0);
  const [over, setOver] = React.useState(false);
  const { controls, width } = window;
  const close = controls?.onClose;
  const active = controls?.active !== false;
  /** Whether its window has had the keys: before that, no field in it can take them. */
  const [begun, setBegun] = React.useState(false);
  React.useEffect(() => {
    if (!active || begun) return undefined;
    const wait = setTimeout(() => setBegun(true), 0);
    return () => clearTimeout(wait);
  }, [active, begun]);
  React.useEffect(() => {
    composer.onDone = () => close?.();
  }, [composer, close]);
  const add = async (what: 'files' | 'pictures'): Promise<void> => {
    try {
      await composer.add(await session.host.pick(what), what === 'pictures');
    } catch (error) {
      composer.set({ trouble: session.reason(error) });
    }
  };
  const keys = (event: HostKeyEvent): void => {
    if (!event.metaKey && !event.ctrlKey) return;
    const key = event.key.toLowerCase();
    if ((key === 'd' && event.shiftKey) || key === 'enter') void composer.send(null);
    else if (key === 'a' && event.shiftKey) void add('files');
    else if (key === 's') void composer.keep();
    else if (key === 'w') composer.close();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const own = signatures.filter(({ account }) => account === null || account === look.from);
  const senders = accounts.filter(({ on }) => on);
  return (
    <Box
      dataKind="mail-compose"
      onKeyDown={keys}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragEnd={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        readDropped(event.dataTransfer.files).then(
          (files) => composer.add(files),
          (error: unknown) => composer.set({ trouble: session.reason(error) }),
        );
      }}
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'column',
          width: pct(100),
          height: pct(100),
          overflow: 'hidden',
        },
        material: new SolidMaterial(colorToken('surface')),
      }}
    >
      <Row
        align="center"
        gapPx={8}
        style={{
          layout: {
            height: px(HEADER),
            padding: insets(0, 12, 0, WINDOW_LIGHTS_INSET),
            flexShrink: 0,
            width: pct(100),
          },
        }}
      >
        {controls && <WindowControls {...controls} onClose={() => composer.close()} />}
        <Text
          size={13}
          weight={600}
          style={{ layout: { flexGrow: 1, width: px(0) }, typography: { truncate: true } }}
        >
          {look.subject || t('New Message')}
        </Text>
        <Tools>
          <Tool
            label={t('Format')}
            icon={SIGNS.letters}
            on={look.formats}
            action={() => composer.set({ formats: !look.formats })}
          />
          <Tool
            label={t('Photo Browser')}
            icon={SIGNS.picture}
            action={() => void add('pictures')}
          />
          <Tool
            label={t('Attach')}
            icon={SIGNS.clip}
            keys="Meta+Shift+A"
            action={() => void add('files')}
          />
        </Tools>
        <Tools>
          <Tool
            label={t('Send')}
            keys="Meta+Shift+D"
            action={look.busy ? undefined : () => void composer.send(null)}
          >
            <KgxIcon icon={SIGNS.sent} size={18} color={colorToken('accent')} />
          </Tool>
          <MenuTool
            label={t('Send Later')}
            icon="chevron-down"
            items={sendMenu(session, composer)}
          />
        </Tools>
      </Row>
      {look.trouble && (
        <Box role="alert" style={{ layout: { padding: insets(2, 18, 6, 18), flexShrink: 0 } }}>
          <Text size={12} tone="critical">
            {phraseWords(look.trouble, t)}
          </Text>
        </Box>
      )}
      <PeopleField
        composer={composer}
        look={look}
        library={library}
        field="to"
        start={begun && wanted === 0}
        trailing={
          look.copies ? undefined : (
            <Button size="sm" variant="ghost" onClick={() => composer.set({ copies: true })}>
              {t('Cc/Bcc')}
            </Button>
          )
        }
      />
      {look.copies && <PeopleField composer={composer} look={look} library={library} field="cc" />}
      {look.copies && <PeopleField composer={composer} look={look} library={library} field="bcc" />}
      <FieldRow label={t('Subject:')}>
        <TextInput
          ariaLabel={t('Subject:')}
          value={look.subject}
          onChange={(subject) => composer.set({ subject })}
          onSubmit={() => setWanted(wanted + 1)}
          style={{
            layout: { flexGrow: 1, width: px(0), height: px(24), padding: insets(0) },
            typography: { size: 13, weight: 600, color: colorToken('textPrimary') },
          }}
        />
      </FieldRow>
      {(senders.length > 1 || own.length > 0) && (
        <FieldRow label={t('From:')}>
          <Row wrap align="center" gapPx={10} style={{ layout: { flexGrow: 1, width: px(0) } }}>
            <Choice
              label={t('From:')}
              value={look.from}
              options={senders.map(({ id, person, address }) => ({
                value: id,
                label: `${shownName({ name: person, address })} – ${address}`,
              }))}
              onChange={(from) => composer.set({ from })}
            />
            {own.length > 0 && (
              <Row align="center" gapPx={6}>
                <Text size={13} tone="muted">
                  {t('Signature:')}
                </Text>
                <Choice
                  label={t('Signature:')}
                  value={look.signature ?? 'none'}
                  options={[
                    { value: 'none', label: t('None') },
                    ...own.map(({ id, name }) => ({ value: id, label: localize(name) })),
                  ]}
                  onChange={(next) => composer.sign(next === 'none' ? null : next)}
                />
              </Row>
            )}
          </Row>
        </FieldRow>
      )}
      {look.formats && !preferences.plain && (
        <FormatBar
          writer={composer.writer}
          size={preferences.textSize}
          onBack={() => setWanted((now) => now + 1)}
        />
      )}
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            flexGrow: 1,
            minHeight: px(0),
            width: pct(100),
          },
        }}
      >
        <Editor
          writer={composer.writer}
          library={composer.shelf()}
          title={t('Message')}
          readOnly={false}
          size={preferences.textSize}
          hits={[]}
          hit={0}
          wanted={begun ? wanted : 0}
          placeholder=""
          below={<Quote composer={composer} look={look} width={width} session={session} />}
          onCopy={session.host.copy}
          onPaste={session.host.paste}
          onLink={session.host.openLink}
          onSave={() => undefined}
        />
      </Box>
      <Files composer={composer} look={look} />
      {over && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              inset: insets(8),
              zIndex: 30,
            },
            corners: corners(16, 'superellipse', 1.4),
            material: new SolidMaterial(colorToken('accent', 0.14)),
            border: { width: 2, style: 'dashed', color: colorToken('accent') },
            pointerEvents: 'none',
          }}
        >
          <Text size={15} weight={600} style={{ typography: { color: colorToken('accent') } }}>
            {t('Drop files here to attach them')}
          </Text>
        </Box>
      )}
      <ComposeAsk session={session} composer={composer} ask={look.ask} />
    </Box>
  );
}
