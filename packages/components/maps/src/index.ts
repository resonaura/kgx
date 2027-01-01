/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { MapView, type MapViewProps } from './view.js';
export {
  mapHost,
  provideMapHost,
  type DrawingBoard,
  type MapHost,
  type MapLibrary,
  type MapScreen,
} from './library.js';
export {
  MapStage,
  MAX_ZOOM,
  MIN_ZOOM,
  type MapCamera,
  type MapHit,
  type MapInsets,
  type MapPoint,
} from './stage/stage.js';
export type { DrawPicture, LoadPicture, MakeBoard } from './stage/pictures.js';
export { composeStyle, type MapDepth, type MapGround, type MapLook } from './style/compose.js';
export { spaceOf } from './style/sky.js';
export {
  NO_OVERLAY,
  type LngLat,
  type MapLine,
  type MapOverlay,
  type MapPin,
  type MapSpot,
} from './style/overlay.js';
export { KIND_INK, kindOf, type KindInk, type PlaceKind } from './places/kinds.js';
export { drawPlaceSign, PLACE_GLYPHS, PLACE_SIGN, type PlaceGlyph } from './places/sign.js';
export { findPlaces, placeAt, type MapPlace, type PlaceQuery } from './services/photon.js';
export {
  findRoutes,
  type MapRoute,
  type RouteAsk,
  type RouteMode,
  type RouteStep,
  type TurnKind,
} from './services/osrm.js';
export { canadaDomesticStops, decodePolyline6, isCanadaPoint } from './services/valhalla.js';
export { drawHighwayShield, resolveShield, type ShieldKind } from './stage/shields.js';
export { MapServiceError, type Ask } from './services/ask.js';
