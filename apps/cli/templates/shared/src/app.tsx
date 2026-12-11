import { useState } from 'react';
import { SolidMaterial, colorToken, pct, type UiStyleSpec } from '@kgx/ir';
import { Button, Heading, KgxUiProvider, Stack, Text, type KgxUiProviderProps } from '@kgx/ui';
import { mizu } from '@kgx/theme-mizu';

/** The window: theme background, text colour and font, inherited by everything inside. */
const screen: UiStyleSpec = {
  layout: { width: pct(100), height: pct(100) },
  material: new SolidMaterial(colorToken('canvas')),
  typography: { fontFamily: 'sans', color: colorToken('textPrimary') },
};

/**
 * The app itself. Every target renders this component; swap `mizu` for another KGX theme. A
 * target that does not draw with the DOM passes the content host of its renderer.
 */
export function App({ contentHost }: Pick<KgxUiProviderProps, 'contentHost'>) {
  const [count, setCount] = useState(0);
  return (
    <KgxUiProvider design={mizu} contentHost={contentHost}>
      <Stack gapPx={16} paddingPx={32} align="start" style={screen}>
        <Heading level={1}>__KGX_TITLE__</Heading>
        <Text tone="secondary">Edit src/app.tsx. KazumiGX renders it on every target.</Text>
        <Button variant="filled" onPress={() => setCount((value) => value + 1)}>
          {count === 0 ? 'Press me' : `Pressed ${count} times`}
        </Button>
      </Stack>
    </KgxUiProvider>
  );
}
