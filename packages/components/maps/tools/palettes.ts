/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Everything that one look of the map is painted with. */
export interface MapColors {
  readonly land: string;
  readonly town: string;
  readonly water: string;
  readonly park: string;
  readonly wood: string;
  readonly sand: string;
  readonly ice: string;
  readonly campus: string;
  readonly health: string;
  readonly airport: string;
  readonly building: string;
  readonly buildingEdge: string;
  readonly buildingTall: string;
  readonly road: string;
  readonly roadEdge: string;
  readonly major: string;
  readonly majorEdge: string;
  readonly motorway: string;
  readonly motorwayEdge: string;
  readonly path: string;
  readonly rail: string;
  readonly border: string;
  readonly borderSoft: string;
  readonly text: string;
  readonly textSoft: string;
  readonly textRoad: string;
  readonly textWater: string;
  readonly textPark: string;
  readonly halo: string;
}

export const LIGHT: MapColors = {
  land: '#f4f3ef',
  town: '#efede7',
  water: '#a6d8ff',
  park: '#b7eaa3',
  wood: '#9ddb94',
  sand: '#f6ecd0',
  ice: '#fafcff',
  campus: '#efe9dc',
  health: '#f8e6e4',
  airport: '#e6e7ee',
  building: '#e9e7e1',
  buildingEdge: '#dbd8cf',
  buildingTall: '#efede8',
  road: '#ffffff',
  roadEdge: '#dfdcd4',
  major: '#ffffff',
  majorEdge: '#d3cfc5',
  motorway: '#ffdf8f',
  motorwayEdge: '#eebd5a',
  path: '#d8d2c4',
  rail: '#cbc8c0',
  border: '#a29f9a',
  borderSoft: '#c9c5bd',
  text: '#2f2f33',
  textSoft: '#6d6c70',
  textRoad: '#77757a',
  textWater: '#3f86c2',
  textPark: '#4c8b46',
  halo: '#fbfaf7',
};

export const DARK: MapColors = {
  land: '#1f2530',
  town: '#232a37',
  water: '#15294a',
  park: '#1a4937',
  wood: '#153f30',
  sand: '#2f2d2e',
  ice: '#2c3441',
  campus: '#2a2833',
  health: '#3a2632',
  airport: '#262c3b',
  building: '#34364d',
  buildingEdge: '#44475f',
  buildingTall: '#555a78',
  road: '#4b566b',
  roadEdge: '#1a1e26',
  major: '#66718a',
  majorEdge: '#191d25',
  motorway: '#8d98b4',
  motorwayEdge: '#1b202b',
  path: '#4b5163',
  rail: '#3f4656',
  border: '#828ba1',
  borderSoft: '#4b5366',
  text: '#f5f6f9',
  textSoft: '#aeb5c5',
  textRoad: '#c0c6d4',
  textWater: '#7ba6f2',
  textPark: '#6fd18a',
  halo: '#12151c',
};
