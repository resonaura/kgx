/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export const panic = {
  'YuzuOS ran into a problem': ['YuzuOS ran into a problem', 'В YuzuOS произошёл сбой'],
  'The shell stopped unexpectedly': [
    'The shell stopped unexpectedly',
    'Оболочка неожиданно завершилась',
  ],
  'Your programs are still running. Go on from here, or restart the shell.': [
    'Your programs are still running. Go on from here, or restart the shell.',
    'Программы продолжают работать. Можно продолжить или перезапустить оболочку.',
  ],
  'It has started again. Programs that were open have to be opened once more.': [
    'It has started again. Programs that were open have to be opened once more.',
    'Она запущена снова. Открытые программы нужно открыть ещё раз.',
  ],
  'Restart Shell': ['Restart Shell', 'Перезапустить оболочку'],
  'Hide Details': ['Hide Details', 'Скрыть подробности'],
} as const;
