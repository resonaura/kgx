/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// The names of days and months as people type them. Each line has one language.

/** English names are whole or have three letters; the Cyrillic ones are known by how they begin. */
const MONTHS =
  'january|february|march|april|may|june|july|august|september|october|november|december янв|фев|мар|апр|мая|июн|июл|авг|сен|окт|ноя|дек січ|лют|бер|кві|тра|чер|лип|сер|вер|жов|лис|гру'
    .split(' ')
    .map((names) => names.split('|'));
const DAYS =
  'sunday|monday|tuesday|wednesday|thursday|friday|saturday воскр|понед|вторн|сред|четв|пятн|субб неділ|понед|вівт|серед|четв|п.?ятн|субот'
    .split(' ')
    .map((names) => names.split('|'));
const SHORT_DAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'нд'];

const table = (lines: readonly string[]): readonly (readonly (readonly string[])[])[] =>
  lines.map((line) => line.split(' ').map((names) => names.split('/')));
/** These are written in Latin letters like English, so only the whole name counts. */
const LATIN_MONTHS = table([
  'styczeń/stycznia luty/lutego marzec/marca kwiecień/kwietnia maj/maja czerwiec/czerwca lipiec/lipca sierpień/sierpnia wrzesień/września październik/października listopad/listopada grudzień/grudnia',
  'januar/jänner februar märz april mai juni juli august september oktober november dezember',
  'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre',
  'janvier février mars avril mai juin juillet août septembre octobre novembre décembre',
  'gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre',
  'janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro',
]);
const LATIN_DAYS = table([
  'niedziela/niedzielę poniedziałek wtorek środa/środę czwartek piątek sobota/sobotę',
  'sonntag montag dienstag mittwoch donnerstag freitag samstag/sonnabend',
  'domingo lunes martes miércoles jueves viernes sábado',
  'dimanche lundi mardi mercredi jeudi vendredi samedi',
  'domenica lunedì martedì mercoledì giovedì venerdì sabato',
  'domingo segunda-feira terça-feira quarta-feira quinta-feira sexta-feira sábado',
]);
/** The sign of a day after or before the word for one. */
const SIGNS = ['日月火水木金土', '일월화수목금토', '日一二三四五六', '天一二三四五六'];

const indexIn = (lists: readonly (readonly string[])[], sought: string): number => {
  for (const [language, names] of lists.entries()) {
    const at = names.findIndex((name) =>
      language === 0
        ? sought === name || sought === name.slice(0, 3)
        : new RegExp(`^${name}`, 'u').test(sought),
    );
    if (at >= 0) return at;
  }
  return -1;
};
const wholeIn = (lists: readonly (readonly (readonly string[])[])[], sought: string): number => {
  for (const names of lists) {
    const at = names.findIndex((all) => all.includes(sought));
    if (at >= 0) return at;
  }
  return -1;
};

/** The month with this name, counted from 0; -1 for a word that is none. */
export function monthOf(word = ''): number {
  const sought = word.toLocaleLowerCase();
  const at = indexIn(MONTHS, sought);
  return at >= 0 ? at : wholeIn(LATIN_MONTHS, sought);
}

/** The day with this name, counted from Sunday; -1 for a word that is none. */
export function weekdayIn(word: string): number {
  const sought = word.toLocaleLowerCase();
  const short = SHORT_DAYS.indexOf(sought);
  if (short >= 0) return short % 7;
  const at = indexIn(DAYS, sought);
  return at >= 0 ? at : wholeIn(LATIN_DAYS, sought);
}

export const weekdayBySign = (sign: string): number => {
  for (const signs of SIGNS) {
    const at = signs.indexOf(sign);
    if (at >= 0) return at;
  }
  return -1;
};

/** By how many days a word such as `tomorrow` is ahead. */
export const AHEAD =
  "(today|tonight|сегодня|сьогодні|dziś|dzisiaj|heute|hoy|aujourd[’']hui|oggi|hoje)|" +
  '(day after tomorrow|послезавтра|післязавтра|pojutrze|übermorgen|pasado mañana|après-demain|dopodomani|depois de amanhã)|' +
  '(tomorrow|завтра|jutro|morgen|mañana|demain|domani|amanhã)';
/** The same without spaces between words. */
export const AHEAD_SIGNS = /(今日|今天|오늘)|(明後日|后天|後天|모레)|(明日|明天|내일)/u;
