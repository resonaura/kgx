/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { LocatorEntity } from '../types.js';

/** Draws crisp original vector device/item silhouettes or person initials inside a map pin. */
export function drawPinGlyph(
  ctx: CanvasRenderingContext2D,
  entity: LocatorEntity,
  x: number,
  y: number,
  scale: number,
  ink: string,
): void {
  ctx.save();
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (entity.kind === 'person') {
    ctx.font = `700 ${Math.round(11 * scale)}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(entity.initials, x, y + 0.5);
    ctx.restore();
    return;
  }

  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.lineWidth = 1.6;

  if (entity.kind === 'device') {
    switch (entity.form) {
      case 'desktop':
        ctx.strokeRect(-7, -5.5, 14, 9.5);
        ctx.beginPath();
        ctx.moveTo(0, 4);
        ctx.lineTo(0, 6.8);
        ctx.moveTo(-3.5, 6.8);
        ctx.lineTo(3.5, 6.8);
        ctx.stroke();
        break;
      case 'laptop':
        ctx.strokeRect(-6.5, -5, 13, 8.5);
        ctx.beginPath();
        ctx.moveTo(-8.5, 5.5);
        ctx.lineTo(8.5, 5.5);
        ctx.stroke();
        break;
      case 'phone':
        ctx.beginPath();
        ctx.roundRect(-4.5, -7.5, 9, 15, 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-1.8, 5);
        ctx.lineTo(1.8, 5);
        ctx.stroke();
        break;
      case 'tablet':
        ctx.beginPath();
        ctx.roundRect(-6, -7, 12, 14, 1.8);
        ctx.stroke();
        break;
      case 'watch':
        ctx.beginPath();
        ctx.roundRect(-4.5, -5, 9, 10, 2.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-2.5, -5);
        ctx.lineTo(-2, -7.8);
        ctx.moveTo(2.5, -5);
        ctx.lineTo(2, -7.8);
        ctx.moveTo(-2.5, 5);
        ctx.lineTo(-2, 7.8);
        ctx.moveTo(2.5, 5);
        ctx.lineTo(2, 7.8);
        ctx.stroke();
        break;
      case 'headphones':
        ctx.beginPath();
        ctx.arc(0, 0.5, 6.2, Math.PI, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(-7.6, 0.6, 3.4, 6, 1.6);
        ctx.roundRect(4.2, 0.6, 3.4, 6, 1.6);
        ctx.fill();
        break;
      case 'accessory':
        ctx.beginPath();
        ctx.roundRect(-4.4, -7.2, 8.8, 14.4, 4.4);
        ctx.moveTo(0, -4);
        ctx.lineTo(0, -1.4);
        ctx.stroke();
        break;
      case 'earbud-left':
      case 'earbud-right': {
        const left = entity.form === 'earbud-left';
        ctx.beginPath();
        ctx.arc(left ? -1.5 : 1.5, -3, 3.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(left ? 0.6 : -0.6, 0);
        ctx.lineTo(left ? 0.6 : -0.6, 6.5);
        ctx.stroke();
        ctx.font = '700 6.5px system-ui, -apple-system, sans-serif';
        ctx.fillText(left ? 'L' : 'R', left ? -4.5 : 4.5, 5.5);
        break;
      }
    }
  } else {
    switch (entity.form) {
      case 'luggage':
        ctx.beginPath();
        ctx.roundRect(-5, -4, 10, 10.5, 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-2.2, -4);
        ctx.lineTo(-2.2, -7);
        ctx.lineTo(2.2, -7);
        ctx.lineTo(2.2, -4);
        ctx.stroke();
        break;
      case 'backpack':
        ctx.beginPath();
        ctx.roundRect(-5.5, -5.5, 11, 12.5, 3);
        ctx.stroke();
        ctx.strokeRect(-3.2, 1.5, 6.4, 3.2);
        break;
      case 'wallet':
        ctx.beginPath();
        ctx.roundRect(-7, -5, 14, 10, 2);
        ctx.stroke();
        ctx.fillRect(2.5, -1.2, 2.2, 2.4);
        break;
      case 'keys':
        ctx.beginPath();
        ctx.arc(-3.5, 0, 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-0.5, 0);
        ctx.lineTo(7, 0);
        ctx.moveTo(4.2, 0);
        ctx.lineTo(4.2, 3);
        ctx.moveTo(6.5, 0);
        ctx.lineTo(6.5, 2.3);
        ctx.stroke();
        break;
      case 'tag':
        ctx.beginPath();
        ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
        ctx.fill();
        break;
    }
  }
  ctx.restore();
}
