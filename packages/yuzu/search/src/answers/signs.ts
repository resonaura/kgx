/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { matchName } from '@kgx/shell';

/** A character and the words for it. */
const SIGNS =
  `😀 grin smile happy|😂 joy tears laugh lol|🤣 rolling laugh|😊 blush smile|😍 heart eyes love|😘 kiss|😎 cool sunglasses|🤔 thinking hmm|😴 sleep tired|😭 cry sob|😢 sad tear|😡 angry rage|😱 scream shock|🥳 party celebrate|🤯 mind blown|😇 angel halo|🙃 upside down|😉 wink|🤗 hug|🤝 handshake deal|👍 thumbs up yes good|👎 thumbs down no bad|👋 wave hello bye|👏 clap applause|🙏 please thanks pray|💪 strong muscle|👀 eyes look|🧠 brain|❤️ heart love red|💔 broken heart|💙 blue heart|💚 green heart|💛 yellow heart|💜 purple heart|🖤 black heart|🔥 fire hot flame|✨ sparkles shine|⭐ star|🌟 glowing star|⚡ lightning bolt fast|💥 boom explosion|💯 hundred perfect|🎉 tada party celebrate|🎂 cake birthday|🎁 gift present|🎄 christmas tree|🎃 pumpkin halloween|🎈 balloon|🏆 trophy win|🥇 gold medal first|⚽ football soccer ball|🏀 basketball|🎮 game controller|🎲 dice game|🎵 music note|🎧 headphones|🎸 guitar|🎬 film movie|📷 camera photo|🐶 dog|🐱 cat|🦊 fox|🐻 bear|🐼 panda|🐸 frog|🐵 monkey|🦁 lion|🐯 tiger|🐰 rabbit bunny|🐭 mouse|🐷 pig|🐮 cow|🐔 chicken|🐧 penguin|🦉 owl|🦄 unicorn|🐝 bee|🦋 butterfly|🐢 turtle|🐍 snake|🐙 octopus|🐟 fish|🐳 whale|🌵 cactus|🌲 tree pine|🌳 tree|🌱 seedling plant|🌹 rose flower|🌸 blossom flower cherry|🌻 sunflower|🍀 clover luck|🍎 apple red|🍋 lemon citrus yuzu|🍊 orange tangerine|🍌 banana|🍓 strawberry|🍉 watermelon|🍇 grapes|🥑 avocado|🍞 bread|🧀 cheese|🍕 pizza|🍔 burger|🍣 sushi|🍜 noodles ramen|🍰 cake slice|🍫 chocolate|🍪 cookie|☕ coffee tea hot|🍵 tea green|🍺 beer|🍷 wine|🥂 cheers toast|☀️ sun sunny|🌙 moon night|⛅ cloud sun|🌧️ rain|❄️ snow snowflake cold|🌈 rainbow|🌊 wave sea|🌍 earth world europe|🌎 earth world america|🏠 house home|🏢 office building|🏥 hospital|🏫 school|🚗 car|🚕 taxi|🚌 bus|🚲 bicycle bike|✈️ airplane plane flight|🚀 rocket launch|⛵ boat sail|🚂 train|⏰ alarm clock|⌛ hourglass time|📅 calendar date|📌 pin|📎 paperclip|✂️ scissors cut|📝 memo note write|📚 books|📖 book read|✏️ pencil|🔍 search magnifier|🔒 lock locked|🔓 unlock|🔑 key|🔨 hammer|🔧 wrench tool|⚙️ gear settings|💡 idea light bulb|🔋 battery|💻 laptop computer|⌨️ keyboard|🖥️ desktop computer screen|📱 phone mobile|☎️ telephone|📧 email mail|📦 box package|🗑️ trash bin|💰 money bag|💳 credit card|📈 chart up growth|📉 chart down|🐛 bug|🤖 robot|👻 ghost|💀 skull dead|👽 alien|💩 poop|✅ check done yes|❌ cross no wrong|⚠️ warning|❓ question|❗ exclamation|🚫 forbidden no|♻️ recycle|➡️ arrow right|⬅️ arrow left|⬆️ arrow up|⬇️ arrow down|🔗 link|🇺🇦 ukraine flag|🏳️‍🌈 pride flag rainbow|— dash em|– dash en|… ellipsis dots|« quote left|» quote right|“ quote left|” quote right|° degree|± plus minus|× times multiply|÷ divide|≈ about approximately|≠ not equal|≤ less equal|≥ greater equal|∞ infinity|√ root|π pi|µ micro|€ euro|£ pound|¥ yen|₴ hryvnia|₽ ruble|₿ bitcoin|© copyright|® registered|™ trademark|§ section|→ arrow right|← arrow left|↑ arrow up|↓ arrow down|⌘ command|⌥ option|⇧ shift|⌃ control|✓ check|✗ cross`
    .split('|')
    .map((line) => {
      const [sign = '', ...words] = line.split(' ');
      return { sign, words };
    });

const ASKED = /^(?::|(?:emoji|symbol|эмодзи|емодзі|символ)\s+)([\p{L} ]{2,})$/iu;

/** `:fox`, `emoji fire`. */
export function signsOf(
  text: string,
  most = 12,
): readonly { readonly sign: string; readonly name: string; readonly score: number }[] {
  const sought = ASKED.exec(text.trim())?.[1]?.trim();
  if (!sought) return [];
  return SIGNS.map(({ sign, words }) => ({
    sign,
    name: words.join(' '),
    score: Math.max(...words.map((word, at) => matchName(sought, word) - at * 0.01)),
  }))
    .filter(({ score }) => score > 0.4)
    .sort((a, b) => b.score - a.score)
    .slice(0, most);
}
