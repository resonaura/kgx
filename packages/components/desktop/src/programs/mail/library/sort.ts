/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { plainAddress } from './people.js';
import type { Category, MailLibrary, Message } from './types.js';

/** `Re:`, `Fwd:` and what they are called in other languages, also with a number. */
const PREFIX =
  /^\s*(?:(?:re|fwd?|aw|wg|sv|vs|tr|rv|res|enc|odp|pd|r|i|ответ|отв|пересл|на|нд|пер|回复|答复|转发|回覆|轉寄|返信|転送|회신|전달)(?:\[\d+\])?\s*[:：]\s*)+/iu;

/** What a conversation is about, without what answers put before it. */
export const topicOf = (subject: string): string => subject.replace(PREFIX, '').trim();

const LONG = 60 * 86_400_000;

type Incoming = Pick<
  Message,
  'name' | 'after' | 'subject' | 'from' | 'to' | 'cc' | 'at' | 'account'
>;

/** The conversation that a message belongs to; null when it begins one. */
export function threadOf(messages: readonly Message[], one: Incoming): string | null {
  const before = new Set(one.after);
  const near = messages.find(
    ({ name, after, account }) =>
      account === one.account &&
      ((name !== '' && before.has(name)) || (one.name !== '' && after.includes(one.name))),
  );
  if (near) return near.thread;
  // Some programs leave out what they answer: the subject and the people have to do.
  const topic = topicOf(one.subject).toLowerCase();
  if (topic === '' || topic === one.subject.trim().toLowerCase()) return null;
  const people = new Set([one.from, ...one.to, ...one.cc].map((who) => plainAddress(who.address)));
  const alike = messages.find(
    (other) =>
      other.account === one.account &&
      Math.abs(other.at - one.at) < LONG &&
      topicOf(other.subject).toLowerCase() === topic &&
      [other.from, ...other.to].filter((who) => people.has(plainAddress(who.address))).length > 1,
  );
  return alike?.thread ?? null;
}

const WORDS: Readonly<Record<Exclude<Category, 'primary' | 'updates'>, RegExp>> = {
  transactions:
    /\b(?:order|receipt|invoice|payment|paid|purchase|shipped|shipment|delivery|delivered|tracking|refund|booking|reservation|itinerary|ticket|statement|subscription renew|verification code|security code|sign-in|password)|(?:заказ|чек|квитанци|сч[её]т|оплат|плат[её]ж|доставк|отправлен|возврат|бронирован|билет|выписк|код подтверждения|замовлення|рахунок|доставлен|bestellung|rechnung|zahlung|lieferung|buchung|commande|facture|livraison|pedido|factura|fatura|entrega|ordine|fattura|zam[oó]wieni|faktura|注文|領収|請求|配送|订单|发票|訂單|發票|주문|영수증|배송)/iu,
  promotions:
    /(?:\d\s?%|\b(?:sale|deal|discount|coupon|promo|offer|save (?:up|big)|free shipping|last chance|limited time|shop now|exclusive|new arrivals|black friday)\b|скидк|распродаж|промокод|акци[яи]|купон|выгод|знижк|розпродаж|rabatt|angebot|gutschein|soldes|r[ée]duction|promotion|descuento|oferta|rebajas|desconto|sconto|offerta|zni[żz]k|wyprzeda|セール|割引|クーポン|优惠|折扣|優惠|할인|쿠폰)/iu,
};

const MACHINE =
  /^(?:no-?reply|do-?not-?reply|noreply|notifications?|news|newsletter|info|hello|updates?|mailer|marketing|offers?|store|shop|billing|receipts?|orders?|alerts?)\b/i;

/** What a message is for. Letters of people are always the first thing. */
export function categoryOf(
  message: Pick<Message, 'from' | 'subject' | 'excerpt' | 'leave'>,
  { sorted, vips, known }: Pick<MailLibrary, 'sorted' | 'vips' | 'known'>,
): Category {
  const sender = plainAddress(message.from.address);
  const given = sorted[sender];
  if (given) return given;
  if ([...vips, ...known].some(({ address }) => plainAddress(address) === sender)) return 'primary';
  if (message.leave === null && !MACHINE.test(sender)) return 'primary';
  // What is paid and what comes is told of in the subject; a sale names orders in its text too.
  if (WORDS.transactions.test(message.subject)) return 'transactions';
  if (WORDS.promotions.test(message.subject)) return 'promotions';
  if (message.leave === null && WORDS.transactions.test(message.excerpt)) return 'transactions';
  if (WORDS.promotions.test(message.excerpt)) return 'promotions';
  return 'updates';
}
