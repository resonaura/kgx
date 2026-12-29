/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * A frame without an origin: it sees nothing of the page, of its storage or of the network. The
 * script runs in a worker of the frame, so one that never ends holds nothing up and goes with it.
 */
const POLICY =
  "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:";
const WORKER = `
onmessage = async ({ data }) => {
  try {
    const Run = Object.getPrototypeOf(async () => {}).constructor;
    const given = data.input === '' ? undefined : JSON.parse(data.input);
    const made = await new Run('input', data.code)(given);
    postMessage({ made: JSON.stringify(made === undefined ? null : made) });
  } catch (error) {
    postMessage({ failed: String(error && error.message || error) });
  }
};`;
const FRAME = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${POLICY}">
<script>
onmessage = ({ data, ports: [port] }) => {
  const url = URL.createObjectURL(new Blob([${JSON.stringify(WORKER)}], { type: 'text/javascript' }));
  const worker = new Worker(url);
  worker.onmessage = ({ data }) => port.postMessage(data);
  worker.onerror = ({ message }) => port.postMessage({ failed: message || 'The script could not be read.' });
  worker.postMessage(data);
};
</script>`;

/** Runs JavaScript away from the page. It gets and gives texts of JSON. */
export function scriptOnPage(code: string, input: string, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  const frame = document.createElement('iframe');
  let resolve: (made: string) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<string>((done, failed) => {
    resolve = done;
    reject = failed;
  });
  const stop = (): void => reject(signal.reason);
  signal.addEventListener('abort', stop, { once: true });
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = ({ data }: MessageEvent<unknown>) => {
    const answer = typeof data === 'object' && data !== null ? data : {};
    if ('made' in answer && typeof answer.made === 'string') resolve(answer.made);
    else
      reject(
        new Error('failed' in answer && typeof answer.failed === 'string' ? answer.failed : ''),
      );
  };
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.display = 'none';
  frame.srcdoc = FRAME;
  // It has no origin of its own, so there is no other name to send it to.
  frame.onload = () => frame.contentWindow?.postMessage({ code, input }, '*', [port2]);
  document.body.append(frame);
  return promise.finally(() => {
    signal.removeEventListener('abort', stop);
    port1.close();
    frame.remove();
  });
}
