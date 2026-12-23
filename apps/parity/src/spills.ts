/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Text that does not fit where it is, which large type brings out. */

const SLACK = 2;

/** Whether an element shows where it ends: it cuts off what is outside, or has a colour or a line. */
function hasEdge(style: CSSStyleDeclaration): boolean {
  const clear = (color: string) => color === 'transparent' || color.endsWith(', 0)');
  return (
    style.overflowY !== 'visible' ||
    !clear(style.backgroundColor) ||
    (parseFloat(style.borderTopWidth) > 0 && !clear(style.borderTopColor))
  );
}

const scrolls = ({ overflowX, overflowY }: CSSStyleDeclaration) =>
  /auto|scroll/.test(`${overflowX} ${overflowY}`);

/** Texts that are higher than the surface that they are on, or stick out of it. */
export function spilledTexts(root: Element): string[] {
  const found: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    const words = node.textContent?.trim();
    if (!parent || !words || parent.closest('script,style,svg,[aria-hidden="true"]')) continue;
    if (!parent.checkVisibility({ opacityProperty: true })) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect();
    if (!text.width || !text.height) continue;
    // The letters, without the air of their line.
    const size = parseFloat(getComputedStyle(parent).fontSize);
    const air = Math.max(
      0,
      (text.height / Math.max(1, Math.round(text.height / size / 1.5)) - size) / 2,
    );
    const [top, bottom] = [text.top + air, text.bottom - air];
    for (let box: Element | null = parent; box && box !== root; box = box.parentElement) {
      const style = getComputedStyle(box);
      if (scrolls(style)) break;
      if (!hasEdge(style)) continue;
      const edge = box.getBoundingClientRect();
      if (top < edge.top - SLACK || bottom > edge.bottom + SLACK) found.push(words.slice(0, 40));
      break;
    }
  }
  return [...new Set(found)];
}
