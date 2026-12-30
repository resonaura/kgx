/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Command } from './commands.js';
import type { VoiceOver } from './engine.js';
import type { Area, AreaKind } from './read/walk.js';
import { signWords } from './speak/text.js';
import { areaWords, itemWords } from './speak/words.js';

function tellPlace(reader: VoiceOver): void {
  const { item, area } = reader.state.state();
  if (!area) return;
  const t = reader.host.words();
  const at = reader.items.findIndex(({ id }) => id === item?.id) + 1;
  reader.teller.say(
    [
      areaWords(area.kind, area.name, t),
      ...(item?.groups ?? []),
      ...(item ? itemWords(item, t, 'medium') : []),
      ...(at > 0 ? [t('{number} of {count}', { number: at, count: reader.items.length })] : []),
    ].join(', '),
    true,
  );
}

function flip(
  reader: VoiceOver,
  name: 'quick' | 'caption' | 'braille' | 'curtain' | 'muted',
  on: string,
  off: string,
): void {
  const next = !reader.store.state()[name];
  const line = next ? on : off;
  // Silence begins after its own news, and ends before it.
  reader.store.change({ [name]: next });
  reader.teller.say(line, true);
}

function speed(reader: VoiceOver, by: number): void {
  const rate = Math.min(100, Math.max(0, reader.store.state().rate + by));
  reader.store.change({ rate });
  reader.teller.say(reader.host.words()('Speaking rate: {percent}%', { percent: rate }), true);
}

/** Does what a command says. */
export function runCommand(reader: VoiceOver, command: Command): void {
  const t = reader.host.words();
  const { item } = reader.state.state();
  const areaOf = (kind: AreaKind): Area | undefined =>
    reader.areas.find((one) => one.kind === kind);
  switch (command) {
    case 'next':
      return reader.step(1);
    case 'previous':
      return reader.step(-1);
    case 'first':
    case 'last': {
      const target = command === 'first' ? reader.items[0] : reader.items.at(-1);
      return target ? reader.go(target) : reader.teller.cue('edge');
    }
    case 'press':
      return reader.press();
    case 'enter':
      return reader.enter();
    case 'leave':
      return reader.leave();
    case 'more':
      return reader.adjust(1);
    case 'less':
      return reader.adjust(-1);
    case 'read':
      return item ? reader.teller.item(item, null, true, reader.items) : reader.teller.cue('edge');
    case 'spell':
      return item
        ? reader.teller.say([...item.name].map((sign) => signWords(sign, t)).join(', '), true)
        : undefined;
    case 'read-all':
      return reader.readAll();
    case 'stop':
      return reader.teller.voice.stop();
    case 'where':
      return tellPlace(reader);
    case 'window': {
      const window = areaOf('window');
      return reader.teller.say(
        window ? areaWords('window', window.name, t) : t('No window is open.'),
        true,
      );
    }
    case 'time': {
      const time = reader.host
        .now()
        .toLocaleTimeString(reader.host.language(''), { hour: 'numeric', minute: '2-digit' });
      return reader.teller.say(time, true);
    }
    case 'next-area': {
      const at = reader.areas.findIndex(({ id }) => id === reader.areaId);
      return reader.toArea(reader.areas[(at + 1) % Math.max(1, reader.areas.length)]);
    }
    case 'menubar':
    case 'dock':
    case 'desktop':
      return reader.toArea(areaOf(command));
    case 'rotor':
      return reader.openLists(false);
    case 'commands':
      return reader.openLists(true);
    case 'rotor-next':
      return reader.along(1);
    case 'rotor-previous':
      return reader.along(-1);
    case 'faster':
      return speed(reader, 5);
    case 'slower':
      return speed(reader, -5);
    case 'mute':
      return flip(reader, 'muted', t('Speech is off.'), t('Speech is on.'));
    case 'quick':
      return flip(reader, 'quick', t('Quick Nav is on.'), t('Quick Nav is off.'));
    case 'caption':
      return flip(
        reader,
        'caption',
        t('The Caption Panel is shown.'),
        t('The Caption Panel is hidden.'),
      );
    case 'braille':
      return flip(
        reader,
        'braille',
        t('The Braille Panel is shown.'),
        t('The Braille Panel is hidden.'),
      );
    case 'curtain':
      return flip(reader, 'curtain', t('Screen Curtain is on.'), t('Screen Curtain is off.'));
    case 'off':
      return reader.store.change({ on: false });
  }
}
