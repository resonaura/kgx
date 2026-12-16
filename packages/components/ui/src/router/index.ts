/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

export {
  formatLocation,
  matchRoutePath,
  normalizePathname,
  parseLocationInput,
  parseSearch,
  stringifySearch,
  updateSearch,
  type ParsedRouteLocation,
  type RouteMatch,
  type RouteTo,
  type RouterLocation,
} from './location.js';

export {
  BrowserRouterHistory,
  createBrowserHistory,
  createMemoryHistory,
  createPlatformHistory,
  getDefaultWebStorage,
  MemoryRouterHistory,
  type AnyRouterStorage,
  type AsyncRouterStorage,
  type BrowserHistoryOptions,
  type HistoryChangeEvent,
  type HistoryListener,
  type MemoryHistoryOptions,
  type PlatformHistoryOptions,
  type RouterAction,
  type RouterHistory,
  type RouterStorage,
} from './history.js';

export {
  createRouter,
  KgxRouter,
  type RouterNavigateOptions,
  type RouterOptions,
} from './router.js';

export {
  RouterProvider,
  useLocation,
  useNavigate,
  useOptionalRouter,
  useRouter,
  useSearchParams,
} from './context.js';

export {
  Route,
  RouterOutlet,
  Routes,
  useMatch,
  useParams,
  useRouteOutlet,
  type RouteProps,
} from './routing.js';

export { RouterLink, type RouterLinkProps } from './link.js';
