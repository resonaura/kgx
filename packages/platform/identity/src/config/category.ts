/* SPDX-License-Identifier: Apache-2.0. */

/** App categories, with the macOS category type and freedesktop categories each maps to. */
export const CATEGORIES = {
  business: { macos: 'business', linux: ['Office'] },
  'developer-tools': { macos: 'developer-tools', linux: ['Development'] },
  education: { macos: 'education', linux: ['Education'] },
  entertainment: { macos: 'entertainment', linux: ['AudioVideo'] },
  finance: { macos: 'finance', linux: ['Office', 'Finance'] },
  games: { macos: 'games', linux: ['Game'] },
  graphics: { macos: 'graphics-design', linux: ['Graphics'] },
  health: { macos: 'healthcare-fitness', linux: ['Utility'] },
  lifestyle: { macos: 'lifestyle', linux: ['Utility'] },
  music: { macos: 'music', linux: ['AudioVideo', 'Audio'] },
  news: { macos: 'news', linux: ['Network', 'News'] },
  photography: { macos: 'photography', linux: ['Graphics', 'Photography'] },
  productivity: { macos: 'productivity', linux: ['Office'] },
  reference: { macos: 'reference', linux: ['Education'] },
  science: { macos: 'education', linux: ['Education', 'Science'] },
  social: { macos: 'social-networking', linux: ['Network', 'Chat'] },
  utilities: { macos: 'utilities', linux: ['Utility'] },
  video: { macos: 'video', linux: ['AudioVideo', 'Video'] },
} as const satisfies Record<string, { macos: string; linux: readonly string[] }>;

export type AppCategory = keyof typeof CATEGORIES;

export function isCategory(value: string): value is AppCategory {
  return Object.hasOwn(CATEGORIES, value);
}
