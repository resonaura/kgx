/* SPDX-License-Identifier: Apache-2.0. */
import { pad2, pad4, type CalendarDateTime } from './model.js';
import type { DateSegmentData } from './date-segments.js';

export function buildDateSegments(
  value: CalendarDateTime | null,
  granularity: 'day' | 'hour' | 'minute' | 'second',
  hourCycle: 12 | 24,
  leadingZeros: boolean,
): readonly DateSegmentData[] {
  const fmtNum = (n: number, minLen: number) =>
    leadingZeros ? String(n).padStart(minLen, '0') : String(n);
  const segs: DateSegmentData[] = [
    {
      type: 'month',
      text: value ? fmtNum(value.month, 2) : 'mm',
      value: value?.month,
      isPlaceholder: !value,
      isEditable: true,
    },
    { type: 'literal', text: '/', isPlaceholder: false, isEditable: false },
    {
      type: 'day',
      text: value ? fmtNum(value.day, 2) : 'dd',
      value: value?.day,
      isPlaceholder: !value,
      isEditable: true,
    },
    { type: 'literal', text: '/', isPlaceholder: false, isEditable: false },
    {
      type: 'year',
      text: value ? pad4(value.year) : 'yyyy',
      value: value?.year,
      isPlaceholder: !value,
      isEditable: true,
    },
  ];
  if (granularity !== 'day') {
    const h24 = value?.hour ?? 0;
    const hDisplay = hourCycle === 12 ? h24 % 12 || 12 : h24;
    segs.push(
      { type: 'literal', text: ', ', isPlaceholder: false, isEditable: false },
      {
        type: 'hour',
        text: value ? pad2(hDisplay) : 'hh',
        value: hDisplay,
        isPlaceholder: !value,
        isEditable: true,
      },
    );
    if (granularity === 'minute' || granularity === 'second') {
      segs.push(
        { type: 'literal', text: ':', isPlaceholder: false, isEditable: false },
        {
          type: 'minute',
          text: value ? pad2(value.minute) : 'mm',
          value: value?.minute,
          isPlaceholder: !value,
          isEditable: true,
        },
      );
    }
    if (granularity === 'second') {
      segs.push(
        { type: 'literal', text: ':', isPlaceholder: false, isEditable: false },
        {
          type: 'second',
          text: value ? pad2(value.second) : 'ss',
          value: value?.second,
          isPlaceholder: !value,
          isEditable: true,
        },
      );
    }
    if (hourCycle === 12) {
      segs.push(
        { type: 'literal', text: ' ', isPlaceholder: false, isEditable: false },
        {
          type: 'dayPeriod',
          text: value ? (h24 >= 12 ? 'PM' : 'AM') : 'AM',
          isPlaceholder: !value,
          isEditable: true,
        },
      );
    }
  }
  return segs;
}
