/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { EMPTY, FIRST_FOLDER, type Attachment, type Library, type Note } from './library/types.js';
import { readMarkdown } from './text/markdown.js';
import { newId } from './text/types.js';
import { textData } from './host.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const SKETCH = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd98a"/><stop offset="1" stop-color="#f08a5d"/></linearGradient></defs>
<rect width="640" height="400" fill="url(#s)"/><circle cx="452" cy="150" r="54" fill="#fff4d6"/>
<path d="M0 300 150 170 260 270 380 140 640 320V400H0Z" fill="#6a4c7d"/>
<path d="M0 350 200 260 360 340 520 270 640 340V400H0Z" fill="#3d2f56"/></svg>`;

const picture = (): Attachment => {
  const data = textData('image/svg+xml', SKETCH);
  return {
    id: 'sample-ridge',
    name: 'Ridge at Dusk.svg',
    mime: 'image/svg+xml',
    size: SKETCH.length,
    data,
  };
};

/** Notes for a new library, so that there is something to look at. */
export function firstNotes(now: number = Date.now()): Library {
  const [cooking, trips] = [newId(), newId()];
  const file = picture();
  const note = (text: string, folder: string, ago: number, more: Partial<Note> = {}): Note => ({
    id: newId(),
    folder,
    created: now - ago - HOUR,
    edited: now - ago,
    pinned: false,
    blocks: readMarkdown(text),
    ...more,
  });
  const walk = readMarkdown(
    '# Walk on the Ridge\n\nMeet at the station at **8:40**. The train takes an hour.\n\n## To Take\n\n- [ ] Water, two bottles\n- [ ] Rain jackets\n- [x] Map of the paths\n- [x] Tickets\n\nThe view from the second hut is ==worth the detour==. #trips',
  );
  return {
    ...EMPTY,
    folders: [
      ...EMPTY.folders,
      { id: cooking, name: 'Cooking' },
      { id: trips, name: 'Trips' },
      { id: newId(), name: 'Checklists', rule: 'checklists' },
    ],
    files: { [file.id]: file },
    notes: [
      note(
        '# Yuzu Tea\n\nFour minutes, no longer. It turns *bitter* after that.\n\n## What Goes In\n\n- One yuzu, washed well\n- Honey to taste\n- Water at 80 degrees\n\n1. Slice the fruit thinly and take out the seeds.\n2. Cover the slices with honey and leave them for a day.\n3. Put a spoon of it into a cup and pour the water over.\n\n> Keeps for two weeks in the cold.\n\n#recipes',
        cooking,
        0.2 * HOUR,
        { pinned: true },
      ),
      note('', trips, 2 * HOUR, {
        blocks: [
          ...walk.slice(0, 2),
          { id: newId(), type: 'file', file: file.id, small: false },
          ...walk.slice(2),
        ],
      }),
      note(
        '# Shopping\n\n- [ ] Yuzu\n- [ ] Rice\n- [ ] Green tea\n- [ ] Honey\n- [x] Bread',
        FIRST_FOLDER,
        5 * HOUR,
      ),
      note(
        '# Costs of the Trip\n\n| What | Each | People |\n| --- | --- | --- |\n| Train | 18 | 3 |\n| Hut | 42 | 3 |\n| Food | 25 | 3 |\n\neach = 18 + 42 + 25\neach * 3 =\n\n#trips',
        trips,
        DAY + 3 * HOUR,
      ),
      note(
        '# Ideas for the Balcony\n\nHerbs along the rail, a small table, and a light that comes on *by itself*.\n\n## Herbs\n\n- Basil\n- Mint, in a pot of its own\n- Thyme',
        FIRST_FOLDER,
        3 * DAY,
      ),
      note(
        '# Words to Look Up\n\npetrichor, sonder, komorebi\n\n~~defenestration~~ found it',
        FIRST_FOLDER,
        12 * DAY,
      ),
      note('# Old Draft\n\nNothing worth keeping.', FIRST_FOLDER, 20 * DAY, {
        deleted: now - 2 * DAY,
      }),
    ],
  };
}
