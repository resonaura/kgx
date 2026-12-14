/* SPDX-License-Identifier: Apache-2.0. */
import phArrowDown from '@iconify-icons/ph/arrow-down';
import phExternal from '@iconify-icons/ph/arrow-square-out';
import phArrowUp from '@iconify-icons/ph/arrow-up';
import phRefresh from '@iconify-icons/ph/arrows-clockwise';
import phCalendar from '@iconify-icons/ph/calendar';
import phChevronDown from '@iconify-icons/ph/caret-down';
import phChevronLeft from '@iconify-icons/ph/caret-left';
import phChevronRight from '@iconify-icons/ph/caret-right';
import phChevronUp from '@iconify-icons/ph/caret-up';
import phChevronsUD from '@iconify-icons/ph/caret-up-down';
import phCheck from '@iconify-icons/ph/check';
import phSuccess from '@iconify-icons/ph/check-circle';
import phClock from '@iconify-icons/ph/clock';
import phCopy from '@iconify-icons/ph/copy';
import phMoreH from '@iconify-icons/ph/dots-three';
import phEye from '@iconify-icons/ph/eye';
import phEyeOff from '@iconify-icons/ph/eye-slash';
import phFile from '@iconify-icons/ph/file';
import phFolder from '@iconify-icons/ph/folder';
import phFilter from '@iconify-icons/ph/funnel';
import phSettings from '@iconify-icons/ph/gear';
import phInfo from '@iconify-icons/ph/info';
import phLink from '@iconify-icons/ph/link';
import phMenu from '@iconify-icons/ph/list';
import phSearch from '@iconify-icons/ph/magnifying-glass';
import phMic from '@iconify-icons/ph/microphone';
import phMinus from '@iconify-icons/ph/minus';
import phMoon from '@iconify-icons/ph/moon';
import phSend from '@iconify-icons/ph/paper-plane-tilt';
import phPause from '@iconify-icons/ph/pause';
import phPlay from '@iconify-icons/ph/play';
import phPlus from '@iconify-icons/ph/plus';
import phBot from '@iconify-icons/ph/robot';
import phShare from '@iconify-icons/ph/share-network';
import phPanelLeft from '@iconify-icons/ph/sidebar-simple';
import phSparkles from '@iconify-icons/ph/sparkle';
import phVolume2 from '@iconify-icons/ph/speaker-high';
import phStar from '@iconify-icons/ph/star';
import phStop from '@iconify-icons/ph/stop';
import phSun from '@iconify-icons/ph/sun';
import phTrash from '@iconify-icons/ph/trash';
import phTrendDown from '@iconify-icons/ph/trend-down';
import phTrendUp from '@iconify-icons/ph/trend-up';
import phUpload from '@iconify-icons/ph/upload-simple';
import phUser from '@iconify-icons/ph/user';
import phWarning from '@iconify-icons/ph/warning';
import phDanger from '@iconify-icons/ph/warning-circle';
import phWrench from '@iconify-icons/ph/wrench';
import phClose from '@iconify-icons/ph/x';
import { createIconifyProvider } from '../factories.js';
import type { IconifyIconData, SemanticIconName } from '../types.js';
import { lucideIconProvider } from './core.js';

const PHOSPHOR_MAP: Readonly<Record<SemanticIconName, IconifyIconData>> = {
  check: phCheck,
  minus: phMinus,
  plus: phPlus,
  close: phClose,
  'chevron-down': phChevronDown,
  'chevron-up': phChevronUp,
  'chevron-left': phChevronLeft,
  'chevron-right': phChevronRight,
  'chevrons-up-down': phChevronsUD,
  'arrow-up': phArrowUp,
  'arrow-down': phArrowDown,
  search: phSearch,
  info: phInfo,
  success: phSuccess,
  warning: phWarning,
  danger: phDanger,
  star: phStar,
  upload: phUpload,
  file: phFile,
  folder: phFolder,
  menu: phMenu,
  'external-link': phExternal,
  'panel-left': phPanelLeft,
  mic: phMic,
  'volume-2': phVolume2,
  play: phPlay,
  pause: phPause,
  stop: phStop,
  copy: phCopy,
  trash: phTrash,
  sparkles: phSparkles,
  bot: phBot,
  user: phUser,
  wrench: phWrench,
  calendar: phCalendar,
  clock: phClock,
  sun: phSun,
  moon: phMoon,
  'more-horizontal': phMoreH,
  'trending-up': phTrendUp,
  'trending-down': phTrendDown,
  eye: phEye,
  'eye-off': phEyeOff,
  filter: phFilter,
  refresh: phRefresh,
  send: phSend,
  settings: phSettings,
  share: phShare,
  link: phLink,
};

export const phosphorIconProvider = createIconifyProvider({
  id: 'phosphor',
  label: 'Phosphor Icons',
  license: 'MIT',
  icons: PHOSPHOR_MAP,
  fallback: lucideIconProvider,
});
