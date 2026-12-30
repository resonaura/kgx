/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AccessBox } from '@kgx/host';
import type { SpeechPort } from '../../core/speech/port.js';
import { rotorItems, type Area, type Item } from '../read/walk.js';
import type { VoiceOverSettings } from '../settings.js';
import { panOf, type Cue, type CuePort } from './cues.js';
import { spokenText } from './text.js';
import { Voice, type Line } from './voice.js';
import {
  areaWords,
  hintWords,
  itemWords,
  kindWords,
  stateWords,
  valueWords,
  type Words,
} from './words.js';

export interface TellerHost {
  readonly speech?: SpeechPort;
  readonly cues?: CuePort;
  readonly words: () => Words;
  /** The language of a text; that of the system where the text does not show its own. */
  readonly language: (text: string) => string;
  readonly front: () => { readonly window: number | null; readonly app: string | null };
  /** The screen that a thing is on, to tell what is on its left. */
  readonly screen: (box: AccessBox) => AccessBox;
  readonly report: (error: unknown) => void;
}

/** Finds the words for what the cursor meets, and says them. */
export class Teller {
  readonly voice: Voice;
  /** The words of welcome are not cut off by the first window. */
  greeted = false;
  /** The area that the cursor is in; a group of the same name in it says nothing new. */
  private place = '';

  constructor(
    private readonly host: TellerHost,
    private readonly settings: () => VoiceOverSettings,
  ) {
    this.voice = new Voice(host.speech, settings, host.report);
  }

  /** The cursor has come into an area; `now` cuts off what is said, but for the words of welcome. */
  area(area: Area, items: readonly Item[], item: Item | null): void {
    const t = this.host.words();
    this.cue('area');
    this.place = area.name;
    const { summary } = this.settings();
    const counts =
      summary && (area.kind === 'window' || area.kind === 'dialog')
        ? (['headings', 'links', 'controls'] as const).flatMap((kind) => {
            const count = rotorItems(area, kind).length;
            if (count === 0) return [];
            return [
              kind === 'headings'
                ? t('headings: {count}', { count })
                : kind === 'links'
                  ? t('links: {count}', { count })
                  : t('controls: {count}', { count }),
            ];
          })
        : [];
    this.say([areaWords(area.kind, area.name, t), ...counts].join(', '), this.greeted);
    this.greeted = true;
    if (item) this.item(item, null, false, items);
    else this.say(t('There is nothing here.'), false);
  }
  /** What of the thing at the cursor is no longer as it was. */
  change(was: Item, item: Item): void {
    const t = this.host.words();
    const states = stateWords(was, t);
    const said = stateWords(item, t).filter((one) => !states.includes(one));
    const value = valueWords(item, t);
    // What is written in a field is told letter by letter.
    if (item.kind !== 'field' && value !== undefined && value !== valueWords(was, t))
      said.push(value);
    if (item.name !== was.name && item.kind !== 'text') said.unshift(item.name);
    if (states.length > 0 && was.states.selected && !item.states.selected) {
      said.push(t('not selected'));
    }
    if (said.length > 0) this.say(said.join(', '), true);
  }

  /** `was` is what the cursor comes from, whose groups are known already. */
  item(item: Item, was: Item | null, now: boolean, items: readonly Item[]): void {
    const t = this.host.words();
    const { speech, hints, grouping } = this.settings();
    const entered =
      grouping === 'ignore'
        ? []
        : item.groups.filter((one) => one !== this.place && !was?.groups.includes(one));
    const at = items.findIndex(({ id }) => id === item.id) + 1;
    const said = itemWords(item, t, speech, entered, { at, of: items.length });
    this.say(said.join(', ') || kindWords(item, t), now);
    const known = /^(?:slider|field)$/.test(item.kind) || item.holds !== undefined;
    if (hints === 'high' || (hints === 'medium' && known)) {
      const hint = hintWords(item, t);
      if (hint !== undefined) this.say(hint, false);
    }
  }

  say(text: string, now: boolean, begin?: () => void): void {
    this.voice.say(this.line(text, begin), now);
  }

  private line(text: string, begin?: () => void): Line {
    const { app } = this.host.front();
    return {
      shown: text,
      spoken: spokenText(text, this.settings(), app, this.host.words()),
      language: this.host.language(text),
      ...(begin ? { begin } : {}),
    };
  }

  cue(cue: Cue, box?: AccessBox): void {
    const { effects, spatial, output } = this.settings();
    if (!effects) return;
    let pan = 0;
    if (spatial && box) {
      const { x, width } = this.host.screen(box);
      pan = panOf(box.x + box.width / 2, x, width);
    }
    this.host.cues?.play(cue, { pan, output });
  }
}
