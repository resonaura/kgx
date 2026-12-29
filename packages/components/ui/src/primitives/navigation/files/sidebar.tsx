/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  NavigationSidebar,
  type NavigationSidebarProps,
  type NavigationSidebarSection,
} from '../sidebar.js';
import { useSay } from '../../provider/language.js';
export type {
  NavigationLocation as FileLocation,
  NavigationSidebarSection as FileSidebarSection,
} from '../sidebar.js';
export interface FileSidebarProps extends NavigationSidebarProps {
  readonly sections: readonly NavigationSidebarSection[];
}
export function FileSidebar(props: FileSidebarProps) {
  const t = useSay();
  return <NavigationSidebar ariaLabel={t('File locations')} {...props} />;
}
