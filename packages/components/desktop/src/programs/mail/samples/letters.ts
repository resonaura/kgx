/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Address, Attachment, Flag } from '../library/types.js';
import { sampleFile } from './files.js';

const who = (name: string, address: string): Address => ({ name, address });
export const PEOPLE = {
  mira: who('Mira Okafor', 'mira@papertrail.example'),
  tomas: who('Tomás Rivera', 'tomas@papertrail.example'),
  ines: who('Ines Weber', 'ines@studio-nord.example'),
  jun: who('Jun Takeda', 'jun@studio-nord.example'),
  nana: who('Nana', 'nana@family.example'),
  leo: who('Leo Marsh', 'leo.marsh@post.example'),
} as const;
export const ME = {
  home: who('Yuzu', 'yuzu@post.example'),
  work: who('Yuzu', 'yuzu@studio-nord.example'),
} as const;

export interface SampleLetter {
  readonly id: string;
  readonly account: keyof typeof ME;
  readonly from: Address;
  readonly to?: readonly Address[];
  readonly cc?: readonly Address[];
  readonly subject: string;
  /** How many minutes ago. */
  readonly ago: number;
  readonly text?: string;
  readonly html?: string;
  readonly files?: readonly Attachment[];
  readonly after?: string;
  readonly unread?: true;
  readonly flag?: Flag;
  readonly leave?: string;
  readonly sent?: true;
  readonly junk?: true;
}

const HOUR = 60;
const DAY = 24 * HOUR;

const button = (color: string, words: string, link: string): string =>
  `<a href="${link}" style="display:inline-block;background:${color};color:#ffffff;padding:11px 22px;border-radius:22px;font-weight:bold;text-decoration:none">${words}</a>`;

/** A page in the middle of another, as newsletters are made. */
const sheet = (behind: string, inner: string, foot: string): string => `<html><head><style>
.lead{font-size:16px;line-height:1.55;color:#3c3c43}.small{font-size:12px;color:#8a8a8e}
h1{font-size:27px;margin:0 0 10px}h2{font-size:18px;margin:0 0 6px}</style></head>
<body bgcolor="${behind}"><div style="display:none">Open to read more</div>
<table width="100%" cellpadding="0" bgcolor="${behind}"><tr><td align="center" style="padding:28px 12px">
<table width="560" style="background:#ffffff;border-radius:16px;margin:0 auto">${inner}</table>
<p class="small" style="padding:16px 0 0">${foot}</p></td></tr></table></body></html>`;

const NEWS = sheet(
  '#eef1ea',
  `<tr><td style="background:#2f5d50;color:#ffffff;padding:26px 32px;border-radius:16px 16px 0 0"><p style="margin:0;font-size:12px;letter-spacing:1px">THE SLOW GARDEN · No. 48</p><h1 style="color:#ffffff;margin-top:8px">What to do before the first frost</h1></td></tr>
<tr><td style="padding:24px 32px 8px"><img src="cid:leaves@yuzu" width="496" alt="Leaves in low light"><p class="lead">Pots dry out faster than beds, even when it is cold. Water them in the morning, and lift them off the stone with two pieces of wood.</p></td></tr>
<tr><td style="padding:8px 32px"><table width="100%"><tr>
<td width="50%" style="background:#f3f6f0;padding:16px;border-radius:12px" valign="top"><h2>Plant now</h2><p style="margin:0">Garlic, broad beans and tulips. Two hands deep, a hand apart.</p></td>
<td width="16"></td>
<td width="50%" style="background:#faf3e6;padding:16px;border-radius:12px" valign="top"><h2>Leave alone</h2><p style="margin:0">Seed heads. Birds live on them until March.</p></td></tr></table></td></tr>
<tr><td align="center" style="padding:24px 32px 30px">${button('#2f5d50', 'Read the whole letter', 'https://slowgarden.example/48')}</td></tr>`,
  'You get this because you asked for it at slowgarden.example.',
);

const SALE = sheet(
  '#fff4ec',
  `<tr><td align="center" style="padding:34px 32px 8px"><p style="margin:0;color:#c2410c;font-weight:bold">MARLOW &amp; REED</p><h1 style="font-size:38px;margin:8px 0">30% off lamps</h1><p class="lead">Five evenings, every lamp in the shop. The price is lower at the till.</p></td></tr>
<tr><td align="center" style="padding:4px 32px"><img src="cid:dusk@yuzu" width="496" alt="A lamp at dusk"></td></tr>
<tr><td style="padding:20px 32px 6px"><table width="100%" cellpadding="10"><tr>
<td align="center" style="border:1px solid #f0d9c8;border-radius:12px"><b>Fold</b><br>Desk lamp<br><s style="color:#9a9a9e">89</s> <b style="color:#c2410c">62</b></td><td width="10"></td>
<td align="center" style="border:1px solid #f0d9c8;border-radius:12px"><b>Moon</b><br>Floor lamp<br><s style="color:#9a9a9e">210</s> <b style="color:#c2410c">147</b></td><td width="10"></td>
<td align="center" style="border:1px solid #f0d9c8;border-radius:12px"><b>Pip</b><br>Night light<br><s style="color:#9a9a9e">34</s> <b style="color:#c2410c">24</b></td></tr></table></td></tr>
<tr><td align="center" style="padding:18px 32px 32px">${button('#c2410c', 'See all lamps', 'https://marlowreed.example/lamps')}</td></tr>`,
  'Marlow &amp; Reed, 4 Quay Street. <a href="https://marlowreed.example/leave">Unsubscribe</a><img src="https://count.marlowreed.example/open.gif" width="1" height="1">',
);

