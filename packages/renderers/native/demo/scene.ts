import { createElement } from 'react';
import { createRenderer, createRoot, flushSync } from '@kazumigx/react';

const status = document.getElementById('status');
if (!status) throw new Error('Missing renderer status element.');

const label = 'KazumiGX on WebAssembly';

try {
  const renderer = createRenderer();
  const requested = new URLSearchParams(location.search).get('backend');
  const webBackend = requested === 'auto' || requested === 'webgpu' ? requested : 'webgl2';
  renderer.init({ webBackend });
  const root = createRoot(renderer);
  flushSync(() =>
    root.render(
      createElement(
        'div',
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 360,
            height: 224,
            backgroundColor: '#2447aa',
            borderRadius: 20,
            color: '#ffffff',
            fontSize: 18,
            fontFamily: 'IBM Plex Sans',
          },
        },
        label,
      ),
    ),
  );
  const deadline = performance.now() + 10_000;
  while (performance.now() < deadline) {
    await new Promise(requestAnimationFrame);
    // Automation queries invalidate the view once the asynchronous window is ready.
    renderer.getAutomationTree();
    if (renderer.getPaintedText().includes(label)) {
      status.remove();
      break;
    }
  }
  if (status.isConnected) throw new Error('KazumiGX did not paint the demo label.');
} catch (error) {
  status.textContent = error instanceof Error ? error.message : String(error);
  console.error(error);
}
