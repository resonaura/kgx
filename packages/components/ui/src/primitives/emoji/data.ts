/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SemanticIconName } from '../icons/types.js';

export type EmojiCategoryId =
  | 'recent'
  | 'smileys'
  | 'people'
  | 'animals'
  | 'food'
  | 'travel'
  | 'activities'
  | 'objects'
  | 'symbols'
  | 'flags';

export type SkinToneId = 'none' | 'light' | 'medium-light' | 'medium' | 'medium-dark' | 'dark';

export interface SkinToneSpec {
  readonly id: SkinToneId;
  readonly label: string;
  readonly modifier: string;
  readonly swatch: string;
}

export const SKIN_TONES: readonly SkinToneSpec[] = [
  { id: 'none', label: 'Default', modifier: '', swatch: '#ffd23f' },
  { id: 'light', label: 'Light', modifier: '\u{1F3FB}', swatch: '#f9d8c0' },
  { id: 'medium-light', label: 'Medium-Light', modifier: '\u{1F3FC}', swatch: '#e5b892' },
  { id: 'medium', label: 'Medium', modifier: '\u{1F3FD}', swatch: '#c68e62' },
  { id: 'medium-dark', label: 'Medium-Dark', modifier: '\u{1F3FE}', swatch: '#96613d' },
  { id: 'dark', label: 'Dark', modifier: '\u{1F3FF}', swatch: '#593b2b' },
];

export interface EmojiCategoryMeta {
  readonly id: EmojiCategoryId;
  readonly label: string;
  readonly icon: SemanticIconName;
}

export const EMOJI_CATEGORIES: readonly EmojiCategoryMeta[] = [
  { id: 'recent', label: 'Frequently Used', icon: 'clock' },
  { id: 'smileys', label: 'Smileys & Emotion', icon: 'sparkles' },
  { id: 'people', label: 'People & Body', icon: 'user' },
  { id: 'animals', label: 'Animals & Nature', icon: 'sun' },
  { id: 'food', label: 'Food & Drink', icon: 'flame' },
  { id: 'travel', label: 'Travel & Places', icon: 'globe' },
  { id: 'activities', label: 'Activities', icon: 'star' },
  { id: 'objects', label: 'Objects', icon: 'package' },
  { id: 'symbols', label: 'Symbols', icon: 'tags' },
  { id: 'flags', label: 'Flags', icon: 'compass' },
];

export interface EmojiItem {
  readonly emoji: string;
  readonly name: string;
  readonly category: Exclude<EmojiCategoryId, 'recent'>;
  readonly keywords: readonly string[];
  readonly hasTone?: boolean;
}

type RawEntry = readonly [string, string, string, boolean?];

function expand(
  category: Exclude<EmojiCategoryId, 'recent'>,
  rows: readonly RawEntry[],
): readonly EmojiItem[] {
  return rows.map(([emoji, name, kw, hasTone]) => ({
    emoji,
    name,
    category,
    keywords: kw.split(' ').filter(Boolean),
    ...(hasTone ? { hasTone: true } : {}),
  }));
}

