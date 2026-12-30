/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Button, LabeledContent, Picker, Row, Section } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { Flag, type PageProps } from './parts.js';

const EVERYWHERE = '';

export function SoundPage(props: PageProps): React.ReactElement {
  const t = useTranslation();
  const { session, settings } = props;
  const { cues } = session.host;
  const outputs = React.useSyncExternalStore(
    session.outputs.subscribe,
    session.outputs.state,
    session.outputs.state,
  );
  React.useEffect(() => session.listen(), [session]);
  const { output, effects, spatial } = settings;
  const play = (pan: number): void => cues?.play('area', { pan: spatial ? pan : 0, output });
  const known = outputs.some(({ id }) => id === output);
  return (
    <>
      <Section>
        <Flag {...props} name="effects" label="Enable sound effects" />
        <Flag {...props} name="spatial" label="Enable spatial stereo sounds" disabled={!effects} />
        <LabeledContent
          label={t('Try the sounds')}
          description={t('A sound comes from the side of the screen that the item is on.')}
        >
          <Row>
            <Button disabled={!cues || !effects} onPress={() => play(-1)}>
              {t('Left')}
            </Button>
            <Button disabled={!cues || !effects} onPress={() => play(0)}>
              {t('Middle')}
            </Button>
            <Button disabled={!cues || !effects} onPress={() => play(1)}>
              {t('Right')}
            </Button>
          </Row>
        </LabeledContent>
      </Section>
      <Section footer={t('Only the sounds go there. The voice goes where all other sound does.')}>
        <Picker<string>
          label={t('Output Device')}
          selection={output ?? EVERYWHERE}
          disabled={!cues?.outputs}
          options={[
            { value: EVERYWHERE, label: t('System default') },
            ...(output !== null && !known
              ? [{ value: output, label: t('A device that is not connected') }]
              : []),
            ...outputs.map(({ id, name }) => ({ value: id, label: name })),
          ]}
          onSelectionChange={(next) =>
            session.change({ output: next === EVERYWHERE ? null : next })
          }
        />
      </Section>
    </>
  );
}
