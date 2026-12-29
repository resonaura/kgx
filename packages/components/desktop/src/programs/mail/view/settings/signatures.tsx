/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, Input, Row, Stack, Text } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../../locale/i18n.js';
import { Editor } from '../../../notes/editor/editor.js';
import { EMPTY } from '../../../notes/library/types.js';
import { newId, textBlock } from '../../../notes/text/types.js';
import { Writer } from '../../../notes/text/writer.js';
import { blocksOf } from '../../html/blocks.js';
import { writeLetter } from '../../library/letter.js';
import type { Signature } from '../../library/types.js';
import type { MailSession } from '../../session.js';
import { FormatBar } from '../format.js';
import { Pick, useMail } from '../parts.js';

const NO_FILES = {
  ...EMPTY,
  preferences: { ...EMPTY.preferences, first: 'body', maths: false },
} as const;

function SignatureEditor({
  session,
  signature,
}: {
  readonly session: MailSession;
  readonly signature: Signature;
}) {
  const t = useTranslation();
  const localize = useLocalize();
  const { accounts, preferences } = useMail(session);
  const last = React.useRef(signature);
  last.current = signature;
  const [wanted, setWanted] = React.useState(0);
  const size = preferences.textSize;
  const [writer] = React.useState(() => {
    const blocks = blocksOf(signature.html);
    const made: Writer = new Writer(blocks.length > 0 ? blocks : [textBlock('body')], () => {
      const html = writeLetter(
        made.state().draft.blocks,
        size,
        () => '',
        () => null,
      );
      session.office.signature({ ...last.current, html });
    });
    return made;
  });
  return (
    <Stack gapPx={10}>
      <Input
        fullWidth
        aria-label={t('Signature Name')}
        value={localize(signature.name)}
        onChange={(name) => session.office.signature({ ...signature, name })}
      />
      <Pick<string>
        label={t('Account')}
        selection={signature.account ?? 'all'}
        options={[
          { value: 'all', label: t('All Accounts') },
          ...accounts.map(({ id, name }) => ({ value: id, label: localize(name) })),
        ]}
        onSelectionChange={(id) =>
          session.office.signature({ ...signature, account: id === 'all' ? null : id })
        }
      />
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            width: pct(100),
            height: px(190),
            overflow: 'hidden',
          },
          corners: corners(12, 'superellipse', 1.4),
          border: { width: 1, style: 'solid', color: colorToken('border') },
          material: new SolidMaterial(colorToken('surface')),
        }}
      >
        <FormatBar writer={writer} size={size} onBack={() => setWanted((now) => now + 1)} />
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
            writer={writer}
            library={NO_FILES}
            title={t('Signature:')}
            readOnly={false}
            size={size}
            hits={[]}
            hit={0}
            wanted={wanted}
            placeholder=""
            onCopy={session.host.copy}
            onPaste={session.host.paste}
            onLink={session.host.openLink}
            onSave={() => undefined}
          />
        </Box>
      </Box>
    </Stack>
  );
}

export function SignaturesPage({ session }: { readonly session: MailSession }): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { signatures } = useMail(session);
  const [at, setAt] = React.useState(signatures[0]?.id ?? null);
  const open = signatures.find(({ id }) => id === at) ?? signatures[0];
  const add = (): void => {
    const id = newId();
    const name = t('Signature {number}', { number: signatures.length + 1 });
    session.office.signature({ id, name, account: null, html: '' });
    setAt(id);
  };
  return (
    <Stack gapPx={12}>
      <Row align="center" gapPx={8}>
        {open && (
          <Pick<string>
            label={t('Signature:')}
            selection={open.id}
            options={signatures.map(({ id, name }) => ({ value: id, label: localize(name) }))}
            onSelectionChange={setAt}
          />
        )}
        {open && (
          <Button size="sm" destructive onClick={() => session.office.removeSignature(open.id)}>
            {t('Remove')}
          </Button>
        )}
        <Button size="sm" onClick={add}>
          {t('Add')}
        </Button>
      </Row>
      {open ? (
        <SignatureEditor key={open.id} session={session} signature={open} />
      ) : (
        <Text
          size={13}
          tone="muted"
          style={{ layout: { padding: insets(20, 0) }, typography: { align: 'center' } }}
        >
          {t('No Signatures')}
        </Text>
      )}
    </Stack>
  );
}
