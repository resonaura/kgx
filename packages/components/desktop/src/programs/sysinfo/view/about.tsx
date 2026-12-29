/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Button, LabeledContent, Row, Section, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import type { InfoTable, SystemInfoPort } from '../model.js';
import { linesOf } from '../words.js';
import { useWords } from './parts.js';

/** What the settings say of the computer, in the words of the report that it leads to. */
export function AboutPage({
  port,
  onReport,
}: {
  readonly port: SystemInfoPort;
  readonly onReport: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const words = useWords();
  const [tables, setTables] = React.useState<readonly InfoTable[]>([]);
  React.useEffect(() => {
    let over = false;
    Promise.all([port.read('overview'), port.read('software')]).then(
      (read) => {
        if (!over) setTables(read);
      },
      () => {
        if (!over) setTables([]);
      },
    );
    return () => {
      over = true;
    };
  }, [port]);
  return (
    <>
      {tables.flatMap(({ items }) =>
        items.map((item, at) => (
          <Section key={`${at} ${words.value(item.name)}`} header={words.value(item.name)}>
            {linesOf(item.facts, words).map(
              ({ label, value }) =>
                value !== undefined && (
                  <LabeledContent key={label} label={label}>
                    <Text size={13} tone="secondary">
                      {value}
                    </Text>
                  </LabeledContent>
                ),
            )}
          </Section>
        )),
      )}
      <Row justify="end">
        <Button onClick={onReport}>{t('System Report…')}</Button>
      </Row>
    </>
  );
}
