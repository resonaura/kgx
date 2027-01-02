/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { Button, LabeledContent, Modal, Picker, Row, Stack, TextInput } from '@kgx/ui';
import type { PrivacyCategoryId, TccClientType } from '../../privacy/types.js';
import { useTranslation } from '../../locale/i18n.js';

export interface AddPrivacyAppModalProps {
  readonly open: boolean;
  readonly categoryId: PrivacyCategoryId;
  readonly categoryTitle: string;
  readonly installed: readonly { readonly id: string; readonly name: string }[];
  readonly onClose: () => void;
  readonly onSubmit: (spec: {
    readonly client: string;
    readonly clientType: TccClientType;
    readonly target: string;
  }) => void;
}

export function AddPrivacyAppModal({
  open,
  categoryId,
  categoryTitle,
  installed,
  onClose,
  onSubmit,
}: AddPrivacyAppModalProps): React.ReactElement {
  const t = useTranslation();
  const [client, setClient] = React.useState('');
  const [clientType, setClientType] = React.useState<TccClientType>('bundle_id');
  const [target, setTarget] = React.useState('');

  const handleSubmit = (): void => {
    const trimmed = client.trim();
    if (!trimmed) return;
    onSubmit({ client: trimmed, clientType, target: target.trim() });
    setClient('');
    setTarget('');
  };

  return (
    <Modal
      open={open}
      title={t('Add application to {category}', { category: categoryTitle })}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      footer={
        <Row gapPx={8}>
          <Button variant="secondary" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button variant="primary" disabled={client.trim() === ''} onClick={handleSubmit}>
            {t('Add')}
          </Button>
        </Row>
      }
    >
      <Stack gapPx={10}>
        <Picker<string>
          label={t('Installed App')}
          selection={client}
          options={[
            { value: '', label: t('Custom bundle ID or path…') },
            ...installed.map((app) => ({ value: app.id, label: app.name })),
          ]}
          onSelectionChange={(value) => {
            if (value) setClient(value);
          }}
        />
        <LabeledContent label={t('Client ID / Path')}>
          <TextInput
            ariaLabel={t('Client identifier')}
            placeholder={t('com.example.app or /usr/bin/app')}
            value={client}
            onChange={setClient}
            style={{ layout: { width: px(220) } }}
          />
        </LabeledContent>
        <Picker<TccClientType>
          label={t('Client Type')}
          selection={clientType}
          options={[
            { value: 'bundle_id', label: t('App Bundle ID') },
            { value: 'flatpak_id', label: t('Flatpak ID') },
            { value: 'executable_path', label: t('Executable Path') },
            { value: 'wine_prefix', label: t('Windows App (Wine/Proton)') },
          ]}
          onSelectionChange={setClientType}
        />
        {categoryId === 'automation' && (
          <LabeledContent label={t('Target App ID')}>
            <TextInput
              ariaLabel={t('Target app identifier')}
              placeholder="files"
              value={target}
              onChange={setTarget}
              style={{ layout: { width: px(220) } }}
            />
          </LabeledContent>
        )}
      </Stack>
    </Modal>
  );
}
