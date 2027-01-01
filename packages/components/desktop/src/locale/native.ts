/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export const native = {
  applying: ['Applying system settings…', 'Применение системных настроек…'],
  systemError: [
    'The system could not apply all changes. Check permissions, services and installed locales.',
    'Системе не удалось применить все изменения. Проверьте права доступа, службы и установленные локали.',
  ],
  linuxTime: [
    'The network time server is used until the time service restarts.',
    'Сервер времени используется до перезапуска службы времени.',
  ],
  Results: ['Results', 'Результаты'],
  'Keyboard Shortcuts': ['Keyboard Shortcuts', 'Сочетания клавиш'],
  'Keyboard Shortcuts…': ['Keyboard Shortcuts…', 'Сочетания клавиш…'],
  'Press Fn (🌐) key to': ['Press Fn (🌐) key to', 'Нажатие клавиши Fn (🌐)'],
  'Change Input Source': ['Change Input Source', 'Сменить источник ввода'],
  'Show Emoji & Symbols': ['Show Emoji & Symbols', 'Показать эмодзи и символы'],
  'Do Nothing': ['Do Nothing', 'Ничего не делать'],
  'Customize global shortcuts for system actions, screenshots, window management, and application menu overrides.':
    [
      'Customize global shortcuts for system actions, screenshots, window management, and application menu overrides.',
      'Настройте сочетания клавиш для системных действий, снимков экрана, управления окнами и меню приложений.',
    ],
  'System & App Shortcuts': ['System & App Shortcuts', 'Система и приложения'],
  Conflicts: ['Conflicts', 'Конфликты'],
  keyConflicts: ['Conflicting shortcuts · {count}', 'Конфликтующие сочетания · {count}'],
  keyActive: ['Active shortcuts · {count}', 'Активные сочетания · {count}'],
  userAdded: ['Add User…', 'Добавить пользователя…'],
  newUser: ['New User', 'Новый пользователь'],
  userName: ['Account name', 'Имя учётной записи'],
  autoLogin: ['Automatically log in as', 'Автоматически входить как'],
  removeUser: ['Remove User…', 'Удалить пользователя…'],
  switchLogin: ['Switch User', 'Сменить пользователя'],
  otherUser: ['Other…', 'Другой…'],
  userError: [
    'Check the name, password and browser storage.',
    'Проверьте имя, пароль и хранилище браузера.',
  ],
  demoUser: [
    'Demo profiles share this desktop. Only the current user can unlock a locked session.',
    'У демопрофилей общий рабочий стол. Разблокировать сеанс может только текущий пользователь.',
  ],
} as const;
