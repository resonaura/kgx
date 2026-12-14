/* SPDX-License-Identifier: Apache-2.0. */
import tArrowDown from '@iconify-icons/tabler/arrow-down';
import tArrowUp from '@iconify-icons/tabler/arrow-up';
import tWarning from '@iconify-icons/tabler/alert-triangle';
import tDanger from '@iconify-icons/tabler/alert-circle';
import tCalendar from '@iconify-icons/tabler/calendar';
import tCheck from '@iconify-icons/tabler/check';
import tChevronDown from '@iconify-icons/tabler/chevron-down';
import tChevronLeft from '@iconify-icons/tabler/chevron-left';
import tChevronRight from '@iconify-icons/tabler/chevron-right';
import tChevronUp from '@iconify-icons/tabler/chevron-up';
import tSuccess from '@iconify-icons/tabler/circle-check';
import tClock from '@iconify-icons/tabler/clock';
import tCopy from '@iconify-icons/tabler/copy';
import tMoreH from '@iconify-icons/tabler/dots';
import tExternal from '@iconify-icons/tabler/external-link';
import tEye from '@iconify-icons/tabler/eye';
import tEyeOff from '@iconify-icons/tabler/eye-off';
import tFile from '@iconify-icons/tabler/file';
import tFilter from '@iconify-icons/tabler/filter';
import tFolder from '@iconify-icons/tabler/folder';
import tInfo from '@iconify-icons/tabler/info-circle';
import tPanelLeft from '@iconify-icons/tabler/layout-sidebar';
import tLink from '@iconify-icons/tabler/link';
import tMenu from '@iconify-icons/tabler/menu-2';
import tMic from '@iconify-icons/tabler/microphone';
import tMinus from '@iconify-icons/tabler/minus';
import tMoon from '@iconify-icons/tabler/moon';
import tPause from '@iconify-icons/tabler/player-pause';
import tPlay from '@iconify-icons/tabler/player-play';
import tStop from '@iconify-icons/tabler/player-stop';
import tPlus from '@iconify-icons/tabler/plus';
import tRefresh from '@iconify-icons/tabler/refresh';
import tBot from '@iconify-icons/tabler/robot';
import tSearch from '@iconify-icons/tabler/search';
import tChevronsUD from '@iconify-icons/tabler/selector';
import tSend from '@iconify-icons/tabler/send';
import tSettings from '@iconify-icons/tabler/settings';
import tShare from '@iconify-icons/tabler/share';
import tSparkles from '@iconify-icons/tabler/sparkles';
import tStar from '@iconify-icons/tabler/star';
import tSun from '@iconify-icons/tabler/sun';
import tWrench from '@iconify-icons/tabler/tool';
import tTrash from '@iconify-icons/tabler/trash';
import tTrendDown from '@iconify-icons/tabler/trending-down';
import tTrendUp from '@iconify-icons/tabler/trending-up';
import tUpload from '@iconify-icons/tabler/upload';
import tUser from '@iconify-icons/tabler/user';
import tVolume2 from '@iconify-icons/tabler/volume';
import tClose from '@iconify-icons/tabler/x';
import { createIconifyProvider } from '../factories.js';
import type { IconifyIconData, SemanticIconName } from '../types.js';
import { lucideIconProvider } from './core.js';

const TABLER_MAP: Readonly<Record<SemanticIconName, IconifyIconData>> = {
  check: tCheck,
  minus: tMinus,
  plus: tPlus,
  close: tClose,
  'chevron-down': tChevronDown,
  'chevron-up': tChevronUp,
  'chevron-left': tChevronLeft,
  'chevron-right': tChevronRight,
  'chevrons-up-down': tChevronsUD,
  'arrow-up': tArrowUp,
  'arrow-down': tArrowDown,
  search: tSearch,
  info: tInfo,
  success: tSuccess,
  warning: tWarning,
  danger: tDanger,
  star: tStar,
  upload: tUpload,
  file: tFile,
  folder: tFolder,
  menu: tMenu,
  'external-link': tExternal,
  'panel-left': tPanelLeft,
  mic: tMic,
  'volume-2': tVolume2,
  play: tPlay,
  pause: tPause,
  stop: tStop,
  copy: tCopy,
  trash: tTrash,
  sparkles: tSparkles,
  bot: tBot,
  user: tUser,
  wrench: tWrench,
  calendar: tCalendar,
  clock: tClock,
  sun: tSun,
  moon: tMoon,
  'more-horizontal': tMoreH,
  'trending-up': tTrendUp,
  'trending-down': tTrendDown,
  eye: tEye,
  'eye-off': tEyeOff,
  filter: tFilter,
  refresh: tRefresh,
  send: tSend,
  settings: tSettings,
  share: tShare,
  link: tLink,
};

export const tablerIconProvider = createIconifyProvider({
  id: 'tabler',
  label: 'Tabler Icons',
  license: 'MIT',
  icons: TABLER_MAP,
  fallback: lucideIconProvider,
});
