/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Where all programs are shown: under a field for the search, or over the whole screen. */
export const APPS_VIEWS = ['apps', 'launchpad'] as const;
export type AppsView = (typeof APPS_VIEWS)[number];

/** How they stand under the field. */
export const APPS_LAYOUTS = ['grid', 'list'] as const;
export type AppsLayout = (typeof APPS_LAYOUTS)[number];

/** The picture that goes with a view, by the name that the icons of the system have. */
export const appsIcon = (view: AppsView): string => (view === 'apps' ? 'apps' : 'launchpad');

/** What a person calls it, in the words of the shell. */
export const appsName = (view: AppsView): 'Apps' | 'Launchpad' =>
  view === 'apps' ? 'Apps' : 'Launchpad';
