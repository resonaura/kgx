/* SPDX-License-Identifier: Apache-2.0. */
import hArrowDown from '@iconify-icons/heroicons/arrow-down';
import hRefresh from '@iconify-icons/heroicons/arrow-path';
import hExternal from '@iconify-icons/heroicons/arrow-top-right-on-square';
import hTrendDown from '@iconify-icons/heroicons/arrow-trending-down';
import hTrendUp from '@iconify-icons/heroicons/arrow-trending-up';
import hArrowUp from '@iconify-icons/heroicons/arrow-up';
import hUpload from '@iconify-icons/heroicons/arrow-up-tray';
import hMenu from '@iconify-icons/heroicons/bars-3';
import hPanelLeft from '@iconify-icons/heroicons/bars-3-bottom-left';
import hCalendar from '@iconify-icons/heroicons/calendar';
import hCheck from '@iconify-icons/heroicons/check';
import hSuccess from '@iconify-icons/heroicons/check-circle';
import hChevronDown from '@iconify-icons/heroicons/chevron-down';
import hChevronLeft from '@iconify-icons/heroicons/chevron-left';
import hChevronRight from '@iconify-icons/heroicons/chevron-right';
import hChevronUp from '@iconify-icons/heroicons/chevron-up';
import hChevronsUD from '@iconify-icons/heroicons/chevron-up-down';
import hCopy from '@iconify-icons/heroicons/clipboard-document';
import hClock from '@iconify-icons/heroicons/clock';
import hSettings from '@iconify-icons/heroicons/cog-6-tooth';
import hBot from '@iconify-icons/heroicons/cpu-chip';
import hFile from '@iconify-icons/heroicons/document';
import hMoreH from '@iconify-icons/heroicons/ellipsis-horizontal';
import hDanger from '@iconify-icons/heroicons/exclamation-circle';
import hWarning from '@iconify-icons/heroicons/exclamation-triangle';
import hEye from '@iconify-icons/heroicons/eye';
import hEyeOff from '@iconify-icons/heroicons/eye-slash';
import hFolder from '@iconify-icons/heroicons/folder';
import hFilter from '@iconify-icons/heroicons/funnel';
import hInfo from '@iconify-icons/heroicons/information-circle';
import hLink from '@iconify-icons/heroicons/link';
import hSearch from '@iconify-icons/heroicons/magnifying-glass';
import hMic from '@iconify-icons/heroicons/microphone';
import hMinus from '@iconify-icons/heroicons/minus';
import hMoon from '@iconify-icons/heroicons/moon';
import hSend from '@iconify-icons/heroicons/paper-airplane';
import hPause from '@iconify-icons/heroicons/pause';
import hPlay from '@iconify-icons/heroicons/play';
import hPlus from '@iconify-icons/heroicons/plus';
import hShare from '@iconify-icons/heroicons/share';
import hSparkles from '@iconify-icons/heroicons/sparkles';
import hVolume2 from '@iconify-icons/heroicons/speaker-wave';
import hStar from '@iconify-icons/heroicons/star';
import hStop from '@iconify-icons/heroicons/stop';
import hSun from '@iconify-icons/heroicons/sun';
import hTrash from '@iconify-icons/heroicons/trash';
import hUser from '@iconify-icons/heroicons/user';
import hWrench from '@iconify-icons/heroicons/wrench';
import hClose from '@iconify-icons/heroicons/x-mark';
import { createIconifyProvider } from '../factories.js';
import type { IconifyIconData, SemanticIconName } from '../types.js';
import { lucideIconProvider } from './core.js';

const HEROICONS_MAP: Readonly<Record<SemanticIconName, IconifyIconData>> = {
  check: hCheck,
  minus: hMinus,
  plus: hPlus,
  close: hClose,
  'chevron-down': hChevronDown,
  'chevron-up': hChevronUp,
  'chevron-left': hChevronLeft,
  'chevron-right': hChevronRight,
  'chevrons-up-down': hChevronsUD,
  'arrow-up': hArrowUp,
  'arrow-down': hArrowDown,
  search: hSearch,
  info: hInfo,
  success: hSuccess,
  warning: hWarning,
  danger: hDanger,
  star: hStar,
  upload: hUpload,
  file: hFile,
  folder: hFolder,
  menu: hMenu,
  'external-link': hExternal,
  'panel-left': hPanelLeft,
  mic: hMic,
  'volume-2': hVolume2,
  play: hPlay,
  pause: hPause,
  stop: hStop,
  copy: hCopy,
  trash: hTrash,
  sparkles: hSparkles,
  bot: hBot,
  user: hUser,
  wrench: hWrench,
  calendar: hCalendar,
  clock: hClock,
  sun: hSun,
  moon: hMoon,
  'more-horizontal': hMoreH,
  'trending-up': hTrendUp,
  'trending-down': hTrendDown,
  eye: hEye,
  'eye-off': hEyeOff,
  filter: hFilter,
  refresh: hRefresh,
  send: hSend,
  settings: hSettings,
  share: hShare,
  link: hLink,
};

export const heroiconsIconProvider = createIconifyProvider({
  id: 'heroicons',
  label: 'Heroicons v2',
  license: 'MIT',
  icons: HEROICONS_MAP,
  fallback: lucideIconProvider,
});
