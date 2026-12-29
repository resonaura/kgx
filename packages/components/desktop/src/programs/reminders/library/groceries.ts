/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../../../locale/messages.js';

/** The shelves of a shop in the order in which one passes them, with how their goods begin. */
const SHELVES: readonly (readonly [id: string, name: Message, goods: string])[] = [
  [
    'produce',
    'Produce',
    'apple|avocado|banana|basil|berr|broccoli|cabbage|carrot|cauliflower|celery|cherr|cilantro|corn|cucumber|dill|eggplant|garlic|ginger|grape|kale|kiwi|leek|lemon|lettuce|lime|mango|melon|mint|mushroom|onion|orange|parsley|peach|pear|pepper|pineapple|plum|potato|pumpkin|radish|salad|spinach|strawberr|blueberr|raspberr|tomato|zucchini|ябло|яблук|авокадо|банан|базилик|базилік|брокколи|броколі|капуст|морков|моркв|сельдере|селера|вишн|черешн|кинз|кукуруз|кукурудз|огур|огір|укроп|кріп|кроп|баклажан|чеснок|часник|имбир|імбир|виноград|киви|ківі|лимон|лайм|манго|дын|дин|арбуз|кавун|мят|м’ят|гриб|шампиньон|печериц|лук|цибул|апельсин|мандарин|петрушк|персик|груш|болгарский перец|перец болгарский|ананас|слив|картош|картоп|тыкв|гарбуз|редис|салат|шпинат|клубник|полуниц|ягод|ягід|малин|голубик|помидор|помідор|томат|кабач|зелень',
  ],
  [
    'bakery',
    'Bakery',
    'bagel|baguette|bread|bun|cake|croissant|muffin|pita|roll|toast|tortilla|хлеб|хліб|батон|булк|булоч|багет|круассан|круасан|лаваш|торт|пирог|пиріг|пит|тортиль',
  ],
  [
    'dairy',
    'Dairy & Eggs',
    'butter|cheese|cottage|cream|egg|kefir|milk|yogh|yogurt|сливочное масло|вершкове масло|масло сливочное|сыр|сир|творог|сметан|сливк|вершк|яйц|яєц|кефир|кефір|молок|йогурт|ряженк|ряжанк|моцарелл',
  ],
  [
    'meat',
    'Meat',
    'bacon|beef|chicken|ham|lamb|meat|pork|salami|sausage|steak|turkey|бекон|говядин|яловичин|куриц|курк|куриное|куряч|ветчин|шинк|баранин|мяс|м’яс|свинин|колбас|ковбас|сосиск|стейк|индейк|індич|фарш|фарш',
  ],
  [
    'seafood',
    'Seafood',
    'crab|fish|mussel|salmon|shrimp|tuna|краб|рыб|риб|миди|мідії|лосос|семг|сёмг|кревет|тунец|тунец|тунець|икр|ікр',
  ],
  [
    'frozen',
    'Frozen Foods',
    'frozen|ice cream|ice|pizza|заморож|морожен|морозив|лёд|лед|лід|пицц|піц|пельмен|вареник',
  ],
  [
    'drinks',
    'Beverages',
    'beer|coffee|cola|juice|lemonade|soda|tea|water|wine|пиво|кофе|кава|каву|кол[аыу]|сок|сік|лимонад|чай|вод[аыу]|минералк|вино|квас|какао',
  ],
  [
    'snacks',
    'Snacks & Candy',
    'candy|chips|chocolate|cookie|cracker|gum|nut|popcorn|конфет|цукерк|чипс|шоколад|печен|крекер|жвачк|жуйк|орех|горіх|попкорн|вафл|зефир',
  ],
  [
    'pantry',
    'Pantry',
    'bean|cereal|flour|honey|jam|ketchup|lentil|mayo|mustard|noodle|oat|oil|pasta|rice|salt|sauce|soy|spaghetti|spice|sugar|syrup|vinegar|фасол|квасол|хлопь|пластівц|мук|борошн|мёд|мед|варень|кетчуп|чечев|сочевиц|майонез|горчиц|гірчиц|лапш|локшин|овсян|вівсян|масл|олі[яю]|макарон|паст[ауы]|рис|сол[ьи]|сіль|соус|спагетти|специ|спеці|приправ|сахар|цук[ое]р|уксус|оцет|гречк|круп|консерв',
  ],
  [
    'household',
    'Household Items',
    'battery|bulb|cleaner|detergent|foil|napkin|paper|sponge|towel|trash bag|батарейк|лампочк|моющ|мийн|порошок|фольг|салфетк|серветк|бумаг|папір|губк|полотенц|рушник|пакет|мешки для мусора|средство|засіб',
  ],
  [
    'care',
    'Personal Care',
    'deodorant|floss|lotion|razor|shampoo|soap|sunscreen|toothbrush|toothpaste|дезодорант|зубн|лосьон|бритв|шампун|мыло|мило|крем|ватн|пластыр|пластир',
  ],
];
const PREFIX = 'grocery:';

const BY = SHELVES.map(
  ([id, , goods]) => [id, new RegExp(`(?<![\\p{L}])(?:${goods})`, 'iu')] as const,
);

/** Where goods stand in a shop; null for what nobody knows. */
export function shelfOf(title: string): string | null {
  // The last words mean more: a milk chocolate is no milk.
  let best: { readonly id: string; readonly at: number } | null = null;
  for (const [id, goods] of BY) {
    const at = goods.exec(title)?.index;
    if (at !== undefined && (best === null || at > best.at)) best = { id, at };
  }
  return best === null ? null : `${PREFIX}${best.id}`;
}

/** The name of a shelf, which is said in the language of the person; null of any other section. */
export const shelfName = (section: string): Message | null =>
  section.startsWith(PREFIX)
    ? (SHELVES.find(([id]) => id === section.slice(PREFIX.length))?.[1] ?? null)
    : null;

const placeOf = (section: string): number =>
  SHELVES.findIndex(([id]) => `${PREFIX}${id}` === section);
/** Shelves in the order of the shop, and the sections of the person after them. */
export const byShelf = (a: string, b: string): number => {
  const [one, two] = [placeOf(a), placeOf(b)];
  return (one < 0 ? SHELVES.length : one) - (two < 0 ? SHELVES.length : two);
};