const RECEIPT = sheet(
  '#f2f2f7',
  `<tr><td style="padding:28px 32px 6px"><h1>Thank you, Yuzu</h1><p class="lead">Your order 2041 is packed. It goes out this afternoon.</p></td></tr>
<tr><td style="padding:0 32px"><table width="100%" cellpadding="8" style="border-top:1px solid #e3e3e8">
<tr><td>Dot notebook A5 × 3</td><td align="right">36.00</td></tr><tr><td>Brass pen</td><td align="right">24.00</td></tr>
<tr><td>Delivery</td><td align="right">4.50</td></tr><tr style="font-weight:bold"><td style="border-top:1px solid #e3e3e8">Total</td><td align="right" style="border-top:1px solid #e3e3e8">64.50</td></tr></table></td></tr>
<tr><td align="center" style="padding:22px 32px 30px">${button('#1f2937', 'Follow the parcel', 'https://paperandpine.example/orders/2041')}</td></tr>`,
  'Paper &amp; Pine, stationery',
);

const TICKET = sheet(
  '#e8f0fb',
  `<tr><td style="padding:26px 32px;background:#17406d;color:#ffffff;border-radius:16px 16px 0 0"><p style="margin:0;font-size:12px">NORTHLINE RAIL · BOOKING K7QX2</p><table width="100%"><tr><td><h1 style="color:#fff;margin:10px 0 0">08:42</h1>Harbour</td><td align="center" style="font-size:20px">→</td><td align="right"><h1 style="color:#fff;margin:10px 0 0">11:17</h1>Lakeside</td></tr></table></td></tr>
<tr><td style="padding:20px 32px 28px"><table width="100%" cellpadding="6"><tr><td><span class="small">Coach</span><br><b>5</b></td><td><span class="small">Seat</span><br><b>42 window</b></td><td><span class="small">Platform</span><br><b>shown 20 min before</b></td></tr></table></td></tr>`,
  'This ticket is also in your Northline account.',
);

const day = (text: string): string => `<div>${text}</div>`;

