/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export const shortcuts = {
  'Restore Defaults': ['Restore Defaults', 'Восстановить настройки по умолчанию'],
  'All Applications': ['All Applications', 'Все приложения'],
  'Enable {name}': ['Enable {name}', 'Включить «{name}»'],
  'System & Desktop': ['System & Desktop', 'Система и рабочий стол'],
  'Mission Control & Workspaces': [
    'Mission Control & Workspaces',
    'Mission Control и пространства',
  ],
  'Screenshots & Recording': ['Screenshots & Recording', 'Снимки и запись экрана'],
  'Window Management': ['Window Management', 'Управление окнами'],
  'App Shortcuts': ['App Shortcuts', 'Сочетания для приложений'],
  'Double-click a shortcut pill to record a new key combination. Press Esc to cancel or Backspace to clear.':
    [
      'Double-click a shortcut pill to record a new key combination. Press Esc to cancel or Backspace to clear.',
      'Чтобы изменить сочетание, дважды нажмите его и введите новое. Esc — отмена, Delete — удаление.',
    ],
  'Shortcuts List': ['Shortcuts List', 'Список сочетаний клавиш'],
  'No custom App Shortcuts yet. Click + below to override a menu action.': [
    'No custom App Shortcuts yet. Click + below to override a menu action.',
    'Нет сочетаний для приложений. Нажмите «+», чтобы добавить сочетание для пункта меню.',
  ],
  'No shortcuts in this category.': [
    'No shortcuts in this category.',
    'В этой категории нет сочетаний клавиш.',
  ],
  Application: ['Application', 'Приложение'],
  'Menu Action Title': ['Menu Action Title', 'Название пункта меню'],
  'Menu title or action ID (e.g. Export PDF)': [
    'Menu title or action ID (e.g. Export PDF)',
    'Название пункта меню (например, «Экспортировать PDF»)',
  ],
  'Add App Shortcut': ['Add App Shortcut', 'Добавить сочетание для приложения'],
  'Remove App Shortcut': ['Remove App Shortcut', 'Удалить сочетание для приложения'],
  'Press shortcut…': ['Press shortcut…', 'Введите сочетание…'],
  'Conflicts with {name}': ['Conflicts with {name}', 'Конфликт: {name}'],
  'Recording shortcut. Press new key combination, Escape to cancel, Backspace to clear.': [
    'Recording shortcut. Press new key combination, Escape to cancel, Backspace to clear.',
    'Запись сочетания. Нажмите новое сочетание, Esc для отмены или Delete для удаления.',
  ],
  'Shortcut {keys}. Double-click to edit.': [
    'Shortcut {keys}. Double-click to edit.',
    'Сочетание {keys}. Нажмите дважды, чтобы изменить.',
  ],
  'Show Spotlight Search': ['Show Spotlight Search', 'Показать поиск Spotlight'],
  'App Switcher (Next)': ['App Switcher (Next)', 'Переключение приложений (следующее)'],
  'App Switcher (Previous)': ['App Switcher (Previous)', 'Переключение приложений (предыдущее)'],
  'Force Quit Applications': ['Force Quit Applications', 'Принудительное завершение приложений'],
  'Emoji & Symbols': ['Emoji & Symbols', 'Эмодзи и символы'],
  'Select the previous input source': [
    'Select the previous input source',
    'Выбрать предыдущий источник ввода',
  ],
  'Select the next input source': [
    'Select the next input source',
    'Выбрать следующий источник ввода',
  ],
  'Show Launchpad': ['Show Launchpad', 'Показать Launchpad'],
  'Quit Active Application': ['Quit Active Application', 'Завершить активное приложение'],
  'Mission Control': ['Mission Control', 'Mission Control'],
  'Application Windows': ['Application Windows', 'Окна приложения'],
  'Move Left a Space': ['Move Left a Space', 'Переместиться на одно пространство влево'],
  'Move Right a Space': ['Move Right a Space', 'Переместиться на одно пространство вправо'],
  'Show Desktop': ['Show Desktop', 'Показать рабочий стол'],
  'Save picture of screen as a file': [
    'Save picture of screen as a file',
    'Сохранить снимок экрана как файл',
  ],
  'Copy picture of screen to the clipboard': [
    'Copy picture of screen to the clipboard',
    'Скопировать снимок экрана в буфер обмена',
  ],
  'Save picture of selected area as a file': [
    'Save picture of selected area as a file',
    'Сохранить снимок выбранной области как файл',
  ],
  'Copy picture of selected area to the clipboard': [
    'Copy picture of selected area to the clipboard',
    'Скопировать снимок выбранной области в буфер обмена',
  ],
  'Toggle Window Capture Mode (chord)': [
    'Toggle Window Capture Mode (chord)',
    'Включить режим снимка окна',
  ],
  'Screenshot and recording options': [
    'Screenshot and recording options',
    'Параметры снимка и записи экрана',
  ],
  'Stop Screen Recording': ['Stop Screen Recording', 'Остановить запись экрана'],
  'Tile Window to Left': ['Tile Window to Left', 'Разместить окно слева'],
  'Tile Window to Right': ['Tile Window to Right', 'Разместить окно справа'],
  'Tile Window to Top': ['Tile Window to Top', 'Разместить окно сверху'],
  'Tile Window to Bottom': ['Tile Window to Bottom', 'Разместить окно снизу'],
  'Maximize / Fill Window': ['Maximize / Fill Window', 'Заполнить экран окном'],
  'Center Window': ['Center Window', 'Разместить окно по центру'],
  'Toggle Full Screen': ['Toggle Full Screen', 'Перейти в полноэкранный режим или выйти из него'],
  'Minimize Window': ['Minimize Window', 'Свернуть окно'],
} as const;
