/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export const displayWords = {
  displayNumber: ['Display {number}', 'Монитор {number}'],
  displaysHint: [
    'Drag the displays to where they stand on your desk. The pointer and windows cross over where they touch.',
    'Расставьте мониторы так, как они стоят на столе. Указатель и окна переходят там, где они соприкасаются.',
  ],
  displayMain: ['Main Display', 'Основной монитор'],
  displayMainHint: [
    'New windows and the Dock appear on it first.',
    'Новые окна и Dock сначала появляются на нём.',
  ],
  displayLooks: ['Looks like', 'Размер интерфейса'],
  displayPixels: ['Pixels', 'Пиксели'],
  displaySize: ['{width} × {height}', '{width} × {height}'],
} as const;
