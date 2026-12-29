/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** A report as people read it: what it is of, and its parts. */
export interface ReadReport {
  readonly facts: readonly (readonly [string, string])[];
  readonly parts: readonly { readonly title: string; readonly lines: readonly string[] }[];
}

const FACT = /^([A-Z][A-Za-z /-]{1,28}):\s+(\S.*)$/;
const TITLE = /^(?:([A-Z][^:]{1,60}):|=+\s*(\S.*?)\s*=+)$/;

/**
 * Reports are texts for people: facts at the top, one in a line, and parts with a title each. What does
 * not look so is shown as it is.
 */
export function readReport(text: string): ReadReport {
  const facts: (readonly [string, string])[] = [];
  const parts: { title: string; lines: string[] }[] = [];
  let part: { title: string; lines: string[] } | null = null;
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    const [, plain, ruled] = TITLE.exec(line) ?? [];
    const title = plain ?? ruled;
    if (title !== undefined) {
      part = { title, lines: [] };
      parts.push(part);
      continue;
    }
    if (part) {
      part.lines.push(line);
      continue;
    }
    const [, name, value] = FACT.exec(line.trimStart()) ?? [];
    if (name !== undefined && value !== undefined) facts.push([name, value]);
    else if (line !== '') {
      part = { title: '', lines: [line] };
      parts.push(part);
    }
  }
  for (const { lines } of parts) while (lines.at(-1) === '') lines.pop();
  return { facts, parts: parts.filter(({ title, lines }) => title !== '' || lines.length > 0) };
}

/** Writes one that `readReport` reads back. */
export const writeReport = ({ facts, parts }: ReadReport): string =>
  [
    ...facts.map(([name, value]) => `${`${name}:`.padEnd(18)}${value.replaceAll('\n', ' ')}`),
    ...parts.flatMap(({ title, lines }) => ['', `${title}:`, ...lines]),
    '',
  ].join('\n');
