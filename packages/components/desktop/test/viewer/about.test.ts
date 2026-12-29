/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { keywordsOf, withKeywords } from '../../src/programs/media/keywords.js';
import { encodePng } from '../../src/programs/media/png.js';
import type { MediaBridge } from '../../src/programs/media/types.js';
import { lockPdf } from '../../src/programs/viewer/pdf/lock.js';
import { parsePdf } from '../../src/programs/viewer/pdf/parser.js';
import { createBlankPdfPage, writePdf } from '../../src/programs/viewer/pdf/writer.js';
import { ViewerSession } from '../../src/programs/viewer/session.js';

const picture = encodePng(new Uint8Array(8 * 4 * 4).fill(90), 8, 4);

async function opened(name: string, bytes: Uint8Array) {
  const files = new Map([[name, bytes]]);
  const bridge: MediaBridge = {
    read: async (id) => files.get(id) ?? new Uint8Array(),
    write: async (id, next) => void files.set(id, next),
    list: async () => [],
  };
  const session = new ViewerSession(bridge);
  await session.openById(name);
  return { session, file: () => files.get(name) ?? new Uint8Array() };
}

describe('keywords in Viewer', () => {
  it('go into the file and leave the picture as it was', async () => {
    const { session, file } = await opened('a.png', withKeywords(picture, ['Sea']));
    expect(session.state().about.keywords).toEqual(['Sea']);
    session.setKeywords(['Sea', 'Evening']);
    expect(session.state().dirty).toBe(true);
    expect(await session.save()).toBe(true);
    expect(file()).toEqual(withKeywords(picture, ['Sea', 'Evening']));
    expect(session.state().about.keywords).toEqual(['Sea', 'Evening']);
  });

  it('stay when the picture itself is changed', async () => {
    const { session, file } = await opened('a.png', withKeywords(picture, ['Sea']));
    session.selectPreset('noir');
    expect(await session.save()).toBe(true);
    expect(keywordsOf(file())).toEqual(['Sea']);
  });

  it('are undone as any other change', async () => {
    const { session } = await opened('a.png', picture);
    session.setKeywords(['Sea']);
    session.undo();
    expect(session.state().photoEdit.keywords).toBeUndefined();
  });

  it('are those of a document too', async () => {
    const pages = [createBlankPdfPage('p')];
    const plain = writePdf({ title: 'Plans', author: '', subject: '', keywords: 'a, b', pages });
    const { session, file } = await opened('a.pdf', plain);
    expect(session.state().pdf?.keywords).toBe('a, b');
    session.setKeywords(['b', 'в']);
    expect(await session.save()).toBe(true);
    expect((await parsePdf(file())).keywords).toBe('b, в');
  });
});

describe('the password of a document', () => {
  it('is gone from the file once it is removed and saved', async () => {
    const pages = [createBlankPdfPage('p')];
    const plain = writePdf({ title: 'Plans', author: '', subject: '', pages });
    const { session, file } = await opened('a.pdf', await lockPdf(plain, 'one'));
    await session.unlock('one');
    expect(session.state().password).toBe('one');
    session.dropPassword();
    expect(session.state().dirty).toBe(true);
    expect(await session.save()).toBe(true);
    expect((await parsePdf(file())).title).toBe('Plans');
  });
});