export const EMOJI_ITEMS: readonly EmojiItem[] = [
  ...expand('smileys', [
    ['😀', 'Grinning Face', 'smile happy grin радость улыбка смайл'],
    ['😃', 'Grinning Face with Big Eyes', 'smile joy happy улыбка радость'],
    ['😄', 'Grinning Face with Smiling Eyes', 'smile laugh happy смех'],
    ['😁', 'Beaming Face', 'grin teeth happy улыбка'],
    ['😆', 'Grinning Squinting Face', 'laugh haha xd смех'],
    ['😅', 'Grinning Face with Sweat', 'nervous relief haha пот'],
    ['🤣', 'Rolling on the Floor Laughing', 'rofl lol laugh ржач смех'],
    ['😂', 'Face with Tears of Joy', 'lol cry laugh слезы смех'],
    ['🙂', 'Slightly Smiling Face', 'smile ok fine улыбка'],
    ['🙃', 'Upside-Down Face', 'silly sarcasm перевернутый'],
    ['😉', 'Winking Face', 'wink flirt подмигивание'],
    ['😊', 'Smiling Face with Smiling Eyes', 'blush warm cute мило'],
    ['😇', 'Smiling Face with Halo', 'angel innocent ангел'],
    ['🥰', 'Smiling Face with Hearts', 'love adore affection любовь'],
    ['😍', 'Heart Eyes', 'love crush adore влюблен'],
    ['🤩', 'Star-Struck', 'wow excited star восторг звезда'],
    ['😘', 'Face Blowing a Kiss', 'kiss love поцелуй'],
    ['😋', 'Face Savoring Food', 'yum delicious tasty вкусно'],
    ['😛', 'Face with Tongue', 'tongue playful язык'],
    ['😜', 'Winking Face with Tongue', 'crazy joke wink шутка'],
    ['🤪', 'Zany Face', 'goofy wild crazy безумие'],
    ['🤨', 'Face with Raised Eyebrow', 'skeptic sus doubt сомнение'],
    ['🧐', 'Face with Monocle', 'inspect think classy анализ'],
    ['🤓', 'Nerd Face', 'geek glasses smart ботан очки'],
    ['😎', 'Smiling Face with Sunglasses', 'cool shades крутой очки'],
    ['🥸', 'Disguised Face', 'incognito mustache маскировка'],
    ['🥳', 'Partying Face', 'party celebrate birthday праздник'],
    ['😏', 'Smirking Face', 'smirk sly ухмылка'],
    ['😒', 'Unamused Face', 'meh bored скучно'],
    ['😞', 'Disappointed Face', 'sad грусть'],
    ['😔', 'Pensive Face', 'sad thoughtful грустно'],
    ['😟', 'Worried Face', 'anxious worry тревога'],
    ['😕', 'Confused Face', 'confused hmm непонятно'],
    ['😣', 'Persevering Face', 'struggle pain'],
    ['😖', 'Confounded Face', 'frustrated'],
    ['😫', 'Tired Face', 'exhausted устал'],
    ['🥺', 'Pleading Face', 'please puppy eyes пожалуйста'],
    ['😢', 'Crying Face', 'tear sad плач'],
    ['😭', 'Loudly Crying Face', 'sob cry sad рыдание'],
    ['😤', 'Face with Steam From Nose', 'triumph huff пар'],
    ['😠', 'Angry Face', 'mad angry злость'],
    ['😡', 'Enraged Face', 'furious rage ярость'],
    ['🤬', 'Face with Symbols on Mouth', 'curse swear мат'],
    ['🤯', 'Exploding Head', 'mindblown shock взрыв мозга'],
    ['😳', 'Flushed Face', 'embarrassed shy смущение'],
    ['🥵', 'Hot Face', 'heat sweat жарко'],
    ['🥶', 'Cold Face', 'freeze winter холодно'],
    ['😱', 'Face Screaming in Fear', 'scream horror страх'],
    ['😨', 'Fearful Face', 'scared испуг'],
    ['🤔', 'Thinking Face', 'think hmm idea думаю мысль'],
    ['🤫', 'Shushing Face', 'quiet secret тихо секрет'],
    ['🤭', 'Face with Hand Over Mouth', 'oops giggle хихи'],
    ['🫡', 'Saluting Face', 'salute respect честь'],
    ['🫠', 'Melting Face', 'melt awkward таю'],
    ['😶', 'Face Without Mouth', 'silent speechless молчу'],
    ['😐', 'Neutral Face', 'neutral pokerface'],
    ['😑', 'Expressionless Face', 'blank'],
    ['😬', 'Grimacing Face', 'awkward cringe кринж'],
    ['🙄', 'Face with Rolling Eyes', 'eyeroll whatever закатил глаза'],
    ['😴', 'Sleeping Face', 'sleep zzz сон сплю'],
    ['🤒', 'Face with Thermometer', 'sick fever болею'],
    ['🤮', 'Face Vomiting', 'sick gross'],
    ['🤠', 'Cowboy Hat Face', 'cowboy ковбой'],
    ['👻', 'Ghost', 'halloween spooky призрак'],
    ['💀', 'Skull', 'dead skeleton череп'],
    ['👽', 'Alien', 'ufo space инопланетянин'],
    ['🤖', 'Robot', 'ai bot tech робот'],
    ['👾', 'Alien Monster', 'game retro arcade игра'],
    ['💩', 'Pile of Poo', 'poop funny'],
    ['❤️', 'Red Heart', 'love heart сердце любовь'],
    ['🧡', 'Orange Heart', 'heart orange сердце'],
    ['💛', 'Yellow Heart', 'heart yellow сердце'],
    ['💚', 'Green Heart', 'heart green сердце'],
    ['🩵', 'Light Blue Heart', 'heart cyan сердце'],
    ['💙', 'Blue Heart', 'heart blue сердце'],
    ['💜', 'Purple Heart', 'heart purple сердце'],
    ['🖤', 'Black Heart', 'heart black сердце'],
    ['🤍', 'White Heart', 'heart white сердце'],
    ['💔', 'Broken Heart', 'heartbreak sad разбитое сердце'],
    ['💖', 'Sparkling Heart', 'love sparkle сердце'],
    ['💯', 'Hundred Points', '100 perfect score сто'],
    ['💥', 'Collision', 'boom bang взрыв'],
    ['💬', 'Speech Balloon', 'chat message чат сообщение'],
  ]),
  ...expand('people', [
    ['👋', 'Waving Hand', 'hello hi bye привет пока', true],
    ['🤚', 'Raised Back of Hand', 'hand stop рука', true],
    ['✋', 'Raised Hand', 'stop highfive рука стоп', true],
    ['👌', 'OK Hand', 'ok nice good окей', true],
    ['🤌', 'Pinched Fingers', 'italian chef kiss', true],
    ['✌️', 'Victory Hand', 'peace v victory мир победа', true],
    ['🤞', 'Crossed Fingers', 'luck hope удача', true],
    ['🫰', 'Hand with Index Finger and Thumb Crossed', 'money snap heart', true],
    ['🤟', 'Love-You Gesture', 'love rock', true],
    ['🤘', 'Sign of the Horns', 'rock metal рок', true],
    ['👈', 'Backhand Index Pointing Left', 'left arrow влево', true],
    ['👉', 'Backhand Index Pointing Right', 'right arrow вправо', true],
    ['👆', 'Backhand Index Pointing Up', 'up arrow вверх', true],
    ['👇', 'Backhand Index Pointing Down', 'down arrow вниз', true],
    ['👍', 'Thumbs Up', 'like yes good класс лайк', true],
    ['👎', 'Thumbs Down', 'dislike no bad дизлайк', true],
    ['✊', 'Raised Fist', 'power punch кулак', true],
    ['👊', 'Oncoming Fist', 'bump bro удар', true],
    ['👏', 'Clapping Hands', 'applause bravo аплодисменты', true],
    ['🙌', 'Raising Hands', 'hooray celebrate ура', true],
    ['🫶', 'Heart Hands', 'love heart руки сердце', true],
    ['🤝', 'Handshake', 'deal agree рукопожатие'],
    ['🙏', 'Folded Hands', 'please thanks pray спасибо пожалуйста', true],
    ['✍️', 'Writing Hand', 'write note писать', true],
    ['💪', 'Flexed Biceps', 'strong gym muscle сила', true],
    ['👀', 'Eyes', 'look watch see глаза'],
    ['🧠', 'Brain', 'smart mind think мозг'],
    ['🧑‍💻', 'Technologist', 'developer code engineer программист код', true],
    ['🧑‍🎨', 'Artist', 'design paint art художник дизайн', true],
    ['🧑‍🚀', 'Astronaut', 'space rocket космонавт', true],
    ['🧑‍🔬', 'Scientist', 'lab research science ученый', true],
    ['🧑‍🍳', 'Cook', 'chef food повар', true],
    ['💃', 'Woman Dancing', 'dance party танец', true],
    ['🕺', 'Man Dancing', 'dance disco танец', true],
    ['🏃', 'Person Running', 'run sport fast бег', true],
    ['🧘', 'Person in Lotus Position', 'yoga calm meditation йога', true],
  ]),
  ...expand('animals', [
    ['🐶', 'Dog Face', 'dog puppy pet собака пес'],
    ['🐱', 'Cat Face', 'cat kitty pet кот кошка'],
    ['🐭', 'Mouse Face', 'mouse мышь'],
    ['🐹', 'Hamster', 'hamster хомяк'],
    ['🐰', 'Rabbit Face', 'bunny rabbit кролик заяц'],
    ['🦊', 'Fox', 'fox cute лиса'],
    ['🐻', 'Bear', 'bear медведь'],
    ['🐼', 'Panda', 'panda панда'],
    ['🐻‍❄️', 'Polar Bear', 'arctic bear белый медведь'],
    ['🐨', 'Koala', 'koala коала'],
    ['🐯', 'Tiger Face', 'tiger тигр'],
    ['🦁', 'Lion', 'lion king лев'],
    ['🐮', 'Cow Face', 'cow корова'],
    ['🐸', 'Frog', 'frog лягушка'],
    ['🐵', 'Monkey Face', 'monkey обезьяна'],
    ['🐧', 'Penguin', 'linux penguin пингвин линукс'],
    ['🐦', 'Bird', 'bird птица'],
    ['🦉', 'Owl', 'owl wise сова'],
    ['🦅', 'Eagle', 'eagle орел'],
    ['🦆', 'Duck', 'duck утка'],
    ['🦋', 'Butterfly', 'butterfly бабочка'],
    ['🐝', 'Honeybee', 'bee пчела'],
    ['🐢', 'Turtle', 'turtle slow черепаха'],
    ['🐙', 'Octopus', 'octopus осьминог'],
    ['🐬', 'Dolphin', 'dolphin дельфин'],
    ['🐳', 'Spouting Whale', 'whale docker кит'],
    ['🦈', 'Shark', 'shark акула'],
    ['🦄', 'Unicorn', 'unicorn magic единорог'],
    ['🐉', 'Dragon', 'dragon дракон'],
    ['🌸', 'Cherry Blossom', 'sakura flower spring сакура цветок'],
    ['🌹', 'Rose', 'rose love flower роза'],
    ['🌻', 'Sunflower', 'sunflower подсолнух соняшник'],
    ['🌿', 'Herb', 'leaf plant green лист растение'],
    ['🍀', 'Four Leaf Clover', 'luck clover клевер удача'],
    ['🌲', 'Evergreen Tree', 'pine forest tree дерево лес'],
    ['🌵', 'Cactus', 'cactus desert кактус'],
    ['☀️', 'Sun', 'sunny weather bright солнце погода'],
    ['🌙', 'Crescent Moon', 'night moon луна ночь'],
    ['⭐', 'Star', 'star favorite звезда'],
    ['🌟', 'Glowing Star', 'shine sparkle звезда'],
    ['✨', 'Sparkles', 'magic shine ai искры магия'],
    ['⚡', 'High Voltage', 'lightning fast energy молния'],
    ['🔥', 'Fire', 'hot lit flame огонь'],
    ['🌈', 'Rainbow', 'colors sky радуга'],
    ['☁️', 'Cloud', 'weather sky облако'],
    ['🌧️', 'Cloud with Rain', 'rain weather дождь'],
    ['❄️', 'Snowflake', 'snow winter cold снег зима'],
    ['🌊', 'Water Wave', 'ocean sea wave волна море'],
  ]),
  ...expand('food', [
    ['🍎', 'Red Apple', 'apple fruit яблоко'],
    ['🍊', 'Tangerine', 'orange yuzu citrus мандарин юзу'],
    ['🍋', 'Lemon', 'lemon citrus лимон'],
    ['🍌', 'Banana', 'banana банан'],
    ['🍉', 'Watermelon', 'watermelon summer арбуз'],
    ['🍇', 'Grapes', 'grapes виноград'],
    ['🍓', 'Strawberry', 'strawberry клубника'],
    ['🫐', 'Blueberries', 'berry черника'],
    ['🍑', 'Peach', 'peach персик'],
    ['🥑', 'Avocado', 'avocado авокадо'],
    ['🥐', 'Croissant', 'breakfast bakery круассан'],
    ['🍕', 'Pizza', 'pizza food пицца'],
    ['🍔', 'Hamburger', 'burger fastfood бургер'],
    ['🍟', 'French Fries', 'fries картошка фри'],
    ['🌮', 'Taco', 'taco mexican тако'],
    ['🍣', 'Sushi', 'sushi japanese суши'],
    ['🍜', 'Steaming Bowl', 'ramen noodles soup рамен суп'],
    ['🥟', 'Dumpling', 'dumpling пельмени вареники'],
    ['🍦', 'Soft Ice Cream', 'icecream dessert мороженое'],
    ['🍩', 'Doughnut', 'donut sweet пончик'],
    ['🍪', 'Cookie', 'cookie sweet печенье'],
    ['🎂', 'Birthday Cake', 'cake party торт'],
    ['🍫', 'Chocolate Bar', 'chocolate шоколад'],
    ['☕', 'Hot Beverage', 'coffee tea cafe кофе чай'],
    ['🍵', 'Teacup Without Handle', 'matcha green tea чай матча'],
    ['🧋', 'Bubble Tea', 'boba tea баблти'],
    ['🍺', 'Beer Mug', 'beer drink пиво'],
    ['🍷', 'Wine Glass', 'wine drink вино'],
    ['🥂', 'Clinking Glasses', 'cheers toast champagne тост'],
  ]),
  ...expand('travel', [
    ['🌍', 'Globe Europe-Africa', 'earth world planet земля мир'],
    ['🌎', 'Globe Americas', 'earth world земля'],
    ['🌏', 'Globe Asia-Australia', 'earth world земля'],
    ['🗺️', 'World Map', 'map travel карта'],
    ['🧭', 'Compass', 'navigate direction компас'],
    ['🏔️', 'Snow-Capped Mountain', 'mountain alps гора горы'],
    ['🏖️', 'Beach with Umbrella', 'beach vacation пляж'],
    ['🏙️', 'Cityscape', 'city buildings город'],
    ['🌃', 'Night with Stars', 'night city ночь город'],
    ['🏠', 'House', 'home house дом'],
    ['🚀', 'Rocket', 'launch space startup ракета космос'],
    ['✈️', 'Airplane', 'flight travel самолет'],
    ['🚗', 'Automobile', 'car drive машина авто'],
    ['🚆', 'Train', 'train rail поезд'],
    ['🚲', 'Bicycle', 'bike cycle велосипед'],
    ['⛵', 'Sailboat', 'boat sea парусник'],
    ['⛽', 'Fuel Pump', 'gas fuel'],
    ['🚦', 'Vertical Traffic Light', 'traffic светофор'],
    ['⚓', 'Anchor', 'ship sea якорь'],
  ]),
  ...expand('activities', [
    ['🎉', 'Party Popper', 'celebrate congrats праздник салют'],
    ['🎊', 'Confetti Ball', 'party конфетти'],
    ['🎈', 'Balloon', 'birthday шарик'],
    ['🎁', 'Wrapped Gift', 'present gift подарок'],
    ['🏆', 'Trophy', 'win award cup кубок победа'],
    ['🥇', '1st Place Medal', 'gold winner first золото медаль'],
    ['⚽', 'Soccer Ball', 'football sport футбол'],
    ['🏀', 'Basketball', 'sport баскетбол'],
    ['🎾', 'Tennis', 'sport теннис'],
    ['🎮', 'Video Game', 'controller gaming игра геймпад'],
    ['🕹️', 'Joystick', 'arcade retro джойстик'],
    ['🎲', 'Game Die', 'dice random кубик'],
    ['♟️', 'Chess Pawn', 'chess strategy шахматы'],
    ['🎨', 'Artist Palette', 'art design color палитра'],
    ['🎬', 'Clapper Board', 'movie cinema film кино'],
    ['🎧', 'Headphone', 'music audio наушники музыка'],
    ['🎸', 'Guitar', 'music rock гитара'],
    ['🎹', 'Musical Keyboard', 'piano synth пианино'],
    ['🎤', 'Microphone', 'sing podcast микрофон'],
    ['🎯', 'Bullseye', 'target goal цель'],
  ]),
  ...expand('objects', [
    ['💻', 'Laptop', 'computer mac dev ноутбук комп'],
    ['🖥️', 'Desktop Computer', 'monitor screen pc компьютер монитор'],
    ['⌨️', 'Keyboard', 'type keys клавиатура'],
    ['🖱️', 'Computer Mouse', 'mouse click мышка'],
    ['📱', 'Mobile Phone', 'iphone phone smartphone телефон'],
    ['⌚', 'Watch', 'time smartwatch часы'],
    ['📷', 'Camera', 'photo camera фото камера'],
    ['🎥', 'Movie Camera', 'video видео'],
    ['🔋', 'Battery', 'power energy батарея'],
    ['🔌', 'Electric Plug', 'power cable розетка'],
    ['💡', 'Light Bulb', 'idea bright идея лампочка'],
    ['🔦', 'Flashlight', 'light фонарик'],
    ['📚', 'Books', 'read study library книги'],
    ['📖', 'Open Book', 'book read книга'],
    ['📝', 'Memo', 'note write edit заметка'],
    ['📅', 'Calendar', 'date schedule календарь'],
    ['📁', 'File Folder', 'folder files папка'],
    ['📎', 'Paperclip', 'attach скрепка'],
    ['📌', 'Pushpin', 'pin закрепить'],
    ['✂️', 'Scissors', 'cut ножницы'],
    ['🔒', 'Locked', 'security private замок'],
    ['🔓', 'Unlocked', 'open unlock открыт'],
    ['🔑', 'Key', 'password access ключ'],
    ['🔨', 'Hammer', 'build tool молоток'],
    ['🛠️', 'Hammer and Wrench', 'tools fix build инструменты'],
    ['⚙️', 'Gear', 'settings config настройки шестеренка'],
    ['🧲', 'Magnet', 'magnet магнит'],
    ['🧪', 'Test Tube', 'science lab test пробирка'],
    ['🔭', 'Telescope', 'space stars телескоп'],
    ['💎', 'Gem Stone', 'diamond crystal бриллиант алмаз'],
    ['📦', 'Package', 'box delivery npm пакет коробка'],
    ['✉️', 'Envelope', 'mail email письмо почта'],
    ['🔔', 'Bell', 'notification alert звонок уведомление'],
    ['🔍', 'Magnifying Glass', 'search find поиск лупа'],
    ['⏱️', 'Stopwatch', 'timer time таймер'],
  ]),
  ...expand('symbols', [
    ['✅', 'Check Mark Button', 'done ok yes check готово галочка'],
    ['☑️', 'Check Box with Check', 'check done'],
    ['❌', 'Cross Mark', 'no error cancel крестик ошибка'],
    ['❗', 'Red Exclamation Mark', 'important alert важно'],
    ['❓', 'Red Question Mark', 'help question вопрос'],
    ['⚠️', 'Warning', 'caution alert предупреждение'],
    ['🚫', 'Prohibited', 'ban stop запрет'],
    ['♻️', 'Recycling Symbol', 'recycle eco переработка'],
    ['♾️', 'Infinity', 'forever loop бесконечность'],
    ['➕', 'Plus', 'add плюс'],
    ['➖', 'Minus', 'subtract минус'],
    ['➡️', 'Right Arrow', 'next right стрелка'],
    ['⬅️', 'Left Arrow', 'back left стрелка'],
    ['⬆️', 'Up Arrow', 'up стрелка'],
    ['⬇️', 'Down Arrow', 'down стрелка'],
    ['🔄', 'Counterclockwise Arrows', 'refresh sync reload обновить'],
    ['🔀', 'Shuffle Tracks', 'random shuffle перемешать'],
    ['▶️', 'Play Button', 'play start играть'],
    ['⏸️', 'Pause Button', 'pause пауза'],
    ['⏹️', 'Stop Button', 'stop стоп'],
    ['🔴', 'Red Circle', 'red dot красный'],
    ['🟠', 'Orange Circle', 'orange dot оранжевый'],
    ['🟡', 'Yellow Circle', 'yellow dot желтый'],
    ['🟢', 'Green Circle', 'green online зеленый'],
    ['🔵', 'Blue Circle', 'blue dot синий'],
    ['🟣', 'Purple Circle', 'purple dot фиолетовый'],
    ['⚪', 'White Circle', 'white dot белый'],
    ['⚫', 'Black Circle', 'black dot черный'],
    ['🎵', 'Musical Note', 'music song нота музыка'],
    ['🎶', 'Musical Notes', 'music ноты'],
    ['©️', 'Copyright', 'copyright'],
    ['™️', 'Trade Mark', 'trademark'],
    ['1️⃣', 'Keycap 1', 'one 1 один'],
    ['2️⃣', 'Keycap 2', 'two 2 два'],
    ['3️⃣', 'Keycap 3', 'three 3 три'],
  ]),
  ...expand('flags', [
    ['🇺🇦', 'Flag: Ukraine', 'ukraine ua украина україна флаг прапор'],
    ['🇨🇦', 'Flag: Canada', 'canada ca канада vancouver флаг'],
    ['🇺🇸', 'Flag: United States', 'usa us america сша флаг'],
    ['🇬🇧', 'Flag: United Kingdom', 'uk gb britain великобритания'],
    ['🇪🇺', 'Flag: European Union', 'eu europe евросоюз'],
    ['🇩🇪', 'Flag: Germany', 'germany de германия'],
    ['🇫🇷', 'Flag: France', 'france fr франция'],
    ['🇮🇹', 'Flag: Italy', 'italy it италия'],
    ['🇪🇸', 'Flag: Spain', 'spain es испания'],
    ['🇵🇱', 'Flag: Poland', 'poland pl польша'],
    ['🇳🇱', 'Flag: Netherlands', 'netherlands nl нидерланды'],
    ['🇸🇪', 'Flag: Sweden', 'sweden se швеция'],
    ['🇳🇴', 'Flag: Norway', 'norway no норвегия'],
    ['🇫🇮', 'Flag: Finland', 'finland fi финляндия'],
    ['🇨🇭', 'Flag: Switzerland', 'switzerland ch швейцария'],
    ['🇦🇹', 'Flag: Austria', 'austria at австрия'],
    ['🇨🇿', 'Flag: Czechia', 'czech cz чехия'],
    ['🇵🇹', 'Flag: Portugal', 'portugal pt португалия'],
    ['🇬🇷', 'Flag: Greece', 'greece gr греция'],
    ['🇹🇷', 'Flag: Turkey', 'turkey tr турция'],
    ['🇯🇵', 'Flag: Japan', 'japan jp япония'],
    ['🇰🇷', 'Flag: South Korea', 'korea kr корея'],
    ['🇨🇳', 'Flag: China', 'china cn китай'],
    ['🇹🇼', 'Flag: Taiwan', 'taiwan tw тайвань'],
    ['🇮🇳', 'Flag: India', 'india in индия'],
    ['🇹🇭', 'Flag: Thailand', 'thailand th таиланд'],
    ['🇻🇳', 'Flag: Vietnam', 'vietnam vn вьетнам'],
    ['🇦🇺', 'Flag: Australia', 'australia au австралия'],
    ['🇳🇿', 'Flag: New Zealand', 'new zealand nz'],
    ['🇧🇷', 'Flag: Brazil', 'brazil br бразилия'],
    ['🇲🇽', 'Flag: Mexico', 'mexico mx мексика'],
    ['🇦🇷', 'Flag: Argentina', 'argentina ar аргентина'],
    ['🇮🇱', 'Flag: Israel', 'israel il израиль'],
    ['🇦🇪', 'Flag: United Arab Emirates', 'uae ae оаэ'],
    ['🇬🇪', 'Flag: Georgia', 'georgia ge грузия'],
    ['🇦🇲', 'Flag: Armenia', 'armenia am армения'],
    ['🇰🇿', 'Flag: Kazakhstan', 'kazakhstan kz казахстан'],
    ['🏁', 'Chequered Flag', 'race finish финиш'],
    ['🚩', 'Triangular Flag', 'red flag redflag'],
    ['🏳️‍🌈', 'Rainbow Flag', 'pride rainbow радуга'],
    ['🏴‍☠️', 'Pirate Flag', 'pirate пират'],
  ]),
];

