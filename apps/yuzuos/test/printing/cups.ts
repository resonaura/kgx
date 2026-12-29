/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  field,
  OP,
  readIpp,
  writeIpp,
  type Answer,
  type Field,
} from '../../src/services/printing/ipp.js';

interface Kept {
  readonly id: number;
  readonly name: string;
  readonly printer: string;
  state: number;
  priority: number;
}

/** A printing service in memory, which is spoken to as the real one: through a file, in its language. */
export async function fakeCups() {
  const folder = mkdtempSync(join(tmpdir(), 'cups-'));
  const socket = join(folder, 's');
  const jobs: Kept[] = [];
  const state = { paused: false, reasons: ['media-empty-warning'], forbidden: false };
  const asked: { op: number; path: string; answer: Answer; rest: number }[] = [];

  const printer = (): readonly Field[] => [
    field('name', 'printer-name', 'Office_Laser'),
    field('name', 'printer-info', 'Office Laser'),
    field('name', 'printer-location', '2nd floor'),
    field('name', 'printer-make-and-model', 'Laser 400'),
    field('uri', 'device-uri', 'ipp://user:secret@printer.local/ipp/print'),
    field('enum', 'printer-state', state.paused ? 5 : 3),
    field('keyword', 'printer-state-reasons', ...state.reasons),
    field('boolean', 'color-supported', false),
    field('keyword', 'sides-supported', 'one-sided', 'two-sided-long-edge'),
    field('keyword', 'media-supported', 'iso_a4_210x297mm', 'na_letter_8.5x11in', 'odd'),
    field('name', 'marker-names', 'Black Toner', 'Waste'),
    field('name', 'marker-colors', '#000000', 'none'),
    field('keyword', 'marker-types', 'toner', 'waste-toner'),
    field('integer', 'marker-levels', 41, 5),
  ];
  const facts = (job: Kept): readonly Field[] => [
    field('integer', 'job-id', job.id),
    field('name', 'job-name', job.name),
    field('name', 'job-originating-user-name', 'yuzu'),
    field('enum', 'job-state', job.state),
    field('uri', 'job-printer-uri', `ipp://localhost/printers/${job.printer}`),
    field('integer', 'job-priority', job.priority),
    field('integer', 'time-at-creation', 1_700_000_000),
    field('boolean', 'job-preserved', true),
  ];
  /** An answer has the shape of a request: the number of the deed is the one of how it went. */
  const say = (status: number, tag = 0, groups: readonly (readonly Field[])[] = []): Uint8Array => {
    const parts = [writeIpp({ op: status, fields: [] }, 1).slice(0, -1)];
    const head = writeIpp({ op: 0, fields: [] }, 1).length;
    for (const group of groups)
      parts.push(Uint8Array.of(tag), writeIpp({ op: 0, fields: group }, 1).slice(head - 1, -1));
    return Buffer.concat([...parts, Uint8Array.of(3)]);
  };

  const reply = (path: string, bytes: Uint8Array): Uint8Array => {
    const answer = readIpp(bytes);
    const about = answer.groups[0]?.facts;
    const more = answer.groups[1]?.facts;
    asked.push({ op: answer.status, path, answer, rest: bytes.length });
    const job = jobs.find(({ id }) => about?.text('job-uri').endsWith(`/${id}`));
    const change = (next: number): Uint8Array => {
      if (!job) return say(0x0406);
      job.state = next;
      return say(0);
    };
    switch (answer.status) {
      case OP.printers:
        return say(0, 4, [printer()]);
      case OP.standard:
        return say(0, 4, [[field('name', 'printer-name', 'Office_Laser')]]);
      case OP.jobs: {
        const over = about?.text('which-jobs') === 'completed';
        return say(0, 2, jobs.filter((one) => one.state >= 7 === over).map(facts));
      }
      case OP.print: {
        const id = jobs.length + 1;
        jobs.push({
          id,
          name: about?.text('job-name') ?? '',
          printer: path.split('/').at(-1) ?? '',
          state: 3,
          priority: 50,
        });
        return say(0, 2, [[field('integer', 'job-id', id)]]);
      }
      case OP.hold:
        return change(4);
      case OP.release:
      case OP.restart:
        return change(3);
      case OP.cancel:
        if (about?.is('purge-job') && job) {
          jobs.splice(jobs.indexOf(job), 1);
          return say(0);
        }
        return change(7);
      case OP.change:
        if (!job) return say(0x0406);
        job.priority = more?.number('job-priority') ?? 0;
        return say(0);
      case OP.pause:
      case OP.resume:
        if (state.forbidden) return say(0x0403);
        state.paused = answer.status === OP.pause;
        return say(0);
      default:
        return say(0x0501);
    }
  };

  const server = createServer((request, response) => {
    const parts: Uint8Array[] = [];
    request.on('data', (part: Uint8Array) => parts.push(part));
    request.once('end', () => {
      const path = request.url ?? '';
      // What changes a printer is only for those whom the service knows.
      if (path === '/admin/' && request.headers.authorization !== 'PeerCred yuzu') {
        response.writeHead(401, { 'WWW-Authenticate': 'Basic realm="CUPS", PeerCred' }).end();
        return;
      }
      response.writeHead(200, { 'Content-Type': 'application/ipp' });
      response.end(reply(path, Buffer.concat(parts)));
    });
  });
  await new Promise<void>((resolve) => server.listen(socket, resolve));
  return {
    socket,
    jobs,
    state,
    asked,
    stop: () => {
      server.closeAllConnections();
      server.close();
      rmSync(folder, { recursive: true });
    },
  };
}
