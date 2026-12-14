/* SPDX-License-Identifier: Apache-2.0. */
import {
  ArrowDown,
  ArrowUp,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsUpDown,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Filter,
  Folder,
  Info,
  Link,
  Menu,
  Mic,
  Minus,
  Moon,
  MoreHorizontal,
  PanelLeft,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Share2,
  Sparkles,
  Square,
  Star,
  Sun,
  Trash2,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Upload,
  User,
  Volume2,
  Wrench,
  X,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import msArrowDown from '@iconify-icons/material-symbols/arrow-downward-rounded';
import msArrowUp from '@iconify-icons/material-symbols/arrow-upward-rounded';
import msSparkles from '@iconify-icons/material-symbols/auto-awesome-outline-rounded';
import msWrench from '@iconify-icons/material-symbols/build-outline-rounded';
import msCalendar from '@iconify-icons/material-symbols/calendar-today-outline-rounded';
import msSuccess from '@iconify-icons/material-symbols/check-circle-outline-rounded';
import msCheck from '@iconify-icons/material-symbols/check-rounded';
import msChevronLeft from '@iconify-icons/material-symbols/chevron-left-rounded';
import msChevronRight from '@iconify-icons/material-symbols/chevron-right-rounded';
import msClose from '@iconify-icons/material-symbols/close-rounded';
import msCopy from '@iconify-icons/material-symbols/content-copy-outline-rounded';
import msMoon from '@iconify-icons/material-symbols/dark-mode-outline-rounded';
import msTrash from '@iconify-icons/material-symbols/delete-outline-rounded';
import msFile from '@iconify-icons/material-symbols/description-outline-rounded';
import msPanelLeft from '@iconify-icons/material-symbols/dock-to-left-outline';
import msDanger from '@iconify-icons/material-symbols/error-outline-rounded';
import msFilter from '@iconify-icons/material-symbols/filter-list-rounded';
import msFolder from '@iconify-icons/material-symbols/folder-outline-rounded';
import msInfo from '@iconify-icons/material-symbols/info-outline-rounded';
import msShare from '@iconify-icons/material-symbols/ios-share-rounded';
import msChevronDown from '@iconify-icons/material-symbols/keyboard-arrow-down-rounded';
import msChevronUp from '@iconify-icons/material-symbols/keyboard-arrow-up-rounded';
import msSun from '@iconify-icons/material-symbols/light-mode-outline-rounded';
import msLink from '@iconify-icons/material-symbols/link-rounded';
import msMenu from '@iconify-icons/material-symbols/menu-rounded';
import msMic from '@iconify-icons/material-symbols/mic-outline-rounded';
import msMoreH from '@iconify-icons/material-symbols/more-horiz';
import msExternal from '@iconify-icons/material-symbols/open-in-new-rounded';
import msPause from '@iconify-icons/material-symbols/pause-rounded';
import msUser from '@iconify-icons/material-symbols/person-outline-rounded';
import msPlay from '@iconify-icons/material-symbols/play-arrow-rounded';
import msPlus from '@iconify-icons/material-symbols/add-rounded';
import msRefresh from '@iconify-icons/material-symbols/refresh-rounded';
import msMinus from '@iconify-icons/material-symbols/remove-rounded';
import msClock from '@iconify-icons/material-symbols/schedule-outline-rounded';
import msSearch from '@iconify-icons/material-symbols/search-rounded';
import msSend from '@iconify-icons/material-symbols/send-outline-rounded';
import msSettings from '@iconify-icons/material-symbols/settings-outline-rounded';
import msBot from '@iconify-icons/material-symbols/smart-toy-outline-rounded';
import msStar from '@iconify-icons/material-symbols/star-rounded';
import msStop from '@iconify-icons/material-symbols/stop-rounded';
import msTrendDown from '@iconify-icons/material-symbols/trending-down-rounded';
import msTrendUp from '@iconify-icons/material-symbols/trending-up-rounded';
import msChevronsUD from '@iconify-icons/material-symbols/unfold-more-rounded';
import msUpload from '@iconify-icons/material-symbols/upload-rounded';
import msEyeOff from '@iconify-icons/material-symbols/visibility-off-outline-rounded';
import msEye from '@iconify-icons/material-symbols/visibility-outline-rounded';
import msVolume2 from '@iconify-icons/material-symbols/volume-up-outline-rounded';
import msWarning from '@iconify-icons/material-symbols/warning-outline-rounded';
import type { IconifyIconData, IconProvider, SemanticIconName } from '../types.js';
import { createIconifyProvider } from '../factories.js';

const LUCIDE_MAP: Readonly<Record<SemanticIconName, LucideIcon>> = {
  check: Check,
  minus: Minus,
  plus: Plus,
  close: X,
  'chevron-down': ChevronDown,
  'chevron-up': ChevronUp,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'chevrons-up-down': ChevronsUpDown,
  'arrow-up': ArrowUp,
  'arrow-down': ArrowDown,
  search: Search,
  info: Info,
  success: CheckCircle2,
  warning: TriangleAlert,
  danger: XCircle,
  star: Star,
  upload: Upload,
  file: FileText,
  folder: Folder,
  menu: Menu,
  'external-link': ExternalLink,
  'panel-left': PanelLeft,
  mic: Mic,
  'volume-2': Volume2,
  play: Play,
  pause: Pause,
  stop: Square,
  copy: Copy,
  trash: Trash2,
  sparkles: Sparkles,
  bot: Bot,
  user: User,
  wrench: Wrench,
  calendar: Calendar,
  clock: Clock,
  sun: Sun,
  moon: Moon,
  'more-horizontal': MoreHorizontal,
  'trending-up': TrendingUp,
  'trending-down': TrendingDown,
  eye: Eye,
  'eye-off': EyeOff,
  filter: Filter,
  refresh: RefreshCw,
  send: Send,
  settings: Settings,
  share: Share2,
  link: Link,
};

export const lucideIconProvider: IconProvider = {
  id: 'lucide',
  label: 'Lucide Icons',
  license: 'ISC',
  resolve(name: string) {
    return (LUCIDE_MAP as Readonly<Record<string, LucideIcon | undefined>>)[name];
  },
};

const MATERIAL_MAP: Readonly<Record<SemanticIconName, IconifyIconData>> = {
  check: msCheck,
  minus: msMinus,
  plus: msPlus,
  close: msClose,
  'chevron-down': msChevronDown,
  'chevron-up': msChevronUp,
  'chevron-left': msChevronLeft,
  'chevron-right': msChevronRight,
  'chevrons-up-down': msChevronsUD,
  'arrow-up': msArrowUp,
  'arrow-down': msArrowDown,
  search: msSearch,
  info: msInfo,
  success: msSuccess,
  warning: msWarning,
  danger: msDanger,
  star: msStar,
  upload: msUpload,
  file: msFile,
  folder: msFolder,
  menu: msMenu,
  'external-link': msExternal,
  'panel-left': msPanelLeft,
  mic: msMic,
  'volume-2': msVolume2,
  play: msPlay,
  pause: msPause,
  stop: msStop,
  copy: msCopy,
  trash: msTrash,
  sparkles: msSparkles,
  bot: msBot,
  user: msUser,
  wrench: msWrench,
  calendar: msCalendar,
  clock: msClock,
  sun: msSun,
  moon: msMoon,
  'more-horizontal': msMoreH,
  'trending-up': msTrendUp,
  'trending-down': msTrendDown,
  eye: msEye,
  'eye-off': msEyeOff,
  filter: msFilter,
  refresh: msRefresh,
  send: msSend,
  settings: msSettings,
  share: msShare,
  link: msLink,
};

export const materialSymbolsIconProvider: IconProvider = createIconifyProvider({
  id: 'material-symbols',
  label: 'Material Symbols',
  license: 'Apache-2.0',
  icons: MATERIAL_MAP,
  fallback: lucideIconProvider,
});
