/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What a place is for, as far as a map tells it by a colour and a sign. */
export type PlaceKind =
  | 'food'
  | 'cafe'
  | 'bar'
  | 'shop'
  | 'grocery'
  | 'park'
  | 'transit'
  | 'train'
  | 'airport'
  | 'ferry'
  | 'culture'
  | 'stage'
  | 'sight'
  | 'health'
  | 'school'
  | 'library'
  | 'hotel'
  | 'money'
  | 'faith'
  | 'office'
  | 'sport'
  | 'parking'
  | 'fuel'
  | 'post'
  | 'place';

/** Two colours of a sign, top and bottom, and that of its name on a light and on a dark map. */
export interface KindInk {
  readonly from: string;
  readonly to: string;
  readonly light: string;
  readonly dark: string;
}

const ORANGE: KindInk = { from: '#ffa04d', to: '#f5792a', light: '#c65a10', dark: '#ffab66' };
const YELLOW: KindInk = { from: '#f8c83c', to: '#e5a413', light: '#97690a', dark: '#f5cf62' };
const GREEN: KindInk = { from: '#5ed17a', to: '#2fae52', light: '#22803c', dark: '#76d98d' };
const BLUE: KindInk = { from: '#57aefc', to: '#2784ef', light: '#1a68c4', dark: '#7fc0ff' };
const PINK: KindInk = { from: '#fb84b4', to: '#e94f8d', light: '#bf2f6a', dark: '#ff9dc3' };
const RED: KindInk = { from: '#ff7b72', to: '#ec4840', light: '#c12f28', dark: '#ff938b' };
const BROWN: KindInk = { from: '#c79d77', to: '#a67a51', light: '#7f5833', dark: '#dcb48f' };
const VIOLET: KindInk = { from: '#a692f8', to: '#7f68e8', light: '#5e47c4', dark: '#bcabff' };
const GREY: KindInk = { from: '#a5a9b4', to: '#7f8491', light: '#5b5f6b', dark: '#c0c4cf' };
const CYAN: KindInk = { from: '#55cdd9', to: '#22a3b5', light: '#127988', dark: '#7bdbe5' };

export const KIND_INK: Readonly<Record<PlaceKind, KindInk>> = {
  food: ORANGE,
  cafe: ORANGE,
  bar: ORANGE,
  shop: YELLOW,
  grocery: YELLOW,
  park: GREEN,
  transit: BLUE,
  train: BLUE,
  airport: BLUE,
  ferry: BLUE,
  culture: PINK,
  stage: PINK,
  sight: VIOLET,
  health: RED,
  school: BROWN,
  library: BROWN,
  hotel: VIOLET,
  money: GREY,
  faith: GREY,
  office: GREY,
  sport: CYAN,
  parking: BLUE,
  fuel: BLUE,
  post: GREY,
  place: GREY,
};

/** The words of OpenStreetMap, of the tiles and of the search, by the kind they mean. */
const WORDS: Readonly<Partial<Record<PlaceKind, string>>> = {
  food: 'restaurant fast_food food_court pizza biergarten',
  cafe: 'cafe bakery ice_cream coffee tea confectionery pastry',
  bar: 'bar beer pub nightclub alcohol_shop wine',
  grocery: 'grocery supermarket convenience greengrocer butcher marketplace deli',
  shop: 'shop mall department_store clothing_store clothes shoes jewelry music furniture electronics gift books hairdresser beauty laundry florist toys hardware doityourself mobile_phone',
  park: 'park garden golf golf_course zoo campsite camp_site nature_reserve national_park wood forest playground dog_park picnic_site',
  transit: 'bus bus_stop bus_station tram_stop tram platform stop_position subway subway_entrance',
  train: 'rail railway station halt train_station light_rail',
  airport: 'airport aerodrome terminal helipad',
  ferry: 'ferry ferry_terminal harbor marina',
  culture: 'museum art_gallery gallery artwork arts_centre',
  stage: 'theatre cinema music_venue concert_hall casino',
  sight:
    'attraction castle monument memorial viewpoint tower theme_park aquarium ruins archaeological_site fountain information',
  health: 'hospital pharmacy doctors dentist clinic veterinary',
  school: 'school college university kindergarten',
  library: 'library',
  hotel: 'lodging hotel motel hostel guest_house apartment bed_and_breakfast',
  money: 'bank atm bureau_de_change',
  faith: 'place_of_worship church cathedral mosque synagogue temple cemetery grave_yard monastery',
  office:
    'office town_hall townhall police fire_station courthouse embassy government prison community_centre',
  sport: 'stadium sports_centre swimming swimming_pool swimming_area pitch fitness_centre ice_rink',
  parking: 'parking car bicycle_rental car_rental charging_station',
  fuel: 'fuel',
  post: 'post post_office',
};

const isKind = (value: string): value is PlaceKind => Object.hasOwn(KIND_INK, value);

/** Every known word with its kind. */
export const KIND_WORDS: readonly (readonly [string, PlaceKind])[] = Object.entries(WORDS).flatMap(
  ([kind, words]) =>
    isKind(kind) && words ? words.split(' ').map((word) => [word, kind] as const) : [],
);
const BY_WORD: ReadonlyMap<string, PlaceKind> = new Map(KIND_WORDS);

/** The kind of the first word that is known. */
export function kindOf(...words: readonly (string | undefined)[]): PlaceKind {
  for (const word of words) {
    const kind = word === undefined ? undefined : BY_WORD.get(word);
    if (kind) return kind;
  }
  return 'place';
}
