/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Central configurable brand token for the YuzuOS software store.
 * Defaults to "App Store" for macOS ergonomic parity and can be renamed globally in one line.
 */
export const STORE_APP_NAME = 'App Store';

export const appStoreWords = {
  'App Store': [STORE_APP_NAME, 'App Store'],
  storeDiscover: ['Discover', 'Обзор'],
  storeCreate: ['Create', 'Творчество'],
  storeWork: ['Work', 'Работа'],
  storePlay: ['Play', 'Игры'],
  storeDevelop: ['Develop', 'Разработка'],
  storeCategories: ['Categories', 'Категории'],
  storeUpdates: ['Updates', 'Обновления'],
  storeInstalled: ['Account & Installed', 'Установлено'],
  storeSearch: ['Search apps, recipes, or .exe tools…', 'Поиск приложений и рецептов…'],
  storeGet: ['Get', 'Загрузить'],
  storeOpen: ['Open', 'Открыть'],
  storeUpdate: ['Update', 'Обновить'],
  storeUpdateAll: ['Update All', 'Обновить все'],
  storeRemove: ['Remove', 'Удалить'],
  storeInstallSource: ['Source', 'Источник'],
  storeCompatibility: ['Compatibility', 'Совместимость'],
  storeRatingsReviews: ['Ratings & Reviews', 'Оценки и отзывы'],
  storeWriteReview: ['Write a Review', 'Написать отзыв'],
  storeScreenshots: ['Preview', 'Снимки экрана'],
  storeWhatsNew: ['What’s New', 'Что нового'],
  storePermissions: ['App Privacy & Permissions', 'Разрешения и конфиденциальность'],
  storeRunExe: ['Run Windows .exe / .msi…', 'Запустить Windows .exe / .msi…'],
  storeNixSnippet: ['Copy Declarative NixOS Snippet', 'Скопировать сниппет NixOS'],
  storeOsUpdatesLink: [
    'Looking for OS, Kernel, Driver, or Firmware updates?',
    'Ищете обновления ОС, ядра, драйверов или прошивок?',
  ],
  storeOpenSoftwareUpdate: [
    'Open Software Update in Settings',
    'Открыть Обновление ПО в Настройках',
  ],
  softwareUpdateCheck: ['Check for Updates', 'Проверить обновления'],
  softwareUpdateNow: ['Update Now', 'Обновить сейчас'],
  softwareUpdateAuto: ['Automatically check for updates', 'Автоматически проверять обновления'],
  softwareUpdateChannel: ['YuzuOS Release Channel', 'Канал обновлений YuzuOS'],
} as const;
