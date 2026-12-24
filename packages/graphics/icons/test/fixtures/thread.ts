/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// Draws without the C++ worker, and tells whether the program could go on meanwhile, and end.
const { NativeIconWorkerPool } = await import(process.argv[2] ?? '');
const pool = new NativeIconWorkerPool({ allowCpp: false });
let ticks = 0;
const timer = setInterval(() => {
  ticks += 1;
}, 5);
const icon = new Uint8Array(256 * 256 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i >> 6) % 251));
const drawn = await pool.renderAllBase(icon, 256, 256, 256);
clearInterval(timer);
console.log(drawn.engine, drawn.width, ticks > 3);
