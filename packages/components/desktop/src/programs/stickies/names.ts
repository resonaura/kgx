/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../../locale/messages.js';
import type { Ink } from '../notes/text/types.js';
import type { Order } from './library/change.js';
import type { Paper } from './library/types.js';

export const PAPER_NAMES: Readonly<Record<Paper, Message>> = {
  yellow: 'Yellow',
  blue: 'Blue',
  green: 'Green',
  pink: 'Pink',
  purple: 'Purple',
  gray: 'Gray',
};

export const ORDER_NAMES: Readonly<Record<Order, Message>> = {
  paper: 'Color',
  content: 'Content',
  date: 'Date',
  place: 'Location on Screen',
};

export const INK_NAMES: Readonly<Record<Ink, Message>> = {
  red: 'Red',
  orange: 'Orange',
  yellow: 'Yellow',
  green: 'Green',
  teal: 'Teal',
  blue: 'Blue',
  violet: 'Purple',
  rose: 'Pink',
  gray: 'Gray',
};
