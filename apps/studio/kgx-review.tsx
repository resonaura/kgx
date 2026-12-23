import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { families } from './src/themes';
import { startWasm } from './src/wasm';
import {
  Window,
  KgxUiProvider,
  Row,
  Stack,
  FolderIcon,
  Button,
  KgxSwitch,
  Checkbox,
  Text,
  WindowDialog,
  Box,
} from '@kgx/ui';
import { colorToken, px, insets, pct, SolidMaterial } from '@kgx/ir';
const q = new URLSearchParams(location.search);
const root = document.querySelector('#root');
const engine = q.has('wasm') ? await startWasm(root) : null;
const all = families.flatMap(({ theme, presets }) =>
  q.has('variants') ? presets : theme.id === 'mizu' ? [] : [theme],
);
const noop = () => {};
function Demo({ design, mode }) {
  const [open, toggle] = React.useState(q.get('dialog') === design.id && q.get('mode') === mode);
  return (
    <KgxUiProvider
      design={design}
      mode={mode}
      contentHost={engine?.host}
      viewport={{ reducedMotion: true }}
    >
      <Box
        style={{
          layout: { width: pct(50), padding: insets(5, 7), height: px(110) },
          material: new SolidMaterial(colorToken('canvas')),
        }}
      >
        <Window
          title={design.name + ' · ' + mode}
          controls={{ onMinimize: noop, onClose: noop, onZoom: noop }}
          height={100}
        >
          <Row gapPx={10} style={{ layout: { padding: insets(10, 9) } }}>
            <FolderIcon size={48} />
            <FolderIcon size={48} filled />
            <KgxSwitch checked />
            <Checkbox checked />
            <Button variant="filled" size="sm" onClick={() => toggle(true)}>
              Apply
            </Button>
            <Button size="sm" variant="glass">
              Cancel
            </Button>
          </Row>
        </Window>
        <WindowDialog
          open={open}
          title="Save changes?"
          onOpenChange={toggle}
          onConfirm={noop}
          confirmLabel="Save"
        >
          <Text>Save your changes before closing?</Text>
        </WindowDialog>
      </Box>
    </KgxUiProvider>
  );
}
const list = all.slice(Number(q.get('offset')), Number(q.get('offset')) + 6);
const view = (
  <KgxUiProvider contentHost={engine?.host}>
    <Stack gapPx={0} style={{ layout: { width: pct(100) } }}>
      {list.map((theme) => (
        <Row key={theme.id} gapPx={0}>
          <Demo design={theme} mode="light" />
          <Demo design={theme} mode="dark" />
        </Row>
      ))}
    </Stack>
  </KgxUiProvider>
);
if (engine) engine.render(view);
else createRoot(root).render(view);