export const LETTERS: readonly SampleLetter[] = [
  {
    id: 'plan-1',
    account: 'work',
    from: PEOPLE.ines,
    to: [ME.work],
    cc: [PEOPLE.jun],
    subject: 'Studio move: the floor plan',
    ago: 2 * DAY + 3 * HOUR,
    html: `${day('Hi Yuzu,')}<br>${day('here is the second draft of the plan. Two things to decide:')}<ol><li>Does the wall by the workshop stay?</li><li>Who sits at the north window?</li></ol>${day('The numbers are in the table, too.')}<br>${day('Ines')}`,
    files: [sampleFile('plan'), sampleFile('budget')],
  },
  {
    id: 'plan-2',
    account: 'work',
    from: ME.work,
    to: [PEOPLE.ines],
    cc: [PEOPLE.jun],
    subject: 'Re: Studio move: the floor plan',
    ago: 2 * DAY,
    after: 'plan-1',
    sent: true,
    text: 'The wall stays, we need it for the shelves. Jun should have the window: he draws, I mostly type.\n\nYuzu',
  },
  {
    id: 'plan-3',
    account: 'work',
    from: PEOPLE.jun,
    to: [ME.work, PEOPLE.ines],
    subject: 'Re: Studio move: the floor plan',
    ago: 3 * HOUR,
    after: 'plan-2',
    unread: true,
    flag: 'orange',
    html: `${day('I will take the window and not argue. The movers can come on <b>Thursday at 9</b> or on Friday after lunch. Which is better for you?')}<br>${day('Jun')}<br>${day('On Monday, Yuzu wrote:')}<blockquote type="cite">${day('The wall stays, we need it for the shelves. Jun should have the window: he draws, I mostly type.')}</blockquote>`,
  },
  {
    id: 'coast',
    account: 'home',
    from: PEOPLE.mira,
    to: [ME.home],
    ago: 50,
    unread: true,
    subject: 'Photos from the coast',
    html: `${day('The light was like this for four minutes, and then it rained for six hours.')}<br><img src="cid:coast@yuzu" alt="The coast" width="520"><br>${day('Two more are attached. Take the one that you like for the wall!')}<br>${day('Mira')}`,
    files: [sampleFile('coast', true), sampleFile('mist'), sampleFile('dunes')],
  },
  {
    id: 'sunday',
    account: 'home',
    from: PEOPLE.nana,
    to: [ME.home],
    ago: 5 * HOUR,
    subject: 'Sunday',
    unread: true,
    text: 'Dear Yuzu,\n\nsoup on Sunday at one. Bring the big pot back, and bring somebody who eats.\n\nHugs\nNana',
  },
  {
    id: 'chess-1',
    account: 'home',
    from: ME.home,
    to: [PEOPLE.leo],
    ago: 5 * DAY,
    sent: true,
    subject: 'Chess on Wednesday?',
    text: 'Hi Leo, are you free on Wednesday evening? I found a set with all of the pawns.\n\nYuzu',
  },
  {
    id: 'book',
    account: 'home',
    from: PEOPLE.tomas,
    to: [ME.home],
    ago: DAY + 4 * HOUR,
    subject: 'The book I told you about',
    flag: 'blue',
    text: 'It is called “A Field Guide to Quiet Places”. The second chapter is the good one. I can lend you mine until the end of the month.\n\nTomás',
  },
  {
    id: 'ticket',
    account: 'home',
    to: [ME.home],
    ago: 9 * HOUR,
    unread: true,
    html: TICKET,
    from: who('Northline Rail', 'bookings@northline.example'),
    subject: 'Your ticket: Harbour to Lakeside, Friday 08:42',
  },
  {
    id: 'receipt',
    account: 'home',
    to: [ME.home],
    ago: DAY + 2 * HOUR,
    html: RECEIPT,
    from: who('Paper & Pine', 'orders@paperandpine.example'),
    subject: 'Your order 2041 is on its way',
    files: [sampleFile('invoice')],
  },
  {
    id: 'code',
    account: 'work',
    to: [ME.work],
    ago: 3 * DAY,
    from: who('Studio Nord', 'no-reply@studio-nord.example'),
    subject: 'Your verification code',
    text: 'Your code is 481 206. It is good for ten minutes. Nobody of the studio will ever ask you for it.',
  },
  {
    id: 'garden',
    account: 'home',
    to: [ME.home],
    ago: 7 * HOUR,
    unread: true,
    html: NEWS,
    from: who('The Slow Garden', 'letter@slowgarden.example'),
    subject: 'What to do before the first frost',
    leave: 'https://slowgarden.example/leave',
    files: [sampleFile('leaves', true)],
  },
  {
    id: 'build',
    account: 'work',
    to: [ME.work],
    ago: 26 * HOUR,
    from: who('Workbench', 'notifications@workbench.example'),
    subject: 'Weekly summary: 14 tasks done',
    leave: 'https://workbench.example/settings',
    html: `<h2>This week in Studio Move</h2><p>14 tasks done, 3 are late.</p><table cellpadding="6" border="1" style="border-collapse:collapse"><tr><th align="left">Person</th><th>Done</th><th>Late</th></tr><tr><td>Ines</td><td align="right">6</td><td align="right">1</td></tr><tr><td>Jun</td><td align="right">5</td><td align="right">0</td></tr><tr><td>You</td><td align="right">3</td><td align="right">2</td></tr></table><p><a href="https://workbench.example/move">Open the board</a></p>`,
  },
  {
    id: 'lamps',
    account: 'home',
    to: [ME.home],
    ago: 11 * HOUR,
    unread: true,
    html: SALE,
    from: who('Marlow & Reed', 'shop@marlowreed.example'),
    subject: '30% off every lamp, for five evenings',
    leave: 'https://marlowreed.example/leave',
    files: [sampleFile('dusk', true)],
  },
  {
    id: 'cinema',
    account: 'home',
    to: [ME.home],
    ago: 4 * DAY,
    from: who('Lantern Cinema', 'news@lantern.example'),
    subject: 'Two tickets for one, last chance',
    leave: 'mailto:leave@lantern.example',
    html: `<h2>Two for one, until Sunday</h2><p>Bring a friend to any film before six. Show this letter at the desk.</p><ul><li>The Lighthouse Keeper’s Cat</li><li>Eleven Winters</li><li>Paper Boats</li></ul>`,
  },
  {
    id: 'prize',
    account: 'home',
    to: [ME.home],
    ago: 30 * HOUR,
    junk: true,
    unread: true,
    from: who('Prize Office', 'claims@lucky-draw.example'),
    subject: 'CLAIM NOW!!! Winner of the grand lottery prize',
    text: 'Dear winner, your address has won the grand prize. Send us your bank details and a transfer fee today to claim the million.',
  },
];

/** What comes later, while the program is open. */
export const LATER: readonly SampleLetter[] = [
  {
    id: 'later-tea',
    account: 'home',
    from: PEOPLE.mira,
    to: [ME.home],
    ago: 0,
    unread: true,
    subject: 'Re: Photos from the coast',
    after: 'coast',
    text: 'One more thing: the frame shop closes at six today.',
  },
  {
    id: 'later-keys',
    account: 'work',
    from: PEOPLE.ines,
    to: [ME.work],
    ago: 0,
    unread: true,
    subject: 'Keys for the new studio',
    text: 'I have them! Three sets. Yours is in the top drawer.\n\nInes',
  },
];