const TONE_MAP = new Map(SKIN_TONES.map((t) => [t.id, t.modifier]));

/** Applies a Fitzpatrick skin tone modifier to a tone-capable emoji cleanly. */
export function applySkinTone(item: EmojiItem, tone: SkinToneId): string {
  const mod = TONE_MAP.get(tone) ?? '';
  if (!mod || !item.hasTone) return item.emoji;
  const zwj = item.emoji.indexOf('\u200D');
  if (zwj > 0) {
    const head = item.emoji.slice(0, zwj).replace(/\uFE0F$/, '');
    return `${head}${mod}${item.emoji.slice(zwj)}`;
  }
  return `${item.emoji.replace(/\uFE0F$/, '')}${mod}`;
}

/** Formats Unicode scalar codepoints like `U+1F600` or `U+1F1FA U+1F1E6`. */
export function codepointsOf(text: string): string {
  return [...text]
    .map((ch) => `U+${(ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`)
    .join(' ');
}

/** Searches the emoji catalog by name, category, keywords, or exact character. */
export function searchEmoji(query: string): readonly EmojiItem[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return EMOJI_ITEMS;
  const terms = needle.split(/\s+/);
  return EMOJI_ITEMS.filter((item) => {
    const haystack =
      `${item.emoji} ${item.name} ${item.category} ${item.keywords.join(' ')}`.toLowerCase();
    return terms.every((t) => haystack.includes(t));
  });
}
